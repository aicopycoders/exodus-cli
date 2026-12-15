import { readLocalBytes } from './landers-local-file.js';
import { apiPostDashboard } from './client.js';
import { follow } from './landers-api.js';

export const checkoutBuildOptions = ['hero-gif','one-kit-gif','two-kit-gif','one-kit-url','two-kit-url'];
export const checkoutBuildHelp = `  exodus landers build --template sales/pdp-cold-bundle --brand ID --product ID --brief TEXT --offer-url URL
      --one-kit-url URL --two-kit-url URL --hero-gif HERO.gif --one-kit-gif ONE.gif --two-kit-gif TWO.gif
      --review-image-plan --request-key UUID --yes [--name TEXT] [--json]
      Private written Checkout only ($0). Give the one- and two-kit prices in the brief and a distinct checkout link for each.
      Use three distinct original product GIFs, up to 10 MiB each. Retry with the SAME UUID, brand, setup and originals.`;
const retry = 'Retry the original checkout Build with the same request key and unchanged pictures and choices.';
const gifLimit = 10 * 1024 * 1024;
type Choices = {workspaceId:string;productId:string|null;templateId:string;name:string;brief:string;offerUrl:string};
type Receipt = {requestKey:string;requiredMicros:0;jobId:string;attempt:1;status:string;delivery:string;result:{pageId:string;versionId:string}|null};

async function original(path:string,role:string) {
  const bytes = await readLocalBytes(path,gifLimit);
  if (!/^GIF8[79]a$/.test(bytes.subarray(0,6).toString('latin1'))) throw Error(`Choose the original ${role} GIF.`);
  return new File([new Uint8Array(bytes)],`${role}.gif`,{type:'image/gif'});
}

export async function checkoutBuild(choices:Choices,flags:Record<string,string|boolean>) {
  const allowed = ['brand','product','template','name','brief','offer-url','request-key','review-image-plan','yes','json',...checkoutBuildOptions];
  // The common parser drops extra positionals and keeps the last repeated flag. Neither is approval.
  const words = Object.entries(flags).reduce((n,[,v])=>n+(typeof v==='string'?2:1),4);
  const requestKey = flags['request-key'];
  if (choices.templateId!=='sales/pdp-cold-bundle' || !choices.productId || flags['review-image-plan']!==true || flags.yes!==true ||
      flags.json!==undefined && flags.json!==true || typeof requestKey!=='string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(requestKey) ||
      Object.keys(flags).some(k=>!allowed.includes(k)) || process.argv.length!==words) throw Error(checkoutBuildHelp);
  const value = (key:string) => {const s=flags[key];if(typeof s!=='string' || !s.trim() || s!==s.trim())throw Error(checkoutBuildHelp);return s;};
  const form = new FormData();
  for (const [k,v] of Object.entries({...choices,productId:choices.productId,requestKey,yes:'true',oneKitUrl:value('one-kit-url'),twoKitUrl:value('two-kit-url')})) form.set(k,v);
  for (const [field,flag] of [['hero','hero-gif'],['oneKit','one-kit-gif'],['twoKit','two-kit-gif']] as const) form.set(field,await original(value(flag),field));
  async function submit(intent:'review-checkout-build'|'resume-reviewed-checkout-build') {
    form.set('intent',intent);
    const {ok,status,data} = await apiPostDashboard<Receipt & {error?:string}>('/api/v2/landers/image-plan',form,{checkoutMultipart:true,activeBrandOverride:''})
      .catch(()=>{throw Error(`Checkout Build response lost. ${retry}`);});
    if (!ok) throw Error(`${data?.error || `Checkout Build unavailable (HTTP ${status}).`} ${retry}`);
    if (data?.requestKey!==requestKey || data.attempt!==1 || data.requiredMicros!==0 || typeof data.jobId!=='string' || !data.jobId) throw Error(`Invalid private Build receipt. ${retry}`);
    return data;
  }
  let receipt = await submit('review-checkout-build');
  const {jobId} = receipt;
  if ((receipt.status==='queued' && receipt.delivery==='accepted') || receipt.status==='running') {
    await follow(jobId); // Status is progress only. Reopen the protected receipt for the actual original page/version.
    receipt = await submit('resume-reviewed-checkout-build');
  }
  if (receipt.jobId!==jobId || receipt.status!=='done' || receipt.delivery!=='closed' || typeof receipt.result?.pageId!=='string' || !receipt.result.pageId ||
      typeof receipt.result.versionId!=='string' || !receipt.result.versionId) throw Error(`Checkout Build ${jobId}: no saved original confirmed. ${retry}`);
  return { jobId,status:'done' as const,pageId:receipt.result.pageId,versionId:receipt.result.versionId,requestKey,requiredMicros:0 };
}
