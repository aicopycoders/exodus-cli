import { requireLocalPath } from './read-bytes.js';
import { writeFile } from 'node:fs/promises';
import { readLocalJson, readLocalText } from './landers-local-file.js';
import { apiGetDashboard, apiPostDashboard, type ApiResponse } from './client.js';
import { getCommandResolvedBrand } from './command-brand.js';
import { resolveBrandWorkspaceId } from './landers-brand-pin.js';
import { answerFor } from './landers-input.js';
import { parseFromAd, parseLanderMood } from './landers-publish.js';
import { readPrivateReceipt } from './landers-private-receipt.js';

export const guidedStartSwitches = {
  'guided-options': ['json'], 'guided-quote': ['brand', 'request-key', 'setup', 'mood', 'from-ad', 'copy', 'fill-gaps', 'pictures', 'proof-pictures', 'out', 'json'],
  'guided-start': ['brand', 'quote', 'yes', 'max-spend', 'json'], 'guided-open': ['brand', 'request-key', 'revision', 'json'],
};
export const guidedStartHelp = `  exodus landers guided-options [--json]      Offered Slice by slice templates and their fields
  exodus landers guided-quote --brand ID --request-key UUID --setup FILE --out QUOTE
      [--sends-to vsl|pdp|checkout|quiz] [--mood raw-ugc|editorial|clinical|bold-dr] [--from-ad AD_ID]
      [--copy FILE] [--pictures '["file.png"]'] [--proof-pictures '{"picture-0":"file.png"}'] [--json]
  exodus landers guided-start --quote QUOTE --yes --max-spend USD [--json]
  exodus landers guided-open SESSION --brand ID --request-key UUID [--revision N] [--json]
Setup JSON: {"templateId":"…","name":"…","brandSelection":{},"fields":{"concept":"…","offer-url":"https://…"}}.
Use guided-options for each template's additional fields and proof photo names. A ranked guide needs five real picks.
Omit brandSelection for the Brand defaults. Supply productIds, knowledgeBaseIds, personaId, primer or imageStorageIds to choose materials, or {} to clear them.
Quote freezes the setup without starting work. Save it locally; after an uncertain start, reopen or resend that SAME quote.
Open returns only this start's saved revision, never a newer part. It does not write, approve or finish another part.`;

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
async function picture(path: unknown) {
  if (typeof path !== 'string' || !path.trim()) throw new Error('Provide a local picture path.');
  return answerFor({ kind: 'picture', label: 'Member picture', field: 'picture', upload: { ask: 'Choose your picture.' } }, path);
}

