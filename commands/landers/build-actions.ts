import { requireLocalPath } from '../../lib/read-bytes.js';
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { readLocalJson, readLocalText } from "../../lib/landers-local-file.js";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import { captureFields } from "../../lib/landers-capture-fields.js";
import * as api from "../../lib/landers-api.js";
import { apiGetDashboard, apiPostDashboard } from "../../lib/client.js";
import { answerFor, pick, promptAnswer, readPictureFile, text } from "../../lib/landers-input.js";
import { promptText, promptYesNo } from "../../lib/prompts.js";
import { downloadPage, savedVersion } from "../../lib/landers-download.js";
import { checkoutBuild, checkoutBuildOptions } from "../../lib/landers-checkout-build.js";
import { requestReviewedBuild, reviewedBuildQuote } from "../../lib/landers-image-plan.js";
import { micros, usd } from "../../lib/landers-money.js";
import { parseFromAd } from "../../lib/landers-publish.js";
import {
  CLI_QUIZ_DEFAULT_QUESTIONS,
  CLI_VARIATION_CHANGE_PRESETS,
  parseCliVisualMood,
  parseIntFlag,
  type CliVariationChangePreset,
} from "./depth-and-mood.js";

export type Flags = Record<string, string | boolean>;
export function option(flags: Flags, key: string): string | undefined {
  const v = flags[key];
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || !v.trim()) throw new Error(`--${key} needs a value.`);
  return v;
}
export function required(flags: Flags, key: string): string {
  const v = option(flags, key);
  if (!v) throw new Error(`Missing --${key}.`);
  return v;
}
export function byId<T extends api.Item>(items: T[], id: string, label: string): T {
  const item = items.find(i => i.id === id);
  if (!item) throw new Error(`${label} ${id} isn't in this workspace's offered choices.`);
  return item;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The member's --request-key, or a new one. Reusing it after a lost reply reopens the same order instead of paying again. */
export function orderKey(flags: Flags): string {
  const key = option(flags, 'request-key');
  if (key !== undefined && !UUID.test(key)) throw new Error('--request-key takes the UUID printed by an earlier run.');
  return key ?? randomUUID();
}

export async function approve(order: { workspaceId: string; requestKey: string }, flags: Flags, guided: boolean) {
  const cap = option(flags, 'max-spend');
  const limit = cap === undefined ? undefined : micros(cap);
  const options = 'kind' in order && order.kind === 'funnel-build' ? { activeBrandOverride: '' as const } : undefined;
  const q = await api.quote(order, options);
  console.error(`Upper spending limit: ${usd(q.maxCostMicros)} USD. This is a ceiling, not an expected charge.`);
  if (limit !== undefined && q.maxCostMicros > limit) throw new Error('Quote exceeds --max-spend. Nothing started.');
  if (guided) {
    if (!await promptYesNo('Start this job at the quoted limit?')) {
      console.log('Nothing started.');
      return;
    }
  } else if (flags.yes !== true || limit === undefined) throw new Error('Nothing started. Scripts must supply --yes and --max-spend USD.');
  const resume = `To resume without paying twice, repeat the same command with --request-key ${order.requestKey}.`;
  console.error(`Request key: ${order.requestKey}. ${resume}`);
  let started: api.Job;
  try { started = await api.start(order.workspaceId, order.requestKey, q, options); }
  catch (err) {
    throw new Error(`${err instanceof Error ? err.message : String(err)}. ${resume}`);
  }
  return api.follow(started.jobId, options);
}
export function report(job: api.Job, flags: Flags) {
  const links = api.links(job);
  if (flags.json === true) console.log(JSON.stringify({ ...job, links }));
  else console.log([`${job.jobId}: ${job.status}`, job.progress, job.error, ...links].filter(Boolean).join('\n'));
}
const nameOf = (item: api.Item) => item.name;
export async function build(flags: Flags, guided: boolean) {
  const [ctx, choices] = await Promise.all([api.context(), api.catalog()]);
  const brand = guided ? await pick('Brand', ctx.brands, nameOf) : byId(ctx.brands, required(flags, 'brand'), 'Brand');
  const product = option(flags, 'product');
  const productId = guided
    ? (await pick('Product', [{ name: 'No product', id: null }, ...brand.products], p => p.name)).id
    : product ? byId(brand.products, product, 'Product').id : null;
  if (guided && await pick('What would you like to build?', ['Page', 'Funnel draft commands'], s => s) !== 'Page') {
    console.log('Use exodus landers funnel-list to see available presets and exodus landers funnel-start to save a draft. Nothing started.');
    return { workspaceId: brand.id, job: undefined };
  }
  let template: api.Template;
  if (guided) {
    const form = await pick('Page form', choices.forms.filter(f => f.templates.length), f => `${f.name} (${f.term})`);
    template = await pick('Template', form.templates, nameOf);
  } else template = byId(choices.forms.flatMap(f => f.templates), required(flags, 'template'), 'Template');
  const defaultName = template.name;
  const name = guided ? await promptText(`Name (Enter for ${defaultName}):`) || defaultName : option(flags, 'name') ?? defaultName;
  const brief = guided ? await text('What is this page about?') : required(flags, 'brief');
  const offerUrl = guided ? await text(template.hasDecline ? 'Yes link:' : 'Offer link:') : required(flags, 'offer-url');
  const declineUrl = guided && template.hasDecline ? await promptText('No thanks link (leave empty to finish later):') : option(flags, 'decline-url');
  if (declineUrl && !template.hasDecline) throw new Error('This template does not take a No thanks link.');
  const optionJson = option(flags, 'options');
  let purchaseOptions: unknown;
  if (optionJson) {
    try { purchaseOptions = JSON.parse(optionJson); }
    catch { throw Error('--options needs a JSON array of option IDs, labels and checkout URLs.'); }
    if (!Array.isArray(purchaseOptions) || !purchaseOptions.length) throw Error('--options needs a nonempty array of purchase options.');
  }
  const base = { workspaceId: brand.id, productId, name, brief, offerUrl, ...(declineUrl && { declineUrl }) };
  if (checkoutBuildOptions.some(key => flags[key] !== undefined)) {
    if (optionJson) throw Error('Use ordinary Build for --options, or the reviewed checkout’s own kit flags.');
    if (captureFields(flags)) throw Error('Checkout Build does not take signup fields.');
    return { job: await checkoutBuild({ ...base, templateId: template.id }, flags), workspaceId: brand.id };
  }
  const ctaText = option(flags, 'cta-text');
  const mood = parseCliVisualMood(option(flags, 'mood'));
  const sourceAdId = parseFromAd(option(flags, 'from-ad'));
  const quizQuestions = parseIntFlag(option(flags, 'questions'), 'questions', 3, 12);
  const quizOutcomes = parseIntFlag(option(flags, 'outcomes'), 'outcomes', 2, 5);
  if (quizOutcomes !== undefined && template.id.startsWith('quiz-result/') && quizOutcomes < 3) {
    throw new Error('--outcomes must be a whole number from 3 to 5 for result templates.');
  }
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
  const videoUrl = option(flags, 'video-url');
  const videoRevealRaw = option(flags, 'video-reveal');
  let videoReveal: number | undefined;
  if (videoRevealRaw !== undefined) {
    if (!/^\d+$/.test(videoRevealRaw) || Number(videoRevealRaw) > 3600) {
      throw new Error('--video-reveal must be a whole number of seconds from 0 to 3600.');
    }
    videoReveal = Number(videoRevealRaw);
  }
  const memberPicturePaths: string[] = [];
  for (let i = 4; i < process.argv.length; i++) {
    const arg = process.argv[i]!;
    if (arg === '--member-picture' && process.argv[i + 1] && !process.argv[i + 1]!.startsWith('--')) {
      memberPicturePaths.push(...process.argv[i + 1]!.split(',').map(s => s.trim()).filter(Boolean));
      i++;
    } else if (arg.startsWith('--member-picture=')) {
      memberPicturePaths.push(...arg.slice('--member-picture='.length).split(',').map(s => s.trim()).filter(Boolean));
    }
  }
  if (!memberPicturePaths.length && flags['member-picture'] !== undefined) {
    memberPicturePaths.push(...option(flags, 'member-picture')!.split(',').map(s => s.trim()).filter(Boolean));
  }
  const memberPictures = memberPicturePaths.length
    ? await Promise.all(memberPicturePaths.map(p => readPictureFile(p)))
    : undefined;
  const rawAnswer = guided ? await promptAnswer(template.ask) : option(flags, 'answer');
  let askForAnswer = template.ask;
  if (!guided && rawAnswer !== undefined && askForAnswer && (askForAnswer.kind === 'quiz-count' || askForAnswer.kind === 'quiz-outcomes') && !/^\d+$/.test(rawAnswer.trim())) {
    const nonQuizAsk = template.asks?.find(a => a.kind !== 'quiz-count' && a.kind !== 'quiz-outcomes' && a.kind !== 'picture');
    if (nonQuizAsk) askForAnswer = nonQuizAsk;
  }
  const answer = await answerFor(askForAnswer, rawAnswer);
  let copy = option(flags, 'copy');
  if (guided && await pick('Who supplies the words?', ['Write it for me', 'I have my copy'], s => s) === 'I have my copy') copy = await text('Copy file path:');
  let ownCopy: { text: string; fillGaps: boolean } | undefined;
  if (copy) {
    const contents = await readLocalText(copy, 1024 * 1024);
    if (!contents.trim()) throw new Error('The copy file is empty.');
    ownCopy = { text: contents, fillGaps: guided ? await promptYesNo('Write missing sections?', true) : flags['fill-gaps'] !== false };
  }
  const order = {
    ...base,
    kind: 'page',
    templateId: template.id,
    answer,
    ownCopy,
    ...(count !== undefined && { count }),
    ...(quizQuestions !== undefined && { quizQuestions }),
    ...(quizOutcomes !== undefined && { quizOutcomes }),
    ...(calculatorMetric && { calculatorMetric }),
    ...(calendarLink && { calendarLink }),
    ...(ctaText && { ctaText }),
    ...(mood && { mood }),
    ...(sourceAdId && { sourceAdId }),
    ...(videoUrl && { videoUrl }),
    ...(videoReveal !== undefined && { videoReveal }),
    ...(memberPictures?.length && { memberPictures }),
    capture: captureFields(flags),
    ...(optionJson && { options: purchaseOptions }),
  };
  if (flags['review-image-plan'] === true) {
    if (flags.yes!==true && template.id!=='advertorial/warning-signs') {
      const quote=await reviewedBuildQuote(order, required(flags,'request-key'));
      console.log(flags.json ? JSON.stringify(quote) : `Nothing started. Build ceiling: ${usd(quote.requiredMicros)}. Confirm the same setup and key with ${quote.standInOnly ? "" : `--max-spend ${quote.requiredMicros/1e6} `}--yes. Pictures require separate confirmation.`);
      return {workspaceId:brand.id,job:undefined};
    }
    const receipt = await requestReviewedBuild(order, flags);
    const job = await api.follow(receipt.jobId);
    if (job.jobId !== receipt.jobId || !job.pageId || !job.versionId) throw new Error('Missing reviewed page or version. Retry the original Build with the same request key.');
    return { job: { ...job, requestKey: receipt.requestKey, requiredMicros: receipt.requiredMicros }, workspaceId: brand.id };
  }
  return { job: await approve({ ...order, requestKey: orderKey(flags) }, flags, guided), workspaceId: brand.id };
}
export async function vary(
  workspaceId: string,
  pageId: string,
  versionId: string,
  direction: string,
  flags: Flags,
  guided: boolean,
  sections?: string[],
  changePreset?: CliVariationChangePreset,
) {
  if (!direction.trim() || direction.length > 2000) throw new Error('Direction must be 1–2,000 characters.');
  const order = {
    kind: 'variation',
    workspaceId,
    pageId,
    versionId,
    ...(changePreset && { changePreset }),
    direction,
    ...(sections && { sections }),
    count: 1,
    requestKey: orderKey(flags),
  };
  return approve(order, flags, guided);
}

type CatalogTemplateWithInputs = api.Template & {
  templateInputs?: {
    quizQuestions?: { min: number; max: number; default: number };
    quizOutcomes?: { min: number; max: number; default: number };
    calculatorMetric?: { maxLength: number };
    count?: { min: number; max: number; default: number };
    calendarLink?: boolean;
  };
};

function describeTemplateInputs(t: CatalogTemplateWithInputs): string[] {
  const parts: string[] = [];
  const ti = t.templateInputs;
  const quizDef = ti?.quizQuestions ?? (Object.hasOwn(CLI_QUIZ_DEFAULT_QUESTIONS, t.id)
    ? { min: 3, max: 12, default: CLI_QUIZ_DEFAULT_QUESTIONS[t.id]! }
    : undefined);
  if (quizDef) {
    const out = ti?.quizOutcomes ?? { min: 2, max: 5, default: 3 };
    parts.push(`--questions <${quizDef.min}-${quizDef.max}> (default ${quizDef.default})`, `--outcomes <${out.min}-${out.max}>`);
  } else if (ti?.quizOutcomes || t.id.startsWith('quiz-result/')) {
    const out = ti?.quizOutcomes ?? { min: 3, max: 5, default: 3 };
    parts.push(`--outcomes <${out.min}-${out.max}> (default ${out.default})`);
  }
  if (ti?.calculatorMetric || t.id === 'quiz/calculator-playback') {
    parts.push('--calc-metric <text>');
  }
  if (ti?.calendarLink || t.id === 'quiz/qualification-call' || t.id === 'opt-in/book-a-call' || t.asks?.some(a => a.field === 'calendar_link')) {
    parts.push('--calendar-link <https://...>');
  }
  const countRange = ti?.count ?? (t.ask?.kind === 'count' ? t.ask.range : undefined);
  if (countRange) {
    parts.push(`--count/--items <${countRange.min}-${countRange.max}> (default ${countRange.default})`);
  } else if (t.ask?.kind === 'choice') {
    parts.push(`--answer <${t.ask.choices.map(c => c.value).join('|')}>`);
  } else if (t.ask?.kind === 'video') {
    parts.push('--video-url <https://...> [--video-reveal <sec>]');
  } else if (t.ask?.kind === 'five-picks') {
    parts.push(`--answer <${t.ask.lines} newline-separated picks>`);
  } else if (t.ask?.kind === 'picture') {
    parts.push('--answer <image-path>');
  } else if (t.ask?.kind === 'real-input' && t.ask.field !== 'calendar_link') {
    parts.push(`--answer <${t.ask.label}>`);
  }
  if (t.options?.slots.length) {
    parts.push(`--options <${t.options.min}-${t.options.max} items>`);
  }
  if (t.capture) {
    parts.push('--capture-action <https://...> --capture-email <field>');
  }
  if (t.hasDecline) {
    parts.push('--decline-url <https://...>');
  }
  return parts;
}

export async function runTemplatesCommand(flags: Flags): Promise<string> {
  const catalog = await api.catalog();
  const formFilter = option(flags, 'form')?.trim().toLowerCase();
  const templateFilter = option(flags, 'template')?.trim();
  const forms = catalog.forms
    .filter(f => !formFilter || f.id.toLowerCase() === formFilter || f.term.toLowerCase() === formFilter)
    .map(f => ({
      ...f,
      templates: (f.templates as CatalogTemplateWithInputs[]).filter(t => !templateFilter || t.id === templateFilter),
    }))
    .filter(f => f.templates.length > 0);
  if (flags.json === true) return JSON.stringify({ forms });
  if (!forms.length) return 'No matching templates.';
  const lines: string[] = [];
  for (const f of forms) {
    lines.push(`${f.name} (${f.term}) [${f.id}]`);
    for (const t of f.templates) {
      const inputs = describeTemplateInputs(t);
      lines.push(`  ${t.id}\t${t.name}${inputs.length ? `\n    Inputs: ${inputs.join(', ')}` : ''}`);
    }
  }
  return lines.join('\n');
}


export async function runGuidedQuoteWithParity(flags: Flags): Promise<string> {
  const workspaceId = required(flags, 'brand');
  const requestKey = required(flags, 'request-key');
  const out = requireLocalPath(required(flags, 'out'));
  const setupRaw = await readLocalJson(required(flags, 'setup'), 1024 * 1024);
  const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
  if (!isRec(setupRaw) || Object.keys(setupRaw).some(k => !['name', 'templateId', 'brandSelection', 'fields'].includes(k))) {
    throw new Error('Check the guided setup file fields.');
  }
  let ownCopy;
  if (flags.copy !== undefined) {
    ownCopy = { text: await readLocalText(required(flags, 'copy'), 1024 * 1024), fillGaps: flags['fill-gaps'] !== false };
  } else if (flags['fill-gaps'] !== undefined) {
    throw new Error('--no-fill-gaps requires --copy.');
  }
  const readPic = async (p: unknown) => {
    if (typeof p !== 'string' || !p.trim()) throw new Error('Provide a local picture path.');
    return answerFor({ kind: 'picture', label: 'Member picture', field: 'picture', upload: { ask: 'Choose your picture.' } }, p);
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
  type GuidedQuote = { workspaceId: string; requestKey: string; sessionId: string; quoteToken: string; maxCostMicros: number; currency: 'USD'; error?: string };
  const res = await apiPostDashboard<GuidedQuote>('/api/v2/landers/guided/quote', {
    ...setupRaw,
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
  }, { activeBrandOverride: '' });
  if (!res.ok) throw new Error(res.data?.error || `Guided request failed (HTTP ${res.status}).`);
  const quote = res.data;
  if (!isRec(quote) || Object.keys(quote).length !== 6 ||
      !(['workspaceId', 'requestKey', 'sessionId', 'quoteToken'] as const).every(k => typeof quote[k] === 'string' && quote[k]) ||
      quote.currency !== 'USD' || typeof quote.maxCostMicros !== 'number' || !Number.isSafeInteger(quote.maxCostMicros) || quote.maxCostMicros <= 0 ||
      quote.workspaceId !== workspaceId || quote.requestKey !== requestKey) {
    throw new Error('The quote did not match this request. Nothing started.');
  }
  await writeFile(out, JSON.stringify(quote) + '\n', { flag: 'wx', mode: 0o600 });
  const summary = { workspaceId, sessionId: quote.sessionId, requestKey, maxCostMicros: quote.maxCostMicros, currency: quote.currency, quoteFile: out };
  return flags.json === true ? JSON.stringify(summary) : `Upper spending limit: $${quote.maxCostMicros / 1_000_000} USD. Nothing started. Quote saved to ${out}.`;
}
export async function resultActions(workspaceId: string, job: api.Job) {
  const [url] = api.links(job);
  if (url && await promptYesNo('Open the result in your browser?')) {
    const [program, ...args] = process.platform === 'darwin' ? ['open', url] : process.platform === 'win32'
      ? ['rundll32', 'url.dll,FileProtocolHandler', url] : ['xdg-open', url];
    try { await promisify(execFile)(program, args); } catch { console.error(`Open this link instead: ${url}`); }
  }
  const pageId = job.pageId ?? job.pageIds?.[0];
  if (pageId && !job.notReady && await promptYesNo('Download this version to a folder?')) {
    const versionId = await savedVersion(pageId, job.versionId);
    const folder = await promptText('Folder (Enter for the current folder):') || '.';
    const result = await downloadPage(workspaceId, pageId, versionId, folder);
    console.log(`Downloaded ${result.file}`);
  }
  return pageId;
}
