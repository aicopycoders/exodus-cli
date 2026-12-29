import { postBuild } from './landers-member-build.js';
import { requireLocalPath } from './read-bytes.js';
import { createHash, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { readLocalBytes } from './landers-local-file.js';
import { readPrivateReceipt } from './landers-private-receipt.js';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { apiPostDashboard } from './client.js';
import { micros, usd } from './landers-money.js';
import { outsideBlock, outsideLine } from './outside-text.js';

export const imagePlanSwitches={
  'image-plan-read':['version','json'], 'image-plan-open':['version','out','json'], 'image-plan-prepare':['version','generate','json'],
  'image-plan-resume':['version','json'], 'image-plan-choose':['version','file','out','json'],
  'image-plan-steer':['version','plan','selections','picture','scene','json'],
  'image-plan-confirm':['version','choice','generate','freeze','plan','request-key','max-spend','yes','json'],
};
export const imagePlanHelp=`  exodus landers build … --review-image-plan --request-key UUID [--max-spend USD --yes]
      Plan First: one limit covers writing now and images after you approve the scenes.
      Confirm with the exact quoted USD and the SAME key and setup. Practice builds cost $0.
  exodus landers image-plan-steer PAGE --version VERSION --plan PLAN --picture 2 --scene "A hiker drinks tea under a cedar."
      Change one image's sentence. Use the returned version, plan and price to confirm.
  exodus landers image-plan-steer PAGE --version VERSION --plan PLAN --selections 0,1,0
      One option index per frame, in order. Read the returned version and plan before confirming.
  exodus landers image-plan-confirm PAGE --version VERSION --plan PLAN --max-spend USD --request-key KEY --yes
      Fill exactly this version. Reuse the same confirmation after a lost reply. After a failed fill, read the plan for a new missing-frame key and ceiling.
  exodus landers image-plan-read PAGE --version BUILD_VERSION
  exodus landers image-plan-open PAGE --version BUILD_VERSION --out NEW.html
      Open the returned local file link to see the current saved frame. Private snapshot, not an export for publishing.
      Checkout: inspect the measured mechanism diagram in its original private frame. A placement-only review cannot order an image.
  exodus landers image-plan-prepare PAGE --version BUILD_VERSION --generate
      Review Generate for the first warning sign or an eligible checkout diagram. Read both frame sizes and the freeze hash. Nothing is drawn yet.
  exodus landers image-plan-confirm PAGE --version BUILD_VERSION --generate --freeze SHA256 --yes
      Retry only with the same displayed hash. The result stays on the original page.
  exodus landers image-plan-resume PAGE --version BUILD_VERSION
      Resume only a previously authorized step whose delivery is unconfirmed. After checkout confirmation, open reports status, not the old blank frame.
  exodus landers image-plan-prepare PAGE --version BUILD_VERSION
      Instead, choose this path to supply your own PNG. The two paths cannot be mixed.
  exodus landers image-plan-choose PAGE --version BUILD_VERSION --file MY.png --out NEW_CHOICE.json
  exodus landers image-plan-confirm PAGE --version BUILD_VERSION --choice NEW_CHOICE.json --yes
      Reuse this choice and unchanged PNG after a lost reply. Read/open with the original Build version to see the saved revision.`;
type Flags=Record<string,string|boolean>;
type BuildReceipt={jobId:string;requestKey:string;status:'queued'|'running'|'done'|'failed'|'cancelled';pageId?:string;versionId?:string;requiredMicros:number};
type Review={phase:'ready'|'choose'|'working'|'closed'|'failed'|'saved'|'ordinary'|'pending-picture';pageId?:string;versionId?:string;reviewVersionId?:string;planId?:string;
  fragment?:string;requiredMicros?:number;standInOnly?:boolean;canConfirm?:boolean;html?:string;message?:string;step?:string;status?:string;
  copy?:string[];
  branch?:null|'generate'|'supplied'|'checkout'|'first-build';label?:string;freezeSha256?:string;action?:'generate';frames?:{width:390|1280;boxWidth:number;boxHeight:number}[];canResume?:boolean;
  delivery?:string|{delivered:number[];missing:{ordinal:number;held:boolean}[]};
  slots?:{ordinal:number;where?:string;scene?:string;note?:string;hasProduct?:boolean;model?:string;role:string;medium:string;width:number;height:number;fit:string;options:string[];selected:number}[];
  job?:{jobId:string;status:string}; requestKey?:string; confirmation?:{jobId:string;requestKey:string;status:string;versionId?:string};
  retry?:{requestKey:string;requiredMicros:number};
  slot?:{ordinal:number;role:string;required:boolean;options:string[];selected:string|null}};
type LocalChoice={pageId:string;versionId:string;planId:string;choiceId:string;file:string;sha256:string};
const pngLimit=10*1024*1024;
const choiceLimit=64n*1024n; // Six short JSON fields, including the escaped local PNG path.
const uuid=/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const sha256=/^[a-f0-9]{64}$/;
function value(flags:Flags,key:string){const v=flags[key];if(typeof v!=='string'||!v.trim())throw Error(`Provide --${key}.`);return v;}
async function request<T>(body:object){
  const res=await postBuild<T & {error?:string}>('/api/v2/landers/image-plan',body);
  if(!res.ok || !res.data || res.data.error)throw Error(res.data?.error??`Landers refused this review (HTTP ${res.status}).`);
  return res.data;
}
export async function reviewedBuildQuote(choices:Record<string,unknown>,requestKey:string){
  if(!uuid.test(requestKey))throw Error('Provide --request-key UUID.');
  const quote=await request<{requestKey:string;standInOnly:boolean;requiredMicros:number}>({...choices,requestKey,operation:'quote-build',reviewImagePlan:true});
  if(quote.requestKey!==requestKey || !Number.isSafeInteger(quote.requiredMicros) || quote.requiredMicros<0 || quote.standInOnly!==(quote.requiredMicros===0))throw Error('Invalid reviewed Build quote.');
  return quote;
}
/** Only the opt-in arm of the existing Build command calls this with its exact choices and a recoverable key. */
export async function requestReviewedBuild(choices:Record<string,unknown>,flags:Flags){
  const requestKey=value(flags,'request-key');
  if(flags['review-image-plan']!==true || flags.yes!==true || !uuid.test(requestKey))throw Error('Confirm the reviewed Build with --yes and its original --request-key UUID.');
  const maxCostMicros=flags['max-spend']===undefined?undefined:micros(value(flags,'max-spend'));
  const job=await request<BuildReceipt>({...choices,requestKey,operation:'build',reviewImagePlan:true,yes:true,maxCostMicros});
  if(!job.jobId || job.requestKey!==requestKey || job.requiredMicros!==(maxCostMicros??0))throw Error('Invalid Build receipt. Retry the original request key.');return job;
}
async function picture(path:string){
  const b=await readLocalBytes(path,pngLimit);
  if(!b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))throw Error('This is not the original PNG.');
  return {bytes:b,sha256:createHash('sha256').update(b).digest('hex')};
}

