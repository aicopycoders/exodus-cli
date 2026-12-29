import { isDeepStrictEqual } from 'node:util';
import { brandFlags, brandHelp, hasBrandFlags, brandPicks } from './landers-brand-choices.js';
import { apiGetDashboard, apiPostDashboard, type ApiResponse } from './client.js';
import { getCommandResolvedBrand } from './command-brand.js';
import { resolveBrandWorkspaceId } from './landers-brand-pin.js';
import { readPrivateReceipt } from './landers-private-receipt.js';

export const guidedStartSwitches = {
  'guided-options': ['json'], 'guided-quote': [...brandFlags, 'brand', 'request-key', 'setup', 'mood', 'from-ad', 'copy', 'fill-gaps', 'pictures', 'proof-pictures', 'out', 'json'],
  'guided-start': [...brandFlags, 'brand', 'quote', 'yes', 'max-spend', 'json'], 'guided-open': ['brand', 'request-key', 'revision', 'json'],
};
export const guidedStartHelp = `  exodus landers guided-options [--json]      Offered Slice by Slice templates and their fields
  exodus landers guided-quote --brand ID --request-key UUID --setup FILE --out QUOTE
${brandHelp}
      [--sends-to vsl|pdp|checkout|quiz] [--mood raw-ugc|editorial|clinical|bold-dr] [--from-ad AD_ID]
      [--copy FILE] [--pictures '["file.png"]'] [--proof-pictures '{"picture-0":"file.png"}'] [--json]
  exodus landers guided-start --quote QUOTE --yes --max-spend USD [--json]
      Repeat the same brand flags to check your picks, or omit them to use the saved quote.
  exodus landers guided-open PROJECT --brand ID --request-key UUID [--revision N] [--json]
Setup JSON: {"templateId":"…","name":"…","brandSelection":{},"fields":{"concept":"…","offer-url":"https://…"}}.
Use guided-options for each template's additional fields and proof image names. A ranked guide needs five real picks.
Omit brandSelection to keep Brand defaults for every flag you leave out. Supply productIds, knowledgeBaseIds, personaId, mechanismId, primer or imageStorageIds to choose materials, or {} to clear them.
Quote freezes the setup without starting work. Save it locally; after an uncertain start, reopen or resend that SAME quote.
Open returns only this start's saved revision, never a newer slice. It does not write, approve or finish another slice.`;

type Flags = Record<string, string | boolean>;
type Quote = { workspaceId: string; requestKey: string; sessionId: string; quoteToken: string; maxCostMicros: number; currency: 'USD' };
type Receipt = { jobId: string; status: string; sessionId: string; requestKey: string };
type Label = { id: string; name: string };
type Draft = { sessionId: string; jobId: string; name: string; revision: number | null; status: string; error?: string;
  parts: Label[]; candidate: { text: string; slices: Label[] } | null };
const root = '/api/v2/landers/guided';
function value(flags: Flags, key: string) {
  const v = flags[key];
  if (typeof v !== 'string' || !v.trim()) throw new Error(`Provide --${key}.`);
  return v;
}
function result<T>(res: ApiResponse<T & { error?: string }>) {
  if (!res.ok) throw new Error(res.data?.error || `Guided request failed (HTTP ${res.status}).`);
  return res.data;
}
function ceiling(raw: string) {
  if (!/^\d+(\.\d{1,6})?$/.test(raw)) throw new Error('--max-spend needs a nonnegative USD amount with at most six decimal places.');
  const [whole, fraction = ''] = raw.split('.');
  const n = Number(whole + fraction.padEnd(6, '0'));
  if (!Number.isSafeInteger(n)) throw new Error('Unsupported spending limit.');
  return n;
}
function record(input: unknown): input is Record<string, unknown> { return !!input && typeof input === 'object' && !Array.isArray(input); }
function validQuote(input: unknown): input is Quote {
  return record(input) && Object.keys(input).length === 6 &&
    ['workspaceId', 'requestKey', 'sessionId', 'quoteToken'].every(k => typeof input[k] === 'string' && input[k]) &&
    input.currency === 'USD' && typeof input.maxCostMicros === 'number' && Number.isSafeInteger(input.maxCostMicros) && input.maxCostMicros > 0;
}

