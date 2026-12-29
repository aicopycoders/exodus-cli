import { picksFromFlags } from '../../lib/landers-brand-choices.js';
import { writeFile } from 'node:fs/promises';
import { requireLocalPath } from '../../lib/read-bytes.js';
import { apiPostDashboard } from '../../lib/client.js';
import { resolveBrandWorkspaceId } from '../../lib/landers-brand-pin.js';
import { answerFor } from '../../lib/landers-input.js';
import { readLocalJson, readLocalText } from '../../lib/landers-local-file.js';
import { parseFromAd } from '../../lib/landers-publish.js';
import { option, required, type Flags } from './build-actions.js';
import { parseCliVisualMood, parseIntFlag } from './depth-and-mood.js';

export async function runGuidedQuoteWithParity(flags: Flags): Promise<string> {
  const rawBrand = required(flags, 'brand');
  const requestKey = required(flags, 'request-key');
  const out = requireLocalPath(required(flags, 'out'));
  const setupRaw = await readLocalJson(required(flags, 'setup'), 1024 * 1024);
  const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
  if (!isRec(setupRaw) || Object.keys(setupRaw).some(k => !['name', 'templateId', 'brandSelection', 'fields'].includes(k))) {
    throw new Error('Check the guided setup file fields.');
  }
  if (flags['sends-to'] !== undefined) {
    const kind = required(flags, 'sends-to');
    if (!['vsl', 'pdp', 'checkout', 'quiz'].includes(kind) || !isRec(setupRaw.fields)) throw Error('Use --sends-to vsl, pdp, checkout or quiz with setup fields.');
    setupRaw.fields['endpoint-kind'] = kind;
  }
  let ownCopy;
  if (flags.copy !== undefined) {
    ownCopy = { text: await readLocalText(required(flags, 'copy'), 1024 * 1024), fillGaps: true };
  } else if (flags['fill-gaps'] !== undefined) {
    throw new Error('--no-fill-gaps requires --copy.');
  }
  const readPic = async (p: unknown) => {
    if (typeof p !== 'string' || !p.trim()) throw new Error('Provide a local image path.');
    return answerFor({ kind: 'picture', label: 'Member image', field: 'picture', upload: { ask: 'Choose your image.' } }, p);
  };
  const paths: unknown = flags.pictures === undefined ? [] : JSON.parse(required(flags, 'pictures'));
  if (!Array.isArray(paths) || paths.length > 12) throw new Error('--pictures takes an ordered JSON list of up to 12 image paths.');
  const proof: unknown = flags['proof-pictures'] === undefined ? {} : JSON.parse(required(flags, 'proof-pictures'));
  if (!isRec(proof)) throw new Error('--proof-pictures takes a JSON object of proof fields to image paths.');
  const proofPictures = Object.fromEntries(await Promise.all(Object.entries(proof).map(async ([field, p]) => [field, await readPic(p)])));
  const mood = parseCliVisualMood(option(flags, 'mood'));
  const sourceAdId = flags['from-ad'] === undefined ? undefined : parseFromAd(required(flags, 'from-ad'));
  const quizQuestions = parseIntFlag(option(flags, 'questions'), 'questions', 3, 12);
  const quizOutcomes = parseIntFlag(option(flags, 'outcomes'), 'outcomes', 2, 5);
  const calculatorMetric = option(flags, 'calc-metric')?.trim();
  if (calculatorMetric !== undefined && calculatorMetric.length > 160) {
    throw new Error('--calc-metric must be at most 160 characters.');
  }
  const calendarLink = option(flags, 'calendar-link')?.trim();
  const countFromFlag = parseIntFlag(option(flags, 'count'), 'count', 1, 30);
  const itemsFromFlag = parseIntFlag(option(flags, 'items'), 'items', 1, 30);
  if (countFromFlag !== undefined && itemsFromFlag !== undefined && countFromFlag !== itemsFromFlag) {
    throw new Error('Conflicting --count and --items values.');
  }
  const count = countFromFlag ?? itemsFromFlag;
  const workspaceId = await resolveBrandWorkspaceId(rawBrand);
  const picks = await picksFromFlags(flags, setupRaw.brandSelection);
  type GuidedQuote = { workspaceId: string; requestKey: string; sessionId: string; quoteToken: string; maxCostMicros: number; currency: 'USD'; error?: string };
  const res = await apiPostDashboard<GuidedQuote>('/api/v2/landers/guided/quote', {
    ...setupRaw,
    ...picks,
    workspaceId,
    requestKey,
    ownCopy,
    ...(mood ? { mood } : {}),
    ...(sourceAdId ? { sourceAdId } : {}),
    ...(count !== undefined ? { count } : {}),
    ...(quizQuestions !== undefined ? { quizQuestions } : {}),
    ...(quizOutcomes !== undefined ? { quizOutcomes } : {}),
    ...(calculatorMetric ? { calculatorMetric } : {}),
    ...(calendarLink ? { calendarLink } : {}),
    memberPictures: await Promise.all(paths.map(readPic)),
    proofPictures,
  });
  if (!res.ok) throw new Error(res.data?.error || `Guided request failed (HTTP ${res.status}).`);
  const quote = res.data;
  if (!isRec(quote) || Object.keys(quote).length !== 6 ||
      !(['workspaceId', 'requestKey', 'sessionId', 'quoteToken'] as const).every(k => typeof quote[k] === 'string' && quote[k]) ||
      quote.currency !== 'USD' || typeof quote.maxCostMicros !== 'number' || !Number.isSafeInteger(quote.maxCostMicros) || quote.maxCostMicros <= 0 ||
      quote.workspaceId !== workspaceId || quote.requestKey !== requestKey) {
    throw new Error('The quote did not match this request. Nothing started.');
  }
  await writeFile(out, JSON.stringify(picks ? { quote, picks } : quote) + '\n', { flag: 'wx', mode: 0o600 });
  const summary = { workspaceId, sessionId: quote.sessionId, requestKey, maxCostMicros: quote.maxCostMicros, currency: quote.currency, quoteFile: out };
  return flags.json === true ? JSON.stringify(summary) : `Upper spending limit: $${quote.maxCostMicros / 1_000_000} USD. Nothing started. Quote saved to ${out}.`;
}