async function readLocalChoice(path:string):Promise<LocalChoice> {
  return await readPrivateReceipt(path, choiceLimit, 'Use the original private image choice receipt.') as LocalChoice;
}

// Accept exactly the documented checkout wire shapes. In particular, queued/closed is not
// running or saved. A receipt never names a local preview, a renderer job, or a new decision.
function checkoutSummary(r:Review,command:keyof typeof imagePlanSwitches,flags:Flags):string|null {
  const invalid=():never=>{throw Error('Unrecognized checkout image review. Read the original Build version again.');};
  if(command==='image-plan-choose' || (command==='image-plan-prepare' || command==='image-plan-confirm') && !flags.generate)return invalid();
  const exact=(...details:string[])=>{
    const allowed=['phase','branch','pageId','versionId','reviewVersionId','standInOnly','requiredMicros',...details];
    return Object.keys(r).every(k=>allowed.includes(k));
  };
  const result=(text:string)=>flags.json?JSON.stringify(r):text;
  if(r.phase!=='saved' && r.versionId!==r.reviewVersionId)return invalid();
  switch(r.phase){
    case 'pending-picture': {
      if(command==='image-plan-resume' || command==='image-plan-confirm' || r.label!=='Mechanism diagram' ||
        r.fragment!=='review-mechanism-picture' || !Array.isArray(r.frames) || r.frames.length!==2 ||
        !r.frames.every((f,i)=>f && f.width===(i===0?390:1280) && Number.isFinite(f.boxWidth) && f.boxWidth>0 &&
          Number.isFinite(f.boxHeight) && f.boxHeight>0 && Object.keys(f).every(k=>['width','boxWidth','boxHeight'].includes(k))))return invalid();
      const details=['label','fragment','frames',...(command==='image-plan-open'?['html']:[])];
      const placement=r.canConfirm===false;
      if(placement ? !exact(...details,'canConfirm') || command==='image-plan-prepare' :
        !exact(...details,'action','freezeSha256') || r.action!=='generate' || typeof r.freezeSha256!=='string' || !sha256.test(r.freezeSha256))return invalid();
      if(command==='image-plan-open')return null; // Write the private frame; never print the HTML as JSON.
      return result([`${r.label} · pending placement · ${r.versionId}`,...r.frames.map(f=>`${f.width}px viewport: ${f.boxWidth} × ${f.boxHeight}px image`),
        placement?'Placement only. No image order or spend has been approved.':
          `Nothing drawn. To approve this $0 diagram, use image-plan-confirm with --generate --freeze ${r.freezeSha256} --yes.`].join('\n'));
    }
    case 'working':
      if(!exact('status','delivery','canResume'))return invalid();
      if(r.status==='queued' && r.delivery==='unconfirmed' && r.canResume===true)return result('Diagram authorized; delivery unconfirmed. Use image-plan-resume with the original version. Nothing saved yet.');
      if(r.status==='queued' && r.delivery==='accepted' && r.canResume===false)return result('Diagram queued; delivery accepted. Use image-plan-read to check the original version.');
      if(r.status==='running' && r.delivery==='closed' && r.canResume===false)return result('Diagram running. Use image-plan-read to check the original version. Nothing saved yet.');
      return invalid();
    case 'closed':
      if(!exact('status') || r.status!=='queued')return invalid();
      return result('The diagram remained queued and its delivery window closed. It cannot resume. No saved revision.');
    case 'failed':
      if(!exact('status') || r.status!=='failed' && r.status!=='cancelled')return invalid();
      return result(`Diagram ${r.status}. No saved revision.`);
    case 'saved':
      if(!exact() || typeof r.versionId!=='string' || !r.versionId || r.versionId===r.reviewVersionId)return invalid();
      return result(`Diagram saved on the original page, version ${r.versionId}. The pending placement is no longer available as a local frame.`);
    default:return invalid();
  }
}