/** Registry prints the returned string. The receipt file, not a fresh quote or a new key, retries an uncertain dispatch. */
export async function guidedStartCommand(command: Exclude<keyof typeof guidedStartSwitches, 'guided-quote'>, sessionId: string | undefined, flags: Flags): Promise<string> {
  if (command === 'guided-options') {
    const choices = result(await apiGetDashboard<{ templates: (Label & { fields: string[]; pictures: { field: string; label: string }[] })[] }>(root + '/options'));
    return flags.json ? JSON.stringify(choices) : choices.templates.map(t => `${t.id}\t${t.name}\n  ${t.fields.join(', ')}${t.pictures.map(p => `\n  ${p.field}: ${p.label}`).join('')}`).join('\n');
  }
  if (command === 'guided-open') {
    if (!sessionId || sessionId.startsWith('-')) throw new Error('Provide the saved guided project ID.');
    const raw = flags.revision === undefined ? undefined : value(flags, 'revision');
    if (raw !== undefined && (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw)))) throw new Error('Provide a positive whole checkpoint revision.');
    const workspaceId = await resolveBrandWorkspaceId(value(flags, 'brand'));
    const draft = result(await apiPostDashboard<Draft>(root + '/open', { sessionId, workspaceId,
      requestKey: value(flags, 'request-key'), revision: raw === undefined ? undefined : Number(raw) }));
    return flags.json ? JSON.stringify(draft) : [`${draft.name}: ${draft.status} (${draft.jobId})`, draft.error,
      draft.revision && `Revision ${draft.revision}`, ...draft.parts.map(p => `${p.id}\t${p.name}`), draft.candidate?.text].filter(Boolean).join('\n');
  }
  const saved = await readPrivateReceipt(value(flags, 'quote'), 24n * 1024n, 'Use the original private Guided quote receipt.');
  const wrapped = record(saved) && 'quote' in saved && 'picks' in saved;
  const quote = wrapped ? saved.quote : saved;
  if (!validQuote(quote)) throw new Error('Choose the receipt from guided-quote.');
  if (flags.yes !== true || flags['max-spend'] === undefined) throw new Error('Nothing started. Supply --yes and --max-spend USD.');
  if (quote.maxCostMicros > ceiling(value(flags, 'max-spend'))) throw new Error('Quote exceeds --max-spend. Nothing started.');
  if (typeof flags.brand === 'string' && flags.brand.trim()) {
    const resolvedWorkspaceId = await resolveBrandWorkspaceId(flags.brand.trim());
    if (resolvedWorkspaceId !== quote.workspaceId) {
      throw new Error('This Guided quote belongs to another brand. Switch back or request a new quote for this brand.');
    }
  }
  if (hasBrandFlags(flags) && (!wrapped || !isDeepStrictEqual(saved.picks, await brandPicks(flags)))) {
    throw Error('Choose brand options on guided-quote and repeat the same choices on guided-start. Nothing started.');
  }
  const { currency: _, ...confirmation } = quote;
  const job = result(await apiPostDashboard<Receipt>(root + '/start', confirmation));
  if (job.sessionId !== quote.sessionId || job.requestKey !== quote.requestKey || !job.jobId)
    throw new Error('The reply did not identify this Guided start. Reopen the original quote.');
  const reopenBrand = (typeof flags.brand === 'string' && flags.brand.trim() ? getCommandResolvedBrand()?.slug : undefined) ?? quote.workspaceId;
  return flags.json ? JSON.stringify(job) : `${job.jobId}: ${job.status}\nReopen with: exodus landers guided-open ${job.sessionId} --brand ${reopenBrand} --request-key ${job.requestKey}`;
}
