import { requireLocalPath } from "./read-bytes.js";
import { CLI_IMAGE_MODEL_HELP, parseCliModelOverrides } from './landers-model-flags.js';
import { guidedFinish, guidedFinishHelp } from './landers-guided-finish.js';
import { writeFile } from 'node:fs/promises';
import { readLocalJson } from './landers-local-file.js';
import { readPrivateReceipt } from './landers-private-receipt.js';
import { apiPostDashboard } from './client.js';
import { resolveBrandWorkspaceId } from './landers-brand-pin.js';

export const guidedProgressSwitches = {
  'guided-follow': ['brand', 'request-key', 'out', 'json'], 'guided-accept': ['view', 'yes', 'json'],
  'guided-step-quote': ['image-model', 'view', 'step', 'slice', 'instruction', 'request-key', 'out', 'json'],
  'guided-step-confirm': ['quote', 'yes', 'max-spend', 'json'],
  'guided-finish': ['brand', 'scope', 'yes', 'max-spend', 'at', 'request-key', 'status', 'stop', 'json'],
};
export const guidedProgressHelp = `  exodus landers guided-follow PROJECT --brand ID [--request-key UUID] [--out VIEW] [--json]
  exodus landers guided-accept --view VIEW --yes [--json]
  exodus landers guided-step-quote --view VIEW --step write|rewrite|finish --request-key NEW_UUID --out QUOTE [--image-model ${CLI_IMAGE_MODEL_HELP}] [--json]
      For rewrite, also supply --slice ID --instruction TEXT (up to 2,000 characters).
  exodus landers guided-step-confirm --quote QUOTE --yes --max-spend USD [--json]
${guidedFinishHelp}
Follow opens your current saved draft; pass a request key to read that exact receipt instead. Approve saves just this candidate, without starting work.
After approval, follow the same request again for the accepted revision. Only finish funds the template’s optional images.
If confirmation is interrupted, guided-follow reads the original request without sending it. To resume that exact attempt,
repeat guided-step-confirm with its saved quote and spending limit. Never choose a new request key to retry it.`;

export type GuidedProgressPin = { revision: number; manifestHash: string; candidateHash: string | null; fileHash: string; partId: string | null };
type Source = { workspaceId: string; sessionId: string; requestKey: string };
type Label = { id: string; name: string };
export type GuidedStepReceipt = Source & { status: string; attempt: number; actualCostMicros: number; maxCostMicros?: number; jobId: string; error?: string; notice?: string;
  page: { pageId: string; versionId: string } | null;
  draft: { pin: GuidedProgressPin; parts: (Label & { state: 'accepted' | 'skipped' | 'current' | 'waiting' })[];
    candidate: { text: string; slices: Label[] } | null; legacyPictureSlots: number; imageModel?: 'auto' | import('./landers-model-flags.js').CliImageModel; standInOnly: boolean } | null };
type Intent = { step: 'write' | 'finish' } | { step: 'rewrite'; slice: string; instruction: string };
type Quote = Source & { imageModel?: string; sourceKey: string; pin: GuidedProgressPin; intent: Intent; quoteToken: string; maxCostMicros: number;
  currency: 'USD'; standInOnly: boolean; fundsPictureWriters: boolean };