export async function imagePlanCommand(command:keyof typeof imagePlanSwitches,pageId:string|undefined,flags:Flags):Promise<string>{
  if(!pageId || pageId.startsWith('-'))throw Error('Provide the page ID from the reviewed Build.');
  if(!Object.hasOwn(imagePlanSwitches,command) || Object.keys(flags).some(k=>!imagePlanSwitches[command].includes(k)))throw Error('Unsupported image review option.');
  const versionId=value(flags,'version'),pin={pageId,versionId};
  let out:string|undefined;
  if(command==='image-plan-open'){
    out=resolve(requireLocalPath(value(flags,'out')));if(!/\.html?$/i.test(out))throw Error('Choose a new .html file for the private preview.');
  }
  if(flags.generate!==undefined && flags.generate!==true)throw Error('Use --generate without a value.');
  if((flags.generate && flags.choice!==undefined) || (flags.freeze!==undefined && !flags.generate))throw Error('Use either --generate --freeze SHA256 or --choice RECEIPT, never both.');
  let r:Review;
  if(command==='image-plan-steer' || flags.plan!==undefined){
    const planId=value(flags,'plan');
    if(!sha256.test(planId)) throw Error('Use the plan ID from this exact version.');
    if(command==='image-plan-steer'){
      if(flags.picture!==undefined || flags.scene!==undefined){
        const ordinal=value(flags,'picture'), scene=value(flags,'scene').trim();
        if(flags.selections!==undefined || !/^[1-9][0-9]{0,2}$/.test(ordinal) || scene.length>500)
          throw Error('Use one --picture number and a sentence of up to 500 characters.');
        const current=await request<Review>({...pin,operation:'read'});
        if(current.branch!=='first-build' || current.pageId!==pageId || current.versionId!==versionId || current.planId!==planId || !current.slots)
          throw Error('Read the current plan and try again.');
        const slot=current.slots[Number(ordinal)-1];
        if(!slot || slot.ordinal!==Number(ordinal) || !slot.options[slot.selected]?.startsWith('draw'))
          throw Error('Choose an image that will be drawn.');
        const notes=current.slots.map(s=>s.ordinal===slot.ordinal ? scene : s.note ?? '');
        r=await request<Review>({...pin,operation:'steer',planId,selections:current.slots.map(s=>s.selected),notes});
      }else{
        const raw=value(flags,'selections');
        if(!/^(?:[0-9]|1[0-6])(?:,(?:[0-9]|1[0-6])){0,127}$/.test(raw))throw Error('Give one option index per frame, separated by commas.');
        r=await request<Review>({...pin,operation:'steer',planId,selections:raw.split(',').map(Number)});
      }
    }else{
      const requestKey=value(flags,'request-key');
      if(flags.generate!==undefined || flags.choice!==undefined || flags.freeze!==undefined || flags.yes!==true ||
        !(uuid.test(requestKey) || requestKey==='review:'+planId || /^missing:[a-zA-Z0-9]{1,100}$/.test(requestKey)))throw Error('Confirm only this plan with its exact --max-spend, quoted request key and --yes.');
      const maxCostMicros=micros(value(flags,'max-spend'));
      r=await request<Review>({...pin,operation:'confirm-plan',planId,requestKey,maxCostMicros,yes:true});
      if(r.planId!==planId || r.requestKey!==requestKey || r.versionId!==versionId || r.requiredMicros!==maxCostMicros || !r.job?.jobId)throw Error('Retry the original confirmation key.');
    }
    if(r.branch!=='first-build')throw Error('Not the reviewed template Build.');
  }else if(flags['request-key']!==undefined || flags['max-spend']!==undefined)throw Error('Use these options only with --plan.');
  else if(command==='image-plan-confirm' && flags.generate){
    if(flags.yes!==true)throw Error('Nothing saved. Confirm the reviewed Generate choice with --yes.');
    const freezeSha256=value(flags,'freeze');if(!sha256.test(freezeSha256))throw Error('Provide the exact displayed --freeze SHA256.');
    r=await request<Review>({...pin,operation:'confirm-generate',freezeSha256,yes:true});
  }else if(command==='image-plan-confirm'){
    if(flags.yes!==true)throw Error('Nothing saved. Confirm this exact image with --yes.');
    const c=await readLocalChoice(value(flags,'choice'));
    if(!c || c.pageId!==pageId || c.versionId!==versionId || typeof c.planId!=='string' || typeof c.choiceId!=='string' || !uuid.test(c.choiceId) ||
      typeof c.file!=='string' || typeof c.sha256!=='string' || !sha256.test(c.sha256))throw Error('Choose the receipt for this exact Build version.');
    const p=await picture(c.file).catch(error=>{
      if((error as NodeJS.ErrnoException).code)throw Error('Cannot reopen the selected PNG. Nothing saved.');
      throw error;
    });
    if(p.sha256!==c.sha256)throw Error('The selected PNG changed. Nothing saved.');
    r=await request<Review>({...pin,operation:'confirm',planId:c.planId,choiceId:c.choiceId,base64:p.bytes.toString('base64'),requiredMicros:0,yes:true});
  }else{
    const operation=command==='image-plan-open'?'open':command==='image-plan-resume'?'resume':
      command==='image-plan-prepare'?(flags.generate?'prepare-generate':'prepare'):'read';
    r=await request<Review>({...pin,operation});
  }
  if(r.phase==='ordinary' && command==='image-plan-read' && Object.keys(r).length===1)return flags.json?JSON.stringify(r):'This page was made with One Shot, not Plan First.';
  if(r.pageId!==pageId || (r.branch!=='first-build' && (r.standInOnly!==true || r.requiredMicros!==0)) ||
    (r.reviewVersionId!==versionId && !(r.branch==='checkout' && r.phase==='saved' && r.versionId===versionId && typeof r.reviewVersionId==='string' && r.reviewVersionId)))throw Error('The response did not match this image review.');
  if(r.branch==='first-build'){
    if(typeof r.standInOnly!=='boolean' || typeof r.requiredMicros!=='number' || !Number.isSafeInteger(r.requiredMicros) || r.requiredMicros<0 || (r.standInOnly && r.requiredMicros!==0))throw Error('Invalid Image Plan ceiling.');
    const price=usd(r.requiredMicros);
    if(!r.versionId || !r.planId || !sha256.test(r.planId) || (command!=='image-plan-steer' && r.versionId!==versionId))throw Error('Invalid Image Plan pin.');
    if(out){
      if(!r.html)throw Error('No private preview available.');
      await writeFile(out,r.html,{flag:'wx',mode:0o600});const {html:_,...view}=r,url=pathToFileURL(out).href;
      return flags.json?JSON.stringify({...view,url}):`Private Image Plan preview: ${url}`;
    }
    const pin = `${pageId} --version ${r.versionId}`;
    const resume = `exodus landers image-plan-resume ${pin}`;
    if(r.job)return flags.json?JSON.stringify(r):[
      `Approved at most ${price} within your page limit · ${r.job.status}. Check exodus landers status ${r.job.jobId} for the saved page.`,
      r.job.status==='queued' && `If interrupted: ${resume}`,
    ].filter(Boolean).join('\n');
    if(!Array.isArray(r.slots))throw Error('No frame selections in this plan.');
    if(flags.json)return JSON.stringify(r);
    const approve = (key:string, cost:number) => `exodus landers image-plan-confirm ${pin} --plan ${r.planId} --max-spend ${usd(cost).slice(1)} --request-key ${key} --yes`;
    let count = 0, edit: (typeof r.slots)[number] | undefined;
    for (const slot of r.slots) if (slot.options[slot.selected]?.startsWith('draw')) {
      count++;
      edit ??= slot;
    }
    const action = count ? `Make ${count} Image${count === 1 ? '' : 's'}` : 'Finish Page';
    return [`Version ${r.versionId} · Plan ${r.planId}`,
      ...(r.copy?.length ? ['Copy', ...outsideBlock(r.copy.join('\n'))] : []),
      'Images', ...outsideBlock(r.slots.map(s=>[
        `${s.ordinal}. ${outsideLine(s.where || s.role)}`,outsideLine(s.note || s.scene),
        s.hasProduct===undefined ? undefined : s.hasProduct ? 'With product' : 'No product',s.model,
        s.options.map((o,i)=>i+': '+o+(i===s.selected?' (selected)':'')).join(', '),
      ].filter(Boolean).join(' · ')).join('\n')),
      !r.confirmation && edit && `Change a scene: exodus landers image-plan-steer ${pin} --plan ${r.planId} --picture ${edit.ordinal} --scene "New description"`,
      r.confirmation ? `Image order: ${r.confirmation.status} · ${r.confirmation.jobId} · original key: ${r.confirmation.requestKey}` :
        r.canConfirm ? `${action}, at most ${price}, included in your page limit: ${approve('review:'+r.planId,r.requiredMicros)}` : 'This plan cannot be confirmed.',
      r.confirmation?.versionId && `Saved version: ${r.confirmation.versionId}`,
      r.confirmation?.status==='queued' && `Resume the same order: ${resume}`,
      typeof r.delivery==='object' && `Saved images: ${r.delivery.delivered.join(', ') || 'none'}. Missing images: ${r.delivery.missing.map(s=>s.ordinal).join(', ') || 'none'}.`,
      r.retry && `Make only missing images · at most ${usd(r.retry.requiredMicros)}, included in your page limit: ${approve(r.retry.requestKey,r.retry.requiredMicros)}`,
    ].filter(Boolean).join('\n');
  }
  if(r.branch==='checkout'){
    const summary=checkoutSummary(r,command,flags);
    if(summary!==null)return summary;
  }else{
    if(r.phase==='ready' ? r.branch!==null :
      (r.branch!=='supplied' && r.branch!=='generate') || !['choose','working','failed','saved'].includes(r.phase))throw Error('Unrecognized image review.');
    if(flags.generate && r.branch!=='generate')throw Error('This was not a generated image review.');
  }
  if(out){
    if(typeof r.html!=='string' || !r.html || !r.fragment || !/^[\w-]+$/.test(r.fragment))throw Error('No saved frame available.');
    await writeFile(out,r.html,{flag:'wx',mode:0o600});const url=pathToFileURL(out);url.hash=r.fragment;
    const {html:_,...view}=r;return flags.json?JSON.stringify({...view,url:url.href}):`Private saved preview ($0): ${url.href}`;
  }
  if(command==='image-plan-choose'){
    if(r.branch==='generate')throw Error('This plan uses Generate. No PNG was selected.');
    if(r.phase!=='choose' || !r.slot || !r.planId)throw Error('Prepare the saved plan and wait for it before choosing a PNG.');
    const out=resolve(requireLocalPath(value(flags,'out'))),file=resolve(requireLocalPath(value(flags,'file'))),{sha256}=await picture(file);
    const choice:LocalChoice={...pin,planId:r.planId,choiceId:randomUUID(),file,sha256};
    // Exclusive on both platforms. On Windows, use a private directory: Node's mode
    // does not set or verify an owner-only DACL on this new file.
    await writeFile(out,JSON.stringify(choice)+'\n',{flag:'wx',mode:0o600});
    return flags.json?JSON.stringify({...r,canConfirm:true,slot:{...r.slot,selected:'supply-png'},choice:out}):`Selected your PNG for the first warning sign. Nothing uploaded. Confirm this $0 choice with --choice ${out} --yes.`;
  }
  if(r.branch==='generate'){
    if(r.phase==='choose' && (r.action!=='generate' || !r.freezeSha256 || !sha256.test(r.freezeSha256) ||
      r.frames?.length!==2 || !r.frames.every((f,i)=>f.width===(i===0?390:1280) && Number.isFinite(f.boxWidth) && f.boxWidth>0 && Number.isFinite(f.boxHeight) && f.boxHeight>0))){
      throw Error('The saved Generate choice is incomplete. Read the original Build version again.');
    }
    return flags.json?JSON.stringify(r):[`${r.phase}: Generate · ${r.versionId} · $0, private offline`,r.message,
      r.phase==='working' && `${r.step==='save'?'Saving the approved image':'Preparing the measured plan'}: ${r.status}. ${r.canResume?'Use image-plan-resume to resume the same step.':'Use image-plan-read to check its status.'}`,
      ...(r.frames??[]).map(f=>`${f.width}px viewport: ${f.boxWidth} × ${f.boxHeight}px image`),
      r.phase==='choose' && `Nothing drawn yet. To approve this plan, use image-plan-confirm with --generate --freeze ${r.freezeSha256} --yes.`,
      r.phase==='saved' && 'Open the saved frame using the original Build version.'].filter(Boolean).join('\n');
  }
  return flags.json?JSON.stringify(r):[`${r.phase}: ${r.branch==='supplied'?'Your PNG · ':''}${r.versionId} · $0, private offline`,r.message,r.status,
    r.slot && `${r.slot.ordinal}. ${r.slot.role} — ${r.slot.required?'required':'optional'}; ${r.slot.selected??(r.phase==='ready'?'not yet selected':'choose one PNG')}`,
    r.phase==='ready'?'Use image-plan-prepare --generate for a generated image, or image-plan-prepare without it for your PNG.':undefined,
    r.phase==='choose'?'Choose a local PNG, then confirm explicitly.':undefined].filter(Boolean).join('\n');
}
