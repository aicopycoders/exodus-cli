import { requireLocalPath } from './read-bytes.js';
import { parseCliModelOverrides } from './landers-model-flags.js';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { apiPostDashboard, getDashboardUrl } from './client.js';
import { readPrivateReceipt } from './landers-private-receipt.js';

const common = ['image-model', 'version', 'out', 'quote', 'freeze', 'yes', 'max-spend', 'json'];
export const pictureWorkSwitches = { 'pictures-make': common, 'picture-redraw': [...common, 'slot', 'note'] };
export const pictureWorkHelp = `  exodus landers pictures-make PAGE --version ID --out NEW_QUOTE [--image-model auto|flare|nano-banana-pro|seedream] [--json]
  exodus landers picture-redraw PAGE --version ID --slot NUMBER [--note TEXT] --out NEW_QUOTE [--image-model auto|flare|nano-banana-pro|seedream] [--json]
      List numbers with pictures PAGE --version ID. A quote saves the selection and price; it draws nothing.
      To start, repeat the same command and selection, replacing --out with:
        --quote NEW_QUOTE --freeze SHA256 --yes --max-spend EXACT_USD
      After a lost reply retry that exact confirmation, not a new quote. Only a saved result has a version link.`;

type Flags = Record<string, string | boolean>;
type Quote = { pageId: string; versionId: string; action: 'make' | 'redraw'; slot?: number; imageModel?: string; maxCostMicros: number; currency: 'USD'; standInOnly: boolean; quoteToken: string };
const refusal = 'Use the original private picture quote, freeze hash, version and selection. Nothing new was sent.';
const unreadable = 'The picture job reply was not confirmed. Retry only the original quote and options.';
function value(flags: Flags, name: string) {
  const v = flags[name];
  if (typeof v !== 'string' || !v.trim()) throw Error(`Provide --${name}.`);
  return v;
}
function record(v: unknown): v is Record<string, unknown> { return !!v && typeof v === 'object' && !Array.isArray(v); }
function id(v: unknown): v is string { return typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_;-]{0,127}$/.test(v); }
function matchingQuote(v: unknown, pageId: string, versionId: string, action: Quote['action'], slot: number | undefined): v is Quote {
  return record(v) && Object.keys(v).length === Number('imageModel' in v) + (action === 'make' ? 7 : 8) && v.action === action && v.pageId === pageId && v.versionId === versionId && v.slot === slot &&
    v.currency === 'USD' && typeof v.maxCostMicros === 'number' && Number.isSafeInteger(v.maxCostMicros) && v.maxCostMicros > 0 && typeof v.standInOnly === 'boolean' &&
    typeof v.quoteToken === 'string' && v.quoteToken.length <= 16_384 && /^[A-Za-z0-9_-]+$/.test(v.quoteToken);
}
function freeze(receipt: object) { return createHash('sha256').update(JSON.stringify(receipt)).digest('hex'); }

export async function pictureWorkCommand(command: keyof typeof pictureWorkSwitches, pageId: string | undefined, flags: Flags, maxSpendMicros: number | undefined) {
  const versionId = value(flags, 'version');
  if (!id(pageId) || !id(versionId)) throw Error('Provide the saved page and version IDs.');
  const path = `/api/v2/landers/pages/${encodeURIComponent(pageId)}/versions/${encodeURIComponent(versionId)}/picture-work`;
  const action = command === 'pictures-make' ? 'make' : 'redraw';
  const { imageModel } = parseCliModelOverrides(flags);
  let slot: number | undefined, note = '';
  if (action === 'redraw') {
    const n = value(flags, 'slot');
    if (!/^[1-9]\d*$/.test(n) || !Number.isSafeInteger(Number(n))) throw Error('Use the number listed for this picture.');
    slot = Number(n);
    if (flags.note !== undefined) note = value(flags, 'note').trim();
    if (note.length > 500) throw Error('Keep the redraw note to 500 characters.');
  }
  if (flags.out !== undefined) {
    if (flags.quote !== undefined || flags.freeze !== undefined || flags.yes !== undefined || maxSpendMicros !== undefined) throw Error('Quote with --out first. Confirm the saved quote separately.');
    const out = requireLocalPath(value(flags, 'out'));
    const res = await apiPostDashboard<Quote & { error?: string }>(path, { operation: 'quote', action, slot, imageModel, note: note || undefined });
    if (!res.ok) throw Error(res.data?.error || `Picture quote failed (HTTP ${res.status}).`);
    if (!matchingQuote(res.data, pageId, versionId, action, slot) || (imageModel && res.data.imageModel !== imageModel)) throw Error('The reply did not quote this picture selection. Nothing started.');
    const receipt = { quote: res.data, note }, hash = freeze(receipt);
    await writeFile(out, JSON.stringify(receipt) + '\n', { flag: 'wx', mode: 0o600 });
    const { quoteToken: _, ...summary } = res.data;
    return flags.json ? JSON.stringify({ ...summary, note, quoteFile: out, freeze: hash }) :
      `${action === 'make' ? 'Make pictures' : `Redraw picture ${slot}${note ? ` (${note})` : ''}`} on page ${pageId}, version ${versionId}.\nUpper spending limit: $${summary.maxCostMicros / 1_000_000} USD. Nothing started.\nQuote: ${out}\nFreeze: ${hash}`;
  }
  if (flags.yes !== true || maxSpendMicros === undefined) throw Error('Nothing sent. To confirm the saved quote supply --yes and --max-spend EXACT_USD.');
  const hash = value(flags, 'freeze');
  const held = await readPrivateReceipt(value(flags, 'quote'), 32n * 1024n, refusal);
  if (!record(held) || Object.keys(held).length !== 2 || held.note !== note || !matchingQuote(held.quote, pageId, versionId, action, slot) || (imageModel && held.quote.imageModel !== imageModel) || freeze(held) !== hash) throw Error(refusal);
  if (maxSpendMicros !== held.quote.maxCostMicros) throw Error('--max-spend must match the original quote exactly. Nothing sent.');
  const res = await apiPostDashboard<Record<string, unknown>>(path, { operation: 'confirm', quoteToken: held.quote.quoteToken,
    yes: true, maxCostMicros: held.quote.maxCostMicros }).catch(() => { throw Error(unreadable); });
  if (!res.ok) throw Error(typeof res.data?.error === 'string' ? res.data.error : unreadable);
  const job = res.data;
  if (!record(job) || !id(job.jobId) || job.attempt !== 1) throw Error(unreadable);
  const { jobId, attempt, status } = job;
  if (status === 'done') {
    if (Object.keys(job).length !== 5 || job.pageId !== pageId || !id(job.versionId) || job.versionId === versionId) throw Error(unreadable);
    const url = `${getDashboardUrl()}/landers/pages/${encodeURIComponent(pageId)}?version=${encodeURIComponent(job.versionId)}`;
    return flags.json ? JSON.stringify({ jobId, attempt, status, pageId, versionId: job.versionId, url }) : `${jobId}: saved version ${job.versionId}\n${url}`;
  }
  if (Object.keys(job).length !== 3 || !(status === 'queued' || status === 'running' || status === 'failed' || status === 'cancelled')) throw Error(unreadable);
  return flags.json ? JSON.stringify({ jobId, attempt, status }) : `${jobId}: ${status}. No saved version returned.\nCheck with: exodus landers status ${jobId}`;
}
