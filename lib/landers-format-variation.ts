import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { apiGetDashboard, apiPostDashboard, getDashboardUrl } from './client.js';
import { pinFormatRequest } from './landers-format-pin.js';

const destination = 'sales/pdp-confirmation';
export const formatVariationHelp = `exodus landers variation PAGE --version CURRENT --template ${destination} --direction TEXT --request-key UUID --yes [--json]
  Private $0 stand-in: only an eligible current approved sales/pdp-cold-bundle checkout can use this format. Retry with the same UUID and unchanged command.`;
const root = '/api/v2/landers', auth = { activeBrandOverride: '' };
type Pin = { pageId: string; versionId: string };
type Plan = Pin & { destination: string; optionCount: number; pictureCount: number; binding: string };
type Receipt = Pin & { destination: string; jobId: string; attempt: number; status: string; saved: Pin | null };
const uuid4 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const validId = (id: unknown): id is string => typeof id === 'string' && id.length > 0 && id.length <= 128 && id.trim() === id;
const retry = 'Repeat the original format command with the same request key.';

export async function formatVariationCommand(pageId: string, flags: Record<string, string | boolean>) {
  const { version: versionId, template, direction, 'request-key': requestKey, yes, json } = flags;
  // The shared parser keeps the last duplicate flag and ignores extra positionals. Neither is confirmation.
  let words = 5; // node, bin, landers, variation, PAGE
  for (const name in flags) {
    if (!['version', 'template', 'direction', 'request-key', 'yes', 'json'].includes(name)) throw Error(formatVariationHelp);
    words += typeof flags[name] === 'string' ? 2 : 1;
  }
  if (!validId(pageId) || pageId.startsWith('-') || !validId(versionId) || template !== destination || typeof direction !== 'string' ||
      direction.length < 1 || direction.length > 2000 || direction.trim() !== direction || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f<>]/.test(direction) ||
      typeof requestKey !== 'string' || requestKey.length !== 36 || !uuid4.test(requestKey) || yes !== true ||
      process.argv.length !== words) throw Error(formatVariationHelp);
  const source = { pageId, versionId };
  const plan = await apiPostDashboard<(Plan & { error?: string }) | null>(root + '/format-variation/read', source, auth);
  if (!plan.ok) throw Error(plan.data?.error || `Format discovery unavailable (HTTP ${plan.status}).`);
  if (!plan.data || plan.data.pageId !== pageId || plan.data.versionId !== versionId || plan.data.destination !== destination ||
      plan.data.optionCount !== 2 || plan.data.pictureCount !== 3 || typeof plan.data.binding !== 'string' || !/^[a-f0-9]{64}$/.test(plan.data.binding)) {
    throw Error('This format is unavailable for the selected checkout version. Nothing was requested.');
  }
  const material = { ...source, destination, direction, requestKey, binding: plan.data.binding, yes };
  await pinFormatRequest(requestKey, createHash('sha256').update(JSON.stringify([getDashboardUrl(), material])).digest('hex'));
  async function submit(): Promise<Receipt> {
    const res = await apiPostDashboard<Receipt & { error?: string }>(root + '/format-variation/submit', material, auth)
      .catch(() => { throw Error(`Format response lost. ${retry}`); });
    if (!res.ok) throw Error(`${res.data?.error || `Format unavailable (HTTP ${res.status}).`} ${retry}`);
    const r = res.data;
    if (!r || r.pageId !== pageId || r.versionId !== versionId || r.destination !== destination || r.attempt !== 1 || !validId(r.jobId)) {
      throw Error(`The receipt does not match the requested checkout. ${retry}`);
    }
    return r;
  }
  let receipt = await submit();
  const jobId = receipt.jobId;
  if (receipt.status === 'running' || receipt.status === 'queued') {
    console.error(`Following format job ${jobId}. ${retry}`);
    // Poll the original job without a local brand override. Only the member action can verify the actual saved child.
    for (;;) {
      const res = await apiGetDashboard<{ jobId: string; status: string }>(root + '/jobs/' + encodeURIComponent(jobId), auth);
      if (!res.ok || res.data?.jobId !== jobId) throw Error(`Could not read the original job. ${retry}`);
      if (res.data.status === 'done') break;
      if (res.data.status !== 'queued' && res.data.status !== 'running') throw Error(`Format job ${jobId}: ${res.data.status}. No saved variation confirmed.`);
      await sleep(2000);
    }
    receipt = await submit();
  }
  if (receipt.jobId !== jobId || receipt.status !== 'done' || !validId(receipt.saved?.pageId) || !validId(receipt.saved?.versionId) ||
      receipt.saved.pageId === pageId || receipt.saved.versionId === versionId) throw Error(`Format job ${jobId}: ${receipt.status}. No separate saved variation confirmed.`);
  const result = { sourcePageId: pageId, sourceVersionId: versionId, destination, requestKey, jobId, status: receipt.status,
    pageId: receipt.saved.pageId, versionId: receipt.saved.versionId };
  return json ? JSON.stringify(result) : `Saved ${destination} as page ${result.pageId}, version ${result.versionId}.\nOriginal job: ${jobId}. Source unchanged: ${pageId}, version ${versionId}.`;
}
