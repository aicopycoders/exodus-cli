import { createHash } from 'node:crypto';
import { apiPostDashboard } from './client.js';
import { hasDuplicateFlagOccurrence, type StrictInvocationGuard } from './landers-input.js';
import { readLocalBytes } from './landers-local-file.js';

const pin = ['version','proposal','attempt','json'];
export const ordinaryVariationSwitches = {
  'variation-propose':['version','direction','picture-section','picture','section','image','upload','sha256','json'],
  'variation-inspect':pin,
  'variation-confirm':[...pin,'digest','yes'],
  'variation-retry':[...pin,'job','failed-attempt','digest','yes'],
};
export const ordinaryVariationHelp = `  exodus landers variation-propose PAGE --version CURRENT --direction TEXT --picture-section SLICE --picture IMAGE_ID [--section SLICE] --image PATH [--sha256 HASH] [--json]
      Private $0 imported ZIP only. Get --picture-section and --picture from edit-targets PAGE --version CURRENT --variations. Listing does not approve a replacement. Supply one JPEG, PNG, WebP or still GIF up to 2 MB, or --upload FILE_ID --sha256 HASH instead. No page is changed by proposing.
  exodus landers variation-inspect PAGE --version CURRENT --proposal JOB --attempt PROPOSAL_ATTEMPT [--json]
  exodus landers variation-confirm PAGE --version CURRENT --proposal JOB --attempt PROPOSAL_ATTEMPT --digest PROPOSAL_SHA256 --yes [--json]
      Read the saved proposal before confirming one separate page. Inspect the same proposal and attempt for the result.
  exodus landers variation-retry PAGE --version CURRENT --proposal JOB --attempt PROPOSAL_ATTEMPT --job FAILED_JOB --failed-attempt N --digest SHA256 --yes [--json]
      Only for an inspected retryable failure. Use its input digest for a proposal, its saved proposal digest for a fork. If delivery is unconfirmed, repeat the unchanged command instead.`;

type Flags = Record<string,string|boolean>;
type Reply = { pageId:string; versionId:string; proposalJobId:string; attempt:number; jobId:string; jobAttempt:number; retryable:boolean; status:string;
  target:{sliceId:string;imageId:string}; upload:{fileId:string;sha256:string}; inputSha256:string; decision:'applied'|'rejected'|null;
  review:{digest:string;instruction:string;summary:string;section:string|null;before:string;after:string}|null;
  saved:{pageId:string;versionId:string}|null; error?:string };
const id = (s:unknown):s is string => typeof s === 'string' && /^[A-Za-z0-9][A-Za-z0-9_;-]{0,127}$/.test(s);
const address = (s:unknown):s is string => typeof s === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(s);
const hash = (s:unknown):s is string => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
const prose = (s:unknown):s is string => typeof s === 'string' && s.trim().length > 0 && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/.test(s);
const positive = (n:unknown):n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0;
const attemptArg = (s:unknown) => typeof s === 'string' && /^[1-9]\d*$/.test(s) && positive(Number(s));