/** Registry prints the returned string. The receipt file, not a fresh quote or a new key, retries an uncertain dispatch. */
export async function guidedStartCommand(command: keyof typeof guidedStartSwitches, sessionId: string | undefined, flags: Flags): Promise<string> {
  if (command === 'guided-options') {
    const choices = result(await apiGetDashboard<{ templates: (Label & { fields: string[]; pictures: { field: string; label: string }[] })[] }>(root + '/options'));
    return flags.json ? JSON.stringify(choices) : choices.templates.map(t => `${t.id}\t${t.name}\n  ${t.fields.join(', ')}${t.pictures.map(p => `\n  ${p.field}: ${p.label}`).join('')}`).join('\n');
  }
  if (command === 'guided-open') {
    if (!sessionId || sessionId.startsWith('-')) throw new Error('Provide the saved guided session ID.');
    const raw = flags.revision === undefined ? undefined : value(flags, 'revision');
    if (raw !== undefined && (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw)))) throw new Error('Provide a positive whole checkpoint revision.');
    const workspaceId = await resolveBrandWorkspaceId(value(flags, 'brand'));
    const draft = result(await apiPostDashboard<Draft>(root + '/open', { sessionId, workspaceId,
      requestKey: value(flags, 'request-key'), revision: raw === undefined ? undefined : Number(raw) }));
    return flags.json ? JSON.stringify(draft) : [`${draft.name}: ${draft.status} (${draft.jobId})`, draft.error,
      draft.revision && `Revision ${draft.revision}`, ...draft.parts.map(p => `${p.id}\t${p.name}`), draft.candidate?.text].filter(Boolean).join('\n');
  }
  if (command === 'guided-start') {
    const quote = await readPrivateReceipt(value(flags, 'quote'), 24n * 1024n, 'Use the original private Guided quote receipt.');
    if (!validQuote(quote)) throw new Error('Choose the receipt from guided-quote.');
    if (flags.yes !== true || flags['max-spend'] === undefined) throw new Error('Nothing started. Supply --yes and --max-spend USD.');
    if (quote.maxCostMicros > ceiling(value(flags, 'max-spend'))) throw new Error('Quote exceeds --max-spend. Nothing started.');
    if (typeof flags.brand === 'string' && flags.brand.trim()) {
      await resolveBrandWorkspaceId(flags.brand.trim());
    }
    const { currency: _, ...confirmation } = quote;
    const job = result(await apiPostDashboard<Receipt>(root + '/start', confirmation));
    if (job.sessionId !== quote.sessionId || job.requestKey !== quote.requestKey || !job.jobId)
      throw new Error('The reply did not identify this Guided start. Reopen the original quote.');
    const reopenBrand = (typeof flags.brand === 'string' && flags.brand.trim() ? getCommandResolvedBrand()?.slug : undefined) ?? quote.workspaceId;
    return flags.json ? JSON.stringify(job) : `${job.jobId}: ${job.status}\nReopen with: exodus landers guided-open ${job.sessionId} --brand ${reopenBrand} --request-key ${job.requestKey}`;
  }
  const rawBrand = value(flags, 'brand'), requestKey = value(flags, 'request-key'), out = requireLocalPath(value(flags, 'out'));
  const setup = await readLocalJson(value(flags, 'setup'), 1024 * 1024);
  if (!record(setup) || Object.keys(setup).some(k => !['name', 'templateId', 'brandSelection', 'fields'].includes(k))) throw new Error('Check the guided setup file fields.');
  const workspaceId = await resolveBrandWorkspaceId(rawBrand);
  let ownCopy;
  if (flags.copy !== undefined) {
    ownCopy = { text: await readLocalText(value(flags, 'copy'), 1024 * 1024), fillGaps: flags['fill-gaps'] !== false };
  } else if (flags['fill-gaps'] !== undefined) throw new Error('--no-fill-gaps requires --copy.');
  const paths: unknown = flags.pictures === undefined ? [] : JSON.parse(value(flags, 'pictures'));
  if (!Array.isArray(paths) || paths.length > 12) throw new Error('--pictures takes an ordered JSON list of up to 12 image paths.');
  const proof: unknown = flags['proof-pictures'] === undefined ? {} : JSON.parse(value(flags, 'proof-pictures'));
  if (!record(proof)) throw new Error('--proof-pictures takes a JSON object of proof fields to image paths.');
  const proofPictures = Object.fromEntries(await Promise.all(Object.entries(proof).map(async ([field, path]) => [field, await picture(path)])));
  const mood = flags.mood === undefined ? undefined : parseLanderMood(value(flags, 'mood'));
  const sourceAdId = flags['from-ad'] === undefined ? undefined : parseFromAd(value(flags, 'from-ad'));
  const quote = result(await apiPostDashboard<Quote>(root + '/quote', { ...setup, workspaceId, requestKey, ownCopy,
    ...(mood ? { mood } : {}), ...(sourceAdId ? { sourceAdId } : {}),
    memberPictures: await Promise.all(paths.map(picture)), proofPictures }));
  if (!validQuote(quote) || quote.workspaceId !== workspaceId || quote.requestKey !== requestKey) throw new Error('The quote did not match this request. Nothing started.');
  await writeFile(out, JSON.stringify(quote) + '\n', { flag: 'wx', mode: 0o600 });
  const summary = { workspaceId, sessionId: quote.sessionId, requestKey, maxCostMicros: quote.maxCostMicros, currency: quote.currency, quoteFile: out };
  return flags.json ? JSON.stringify(summary) : `Upper spending limit: $${quote.maxCostMicros / 1_000_000} USD. Nothing started. Quote saved to ${out}.`;
}
