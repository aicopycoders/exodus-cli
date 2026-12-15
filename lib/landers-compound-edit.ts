import { requireLocalPath } from './read-bytes.js';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { readLocalBytes } from './landers-local-file.js';
import { basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { apiPostDashboard } from './client.js';

export const compoundEditSwitches = {
  'compound-edit-propose':['version','direction','file','request-key','json'],
  'compound-edit-open':['version','proposal','out','json'],
  'compound-edit-apply':['version','proposal','preview','yes','json'],
  'compound-edit-dismiss':['version','proposal','preview','yes','json'],
};
export const compoundEditHelp = `  exodus landers compound-edit-propose PAGE --version CURRENT --direction TEXT --file SCENE.png --request-key UUID
      Move the offer before the hero, shorten the exact opening sentence, and use your PNG for the mechanism. Repeat this exact request after interruption.
  exodus landers compound-edit-open PAGE --version CURRENT --proposal JOB --out NEW.html
      Open the returned local file URL yourself. This is an inert private snapshot, not a live checkout. Keep its sibling .review.json.
  exodus landers compound-edit-apply PAGE --version CURRENT --proposal JOB --preview NEW.html --yes
  exodus landers compound-edit-dismiss PAGE --version CURRENT --proposal JOB --preview NEW.html --yes
      Decide only the displayed snapshot. Repeat the same decision to read its receipt. No provider or payment.`;
type Command = keyof typeof compoundEditSwitches;
type Review = { pageId:string;versionId:string;proposalJobId:string;attempt:1;binding:string;sha256:string;expiresAt:number;signature:string };
type Reply = Partial<Review> & { html?:string;standInOnly?:boolean;requiredMicros?:number;jobId?:string;status?:string;appliedVersionId?:string;requestKey?:string;error?:string };
const hex = /^[0-9a-f]{64}$/;
const maxFrame = 50 * 1024**2; // Local projection's bounded expansion, including embedded assets.
async function request(body:object) {
  const {ok,status,data} = await apiPostDashboard<Reply>('/api/v2/landers/compound-edit',body,{activeBrandOverride:''});
  if (!ok || !data || data.error) throw Error(data?.error ?? `The private Edit was refused (HTTP ${status}).`);
  return data;
}
async function localDigest(path:string) {
  return createHash('sha256').update(await readLocalBytes(path,maxFrame)).digest('hex');
}
function isReview<T extends Partial<Review>>(value:T,pageId:string,versionId:string,proposalJobId:string):value is T & Review {
  return value.pageId === pageId && value.versionId === versionId && value.proposalJobId === proposalJobId && value.attempt === 1 &&
    typeof value.binding === 'string' && hex.test(value.binding) && typeof value.sha256 === 'string' && hex.test(value.sha256) &&
    typeof value.signature === 'string' && hex.test(value.signature) && Number.isSafeInteger(value.expiresAt) && value.expiresAt! > Date.now();
}

export async function compoundEditCommand(command:Command,pageId:string|undefined,flags:Record<string,string|boolean>):Promise<string> {
  if (!pageId || pageId.startsWith('-') || !Object.hasOwn(compoundEditSwitches,command) ||
      Object.keys(flags).some(k => !compoundEditSwitches[command].includes(k)) || flags.json !== undefined && typeof flags.json !== 'boolean') throw Error(compoundEditHelp);
  const value = (name:string) => { const v = flags[name]; if (typeof v !== 'string' || !v.trim()) throw Error(`Provide --${name}.`); return v; };
  const versionId = value('version'), pin = {pageId,versionId};
  let reply:Reply, proposalJobId:string;
  if (command === 'compound-edit-propose') {
    const file = value('file'), direction = value('direction'), requestKey = value('request-key');
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(requestKey) || direction.length > 2_000) throw Error(compoundEditHelp);
    const bytes = await readLocalBytes(file,2_000_000);
    if (!bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))) throw Error('Choose a local PNG up to 2 MB.');
    reply = await request({...pin,operation:'propose',direction,filename:basename(file),base64:bytes.toString('base64'),requestKey});
    if (!reply.jobId || reply.jobId !== reply.proposalJobId || reply.requestKey !== requestKey) throw Error('The receipt does not match the original proposal request.');
    proposalJobId = reply.jobId;
  } else {
    proposalJobId = value('proposal'); const target = {...pin,proposalJobId,attempt:1};
    if (command === 'compound-edit-open') {
      const out = resolve(requireLocalPath(value('out'))); if (!/\.html?$/i.test(out)) throw Error('Choose a new .html file for the private preview.');
      reply = await request({...target,operation:'open'});
      if (reply.standInOnly !== true || reply.requiredMicros !== 0 || !isReview(reply,pageId,versionId,proposalJobId) ||
          typeof reply.html !== 'string' || !reply.html || Buffer.byteLength(reply.html) > maxFrame || createHash('sha256').update(reply.html).digest('hex') !== reply.sha256)
        throw Error('No verified private preview was returned.');
      const {attempt,binding,sha256,expiresAt,signature} = reply, review:Review = {...pin,proposalJobId,attempt,binding,sha256,expiresAt,signature};
      await writeFile(out,reply.html,{flag:'wx',mode:0o600});
      if (await localDigest(out) !== sha256) throw Error('The saved preview changed. Open a new private snapshot.');
      await writeFile(out+'.review.json',JSON.stringify(review)+'\n',{flag:'wx',mode:0o600});
      const url = pathToFileURL(out).href;
      return flags.json ? JSON.stringify({...target,sha256,expiresAt,url}) : `Private proposal ${proposalJobId}: ${url}\nOpen this file to review it. Nothing has been applied.`;
    }
    if (flags.yes !== true) throw Error('Nothing decided. Review the local file and confirm this exact proposal with --yes.');
    const preview = resolve(requireLocalPath(value('preview'))), proof:Partial<Review> = JSON.parse((await readLocalBytes(preview+'.review.json',4096)).toString('utf8'));
    if (!proof || !isReview(proof,pageId,versionId,proposalJobId) || await localDigest(preview) !== proof.sha256) throw Error('The preview changed, expired or belongs to a different proposal. Nothing decided.');
    const {binding,sha256,expiresAt,signature} = proof;
    reply = await request({...target,binding,sha256,expiresAt,signature,operation:'decide',decision:command === 'compound-edit-apply' ? 'apply' : 'dismiss',yes:true});
  }
  if (reply.pageId !== pageId || reply.versionId !== versionId || reply.proposalJobId !== proposalJobId || reply.attempt !== 1 || reply.standInOnly !== true || reply.requiredMicros !== 0 ||
      (command === 'compound-edit-dismiss' ? reply.status !== 'rejected' : !reply.jobId || !['queued','running','done','failed','cancelled'].includes(reply.status??'')) ||
      command === 'compound-edit-apply' && reply.status === 'done' && (!reply.appliedVersionId || reply.appliedVersionId === versionId)) throw Error('Could not verify the native decision receipt. Repeat the original request.');
  const result = {...pin,proposalJobId,attempt:reply.attempt,status:reply.status,...(reply.jobId && {jobId:reply.jobId}),...(reply.appliedVersionId && {appliedVersionId:reply.appliedVersionId})};
  return flags.json ? JSON.stringify(result) : [`Proposal ${proposalJobId} · ${reply.status}`,reply.jobId && `Job: ${reply.jobId}`,reply.appliedVersionId && `Saved version: ${reply.appliedVersionId}`].filter(Boolean).join('\n');
}