type Flags = Record<string, string | boolean>;
const value = (flags: Flags, key: string) => {
  const v = flags[key];
  if (typeof v !== 'string' || !v.trim()) throw Error(`Provide --${key}.`);
  return ['view', 'quote', 'out'].includes(key) ? requireLocalPath(v) : v;
};
// Authored words, labels and errors are not terminal commands. Keep reader line breaks.
const text = (s: string) => s.replace(/[^\S\n ]|[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, ' ');
async function post<T>(path: string, body: unknown): Promise<T> {
  const { ok, status, data } = await apiPostDashboard<T & { error?: string }>('/api/v2/landers/guided/' + path, body);
  if (!ok) throw Error(text(data?.error || `Guided request failed (HTTP ${status}).`));
  return data;
}
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
function isSource(v: unknown): v is Record<string, unknown> & Source {
  return record(v) && ['workspaceId', 'sessionId', 'requestKey'].every(k => typeof v[k] === 'string' && !!v[k]);
}
function isPin(v: unknown): v is GuidedProgressPin {
  const hash = (h: unknown) => typeof h === 'string' && /^[a-f0-9]{64}$/.test(h);
  return record(v) && typeof v.revision === 'number' && Number.isSafeInteger(v.revision) && v.revision > 0 && hash(v.manifestHash) &&
    hash(v.fileHash) && (v.candidateHash === null || hash(v.candidateHash)) && (v.partId === null || typeof v.partId === 'string');
}
function isQuote(v: unknown): v is Quote {
  return record(v) && isSource(v) && typeof v.sourceKey === 'string' && isPin(v.pin) && record(v.intent) &&
    (v.intent.step === 'finish' || v.intent.step === 'write' || v.intent.step === 'rewrite' && typeof v.intent.slice === 'string' && typeof v.intent.instruction === 'string') &&
    typeof v.standInOnly === 'boolean' && typeof v.fundsPictureWriters === 'boolean' &&
    typeof v.quoteToken === 'string' && v.currency === 'USD' && typeof v.maxCostMicros === 'number' && Number.isSafeInteger(v.maxCostMicros) && v.maxCostMicros > 0;
}
async function save(path: string, receipt: unknown) { await writeFile(path, JSON.stringify(receipt) + '\n', { flag: 'wx', mode: 0o600 }); }

export async function guidedProgressCommand(command: keyof typeof guidedProgressSwitches, sessionId: string | undefined, flags: Flags): Promise<string> {
  if (command === 'guided-finish') return guidedFinish(sessionId, flags);
  if (command === 'guided-follow') {
    if (!sessionId || sessionId.startsWith('-')) throw Error('Provide the saved guided project ID.');
    const rawBrand = value(flags, 'brand'), requestKey = flags['request-key'] === undefined ? undefined : value(flags, 'request-key');
    const out = flags.out === undefined ? undefined : value(flags, 'out');
    const workspaceId = await resolveBrandWorkspaceId(rawBrand);
    const opened = await post<GuidedStepReceipt>('follow', { sessionId, workspaceId, ...(requestKey && { requestKey }) });
    if (!isSource(opened) || opened.sessionId !== sessionId || opened.workspaceId !== workspaceId || requestKey !== undefined && opened.requestKey !== requestKey) throw Error('The receipt is for another request.');
    if (out) await save(out, opened);
    if (flags.json) return JSON.stringify(opened);
    const { draft, page } = opened;
    return [`${opened.jobId}: ${opened.status} (attempt ${opened.attempt})`, ...(opened.error ? [opened.error] : []), ...(opened.notice ? [opened.notice] : []),
      ...(draft ? [`Revision ${draft.pin.revision}`, ...draft.parts.map(p => `${p.state}: ${p.name} (${p.id})`),
        ...(draft.candidate ? [draft.candidate.text, ...draft.candidate.slices.map(s => `Rewrite slice: ${s.name} (${s.id})`)] : [])] : []),
      ...(page ? [`Finished page: ${page.pageId} — version ${page.versionId}`] : !draft && opened.status === 'done' ? ['This request’s checkpoint is no longer current.'] : [])].map(text).join('\n');
  }
  if (sessionId !== undefined) throw Error('Use the saved view or quote, not a project ID.');
  if (command === 'guided-step-confirm') {
    const quote = await readPrivateReceipt(value(flags, 'quote'), 64n * 1024n, 'Use the original private Guided step quote saved by this CLI.');
    if (!isQuote(quote)) throw Error('Choose the quote saved by guided-step-quote.');
    if (flags.yes !== true) throw Error('Nothing started. Provide --yes and --max-spend USD.');
    const amount = value(flags, 'max-spend');
    if (!/^\d+(\.\d{1,6})?$/.test(amount)) throw Error('Use a nonnegative USD limit with up to six decimal places.');
    const [whole, fraction = ''] = amount.split('.'), limit = Number(whole + fraction.padEnd(6, '0'));
    if (!Number.isSafeInteger(limit) || quote.maxCostMicros > limit) throw Error('Quote exceeds --max-spend. Nothing started.');
    const { currency: _, ...confirmation } = quote;
    const job = await post<Source & { jobId: string; status: string; attempt: number }>('step-confirm', confirmation);
    if (job.sessionId !== quote.sessionId || job.workspaceId !== quote.workspaceId || job.requestKey !== quote.requestKey) throw Error('The receipt is for another request.');
    return flags.json ? JSON.stringify(job) : text(`${job.jobId}: ${job.status}\nReopen: exodus landers guided-follow ${job.sessionId} --brand ${job.workspaceId} --request-key ${job.requestKey}`);
  }
  const view = await readLocalJson(value(flags, 'view'), 1024 * 1024);
  if (!record(view) || !isSource(view) || !record(view.draft) || !isPin(view.draft.pin)) throw Error('Choose a current checkpoint receipt saved by guided-follow.');
  const { workspaceId, sessionId: savedSession, requestKey: sourceKey, draft: { pin } } = view;
  if (command === 'guided-accept') {
    if (!pin.candidateHash || !pin.partId || flags.yes !== true) throw Error('Choose a saved candidate and use --yes to approve only that slice.');
    const result = await post<{ revision: number; partId: string }>('accept', { workspaceId, sessionId: savedSession, requestKey: sourceKey, pin });
    if (result.partId !== pin.partId || result.revision !== pin.revision + 1) throw Error('Unexpected approval receipt. Follow the original request.');
    return flags.json ? JSON.stringify(result) : text(`Approved ${result.partId} at revision ${result.revision}. No work started.\nReopen: exodus landers guided-follow ${savedSession} --brand ${workspaceId} --request-key ${sourceKey}`);
  }
  const step = value(flags, 'step'), requestKey = value(flags, 'request-key'), out = value(flags, 'out');
  if (step !== 'write' && step !== 'rewrite' && step !== 'finish' || step !== 'rewrite' && (flags.slice !== undefined || flags.instruction !== undefined)) throw Error('Choose write, rewrite with --slice and --instruction, or finish.');
  const intent: Intent = step === 'rewrite' ? { step, slice: value(flags, 'slice'), instruction: value(flags, 'instruction').trim() } : { step };
  const { imageModel } = parseCliModelOverrides(flags);
  const quote = await post<Quote>('step-quote', { workspaceId, sessionId: savedSession, sourceKey, requestKey, pin, intent, imageModel });
  if (!isQuote(quote) || quote.workspaceId !== workspaceId || quote.sessionId !== savedSession || quote.requestKey !== requestKey || quote.sourceKey !== sourceKey ||
      imageModel && quote.imageModel !== imageModel ||
      quote.pin.fileHash !== pin.fileHash || quote.pin.revision !== pin.revision || quote.pin.candidateHash !== pin.candidateHash || quote.pin.manifestHash !== pin.manifestHash ||
      quote.pin.partId !== pin.partId || quote.intent.step !== intent.step || quote.intent.step === 'rewrite' && (intent.step !== 'rewrite' || quote.intent.slice !== intent.slice || quote.intent.instruction !== intent.instruction)) throw Error('The quote is for another step. Nothing started.');
  await save(out, quote);
  const summary = { workspaceId, sessionId: savedSession, requestKey, intent, revision: pin.revision, partId: pin.partId, maxCostMicros: quote.maxCostMicros,
    currency: quote.currency, standInOnly: quote.standInOnly, fundsPictureWriters: quote.fundsPictureWriters, quoteFile: out };
  const funding = step !== 'finish' ? 'Writing only.' : quote.fundsPictureWriters ? 'Includes the template’s optional picture-writing allowance.' : 'Uses the template’s ordinary finish allowance.';
  return flags.json ? JSON.stringify(summary) : text(`Revision ${pin.revision}: ${step}${pin.partId ? ' ' + pin.partId : ''}. ${funding} Up to $${quote.maxCostMicros / 1_000_000} USD.${quote.standInOnly ? ' Offline stand-in only.' : ''} Nothing started. Quote saved to ${out}.\nAfter confirmation: exodus landers guided-follow ${savedSession} --brand ${workspaceId} --request-key ${requestKey}`);
}