export async function ordinaryVariationCommand(command:keyof typeof ordinaryVariationSwitches, pageId:string, flags:Flags, guard?:StrictInvocationGuard) {
  const { version:versionId, proposal:proposalJobId, attempt, digest, direction, image, upload, section, 'picture-section':sliceId, picture:imageId } = flags;
  if ((guard?.positionals && guard.positionals.length !== 1) || hasDuplicateFlagOccurrence(guard?.occurrences) || !id(pageId) || !id(versionId)) throw Error(ordinaryVariationHelp);
  let body:object, expectedImageHash:string|undefined;
  if (command === 'variation-propose') {
    if (!prose(direction) || direction.trim() !== direction || direction.length > 2000 || !address(sliceId) || !address(imageId) ||
        section !== undefined && section !== sliceId || (upload === undefined) === (image === undefined) || flags.sha256 !== undefined && !hash(flags.sha256)) throw Error(ordinaryVariationHelp);
    body = { operation:'propose',pageId,versionId,direction,target:{sliceId,imageId},...(section && {section}) };
    if (image !== undefined) {
      if (typeof image !== 'string' || !image.trim()) throw Error(ordinaryVariationHelp);
      let bytes:Buffer;
      try { bytes = await readLocalBytes(image,2_000_000); }
      catch { throw Error('Choose one unchanged regular image file up to 2 MB, not a link.'); }
      if (!bytes.length) throw Error('The selected picture is empty.');
      expectedImageHash = createHash('sha256').update(bytes).digest('hex');
      if (flags.sha256 !== undefined && flags.sha256 !== expectedImageHash) throw Error('The local image no longer matches the original SHA-256. Nothing was requested.');
      console.error(`Picture SHA-256: ${expectedImageHash}. Keep these bytes and use --sha256 ${expectedImageHash} if retrying.`);
      body = { ...body,image:bytes.toString('base64') };
    } else {
      if (!id(upload) || !hash(flags.sha256)) throw Error(ordinaryVariationHelp);
      expectedImageHash = flags.sha256;
      body = { ...body,upload:{fileId:upload,sha256:flags.sha256} };
    }
  } else {
    if (!id(proposalJobId) || !attemptArg(attempt) || command !== 'variation-inspect' && (flags.yes !== true || !hash(digest))) throw Error(ordinaryVariationHelp);
    const operation = command.slice('variation-'.length);
    body = {pageId,versionId,proposalJobId,attempt:Number(attempt),operation,...(operation !== 'inspect' && {yes:true,digest})};
    if (command === 'variation-retry') {
      if (!id(flags.job) || !attemptArg(flags['failed-attempt'])) throw Error(ordinaryVariationHelp);
      body = {...body,jobId:flags.job,failedAttempt:Number(flags['failed-attempt'])};
    }
  }
  const {ok,status,data:r} = await apiPostDashboard<Reply>('/api/v2/landers/ordinary-variation',body);
  if (!ok || !r || r.error) throw Error(r?.error || `Variation could not be confirmed (HTTP ${status}).`);
  const invalid = () => Error('The reply does not confirm the exact saved variation. Inspect the original proposal and attempt.');
  const retry = command === 'variation-retry', fork = r.jobId !== r.proposalJobId, review = r.review;
  if (r.pageId !== pageId || r.versionId !== versionId || !id(r.jobId) || !id(r.proposalJobId) || !positive(r.attempt) || !positive(r.jobAttempt) ||
      !fork && r.attempt !== r.jobAttempt || attempt !== undefined && r.attempt !== Number(attempt) + (retry && !fork ? 1 : 0) ||
      retry && (r.jobId !== flags.job || r.jobAttempt !== Number(flags['failed-attempt']) + 1 || digest !== (fork ? review?.digest : r.inputSha256)) ||
      typeof r.retryable !== 'boolean' || r.retryable && r.status !== 'failed' ||
      !address(r.target?.sliceId) || !address(r.target?.imageId) || !id(r.upload?.fileId) || !hash(r.upload.sha256) || !hash(r.inputSha256) ||
      !['queued','running','done','failed','cancelled'].includes(r.status) || ![null,'rejected','applied'].includes(r.decision) ||
      (proposalJobId !== undefined && proposalJobId !== r.proposalJobId) || (expectedImageHash && (r.upload.sha256 !== expectedImageHash ||
        r.target.sliceId !== sliceId || r.target.imageId !== imageId || upload !== undefined && r.upload.fileId !== upload ||
        createHash('sha256').update(JSON.stringify({instruction:direction,...(section && {sliceId:section})})).digest('hex') !== r.inputSha256))) throw invalid();
  if (r.status === 'cancelled' || r.decision === 'rejected') throw Error(`Variation ${r.jobId}: ${r.decision ?? r.status}. No saved child confirmed.`);
  if (!!review !== (r.status === 'done' || fork) || review !== null && (!review || !hash(review.digest) || !prose(review.instruction) ||
      !prose(review.summary) || !prose(review.before) || !prose(review.after) || review.before === review.after ||
      review.section !== null && review.section !== r.target.sliceId || command === 'variation-propose' && (review.instruction !== direction || review.section !== (section ?? null))) ||
      command === 'variation-confirm' && (!fork || review?.digest !== digest) ||
      !!r.saved !== (fork && r.status === 'done') || (r.decision === 'applied') !== !!r.saved ||
      r.saved !== null && (!r.saved || !id(r.saved.pageId) || !id(r.saved.versionId) || r.saved.pageId === pageId || r.saved.versionId === versionId)) throw invalid();
  const locator = `'${pageId}' --version '${versionId}' --proposal '${r.proposalJobId}' --attempt ${r.attempt}`;
  if (r.status === 'failed') {
    const failure = `Variation ${r.jobId}, attempt ${r.jobAttempt}, failed. No separate page was saved.`;
    const advice = r.retryable
      ? `To retry: exodus landers variation-retry ${locator} --job '${r.jobId}' --failed-attempt ${r.jobAttempt} --digest ${review?.digest ?? r.inputSha256} --yes`
      : 'This attempt cannot be retried.';
    if (command !== 'variation-inspect') throw Error(`${failure}\n${advice}`);
    return flags.json ? JSON.stringify(r) : `${failure}\n${advice}`;
  }
  if (flags.json) return JSON.stringify(r);
  const lines = [`${fork?'Fork':'Proposal'} ${r.jobId}, attempt ${r.jobAttempt}: ${r.status}. Source: ${pageId}, version ${versionId}.`,
    `Original picture: ${r.target.sliceId}/${r.target.imageId}. Replacement: ${r.upload.fileId}, SHA-256 ${r.upload.sha256}.`];
  if (review) lines.push(`${review.section?`Section ${review.section}`:'Whole page'}: ${review.instruction}`,review.summary,`Before: ${review.before}`,`After: ${review.after}`);
  if (r.saved) lines.push(`Saved one separate page ${r.saved.pageId}, version ${r.saved.versionId}.`);
  else if (!fork && review) lines.push(`To save one separate page: exodus landers variation-confirm ${locator} --digest ${review.digest} --yes`);
  else lines.push(`Reopen: exodus landers variation-inspect ${locator}`);
  return lines.join('\n');
}
