import { brandPicks } from '../../lib/landers-brand-choices.js';
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readLocalText } from "../../lib/landers-local-file.js";
import { resolveCliAd } from '../../lib/landers-ad-in-front.js';
import { promisify } from "node:util";
import type { FlagOccurrence } from "../../lib/args.js";
import { formatBrandFlagHint, normalizeBrandSlug } from "../../lib/command-brand.js";
import { captureFields } from "../../lib/landers-capture-fields.js";
import * as api from "../../lib/landers-api.js";
import { answerFor, pick, promptAnswer, memberImages, pageLook, text } from "../../lib/landers-input.js";
import { promptText, promptYesNo } from "../../lib/prompts.js";
import { downloadPage, savedVersion } from "../../lib/landers-download.js";
import { checkoutBuild, checkoutBuildOptions } from "../../lib/landers-checkout-build.js";
import { requestReviewedBuild, reviewedBuildQuote } from "../../lib/landers-image-plan.js";
import { micros, usd } from "../../lib/landers-money.js";
import { parseCliModelOverrides } from "../../lib/landers-model-flags.js";
import { resumeAdmittedOrder, type ApproveRetryOrder } from "../../lib/landers-retry.js";
import { parseFromAd } from "../../lib/landers-publish.js";
import { parseStyleId } from "../../lib/landers-style.js";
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
  const item = items.find(i => i.id === id || (i.slug !== undefined && normalizeBrandSlug(i.slug) === normalizeBrandSlug(id)));
  if (!item) throw new Error(`${label} ${id} isn't in this workspace's offered choices.${label === 'Template' ? ' Run exodus landers templates to list them.' : ''}`);
  return item;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The member's --request-key, or a new one. Reusing it after a lost reply reopens the same order instead of paying again. */
export function orderKey(flags: Flags): string {
  const key = option(flags, 'request-key');
  if (key !== undefined && !UUID.test(key)) throw new Error('--request-key takes the UUID printed by an earlier run.');
  return key ?? randomUUID();
}

/** Only the public plan travels with an approval refusal, never the order or the provider token. */
export class QuotedLimit extends api.LandersCliError {
  constructor(message: string, meta: api.LandersCliErrorMeta, readonly plan: {
    maxCostMicros: number; kind: string; count: number; templateId?: string; pageId?: string; mode?: string; swipeLevel?: string | number;
    versionId?: string; quoteId?: string; changePreset?: string;
  }) { super(message, meta); }
}

export async function approve(order: ApproveRetryOrder, flags: Flags, guided: boolean, imageCount?: number) {
  const cap = option(flags, 'max-spend');
  const limit = cap === undefined ? undefined : micros(cap);
  const followOpts = api.followOptionsFromFlags(flags);
  const retryCtx = { explicitKey: flags['request-key'] !== undefined, wait: flags.wait !== false, followOpts };
  let q: Awaited<ReturnType<typeof api.quote>>;
  try { q = await api.quote(order); }
  catch (err) {
    const resumed = await resumeAdmittedOrder(order, err, retryCtx);
    if (resumed) return resumed;
    throw err;
  }
  console.error(`Upper spending limit: ${usd(q.maxCostMicros)} USD. This is a ceiling, not an expected charge.`);
  const plan = { kind: order.kind === 'variation' ? 'multiply' : 'build', count: 1, templateId: order.templateId,
    pageId: order.pageId, imageCount, maxCostMicros: q.maxCostMicros, ...(q.standInOnly === true && { standInOnly: true }) };
  if (limit !== undefined && q.maxCostMicros > limit) {
    throw new QuotedLimit('Quote exceeds --max-spend. Nothing started.', { code: 'SPEND_CAP_EXCEEDED', requestKey: order.requestKey }, plan);
  }
  if (guided) {
    if (!await promptYesNo('Start this request at the quoted limit?')) {
      console.log('Nothing started.');
      return;
    }
  } else if (flags.yes !== true || limit === undefined) {
    throw new QuotedLimit(`Nothing started. Repeat with --yes --max-spend ${usd(q.maxCostMicros).slice(1)} --request-key ${order.requestKey}.`, { code: 'APPROVAL_REQUIRED', requestKey: order.requestKey }, plan);
  }
  const resume = `To resume without paying twice, repeat the same command with --request-key ${order.requestKey}.`;
  console.error(`Request key: ${order.requestKey}. ${resume}`);
  let started: api.Job;
  try { started = await api.start(order.workspaceId, order.requestKey, q); }
  catch (err) {
    const resumed = await resumeAdmittedOrder(order, err, { ...retryCtx, maxCostMicros: q.maxCostMicros });
    if (resumed) return resumed;
    throw new api.LandersCliError(`${err instanceof Error ? err.message : String(err)}. ${resume}`, { code: 'START_FAILED', requestKey: order.requestKey });
  }
  if (flags.wait === false) {
    return { ...started, requestKey: order.requestKey, maxCostMicros: q.maxCostMicros };
  }
  return api.follow(started.jobId, followOpts);
}
export function report(job: api.Job, flags: Flags) {
  const links = api.links(job);
  if (flags.json === true) {
    console.log(JSON.stringify({ ...job, links }));
    return;
  }
  const extra = (job.status === 'queued' || job.status === 'running')
    ? [job.requestKey ? `Request key: ${job.requestKey}` : undefined, `Follow with: exodus landers status ${job.jobId}${formatBrandFlagHint()}`]
    : [];
  if (job.pendingImagePlan && job.pageId && job.versionId) {
    extra.push(`Review copy and images: exodus landers image-plan-read ${job.pageId} --version ${job.versionId}`);
  }
  console.log([`${job.jobId}: ${job.status}`, job.progress, job.completionNotice, job.error, ...extra, ...links].filter(Boolean).join('\n'));
}
const nameOf = (item: api.Item) => item.name;
export async function build(flags: Flags, guided: boolean, occurrences: FlagOccurrence[] = [], positionals: string[] = []) {
  const styleId = parseStyleId(flags.style);
  const { templateLook, redesign } = pageLook(flags);
  if (flags['page-look'] !== undefined && checkoutBuildOptions.some(key => flags[key] !== undefined)) {
    throw Error('--page-look is for template builds, not private checkout.');
  }
  const templatePath = option(flags, 'template-path');
  if (templatePath && templatePath !== 'frozen') throw new Error('--template-path takes frozen. Omit it for the default build.');
  if (templatePath && (flags['review-image-plan'] || checkoutBuildOptions.some(key => flags[key] !== undefined))) {
    throw new Error('--template-path is for whole-page template builds.');
  }
  if (styleId && checkoutBuildOptions.some(key => flags[key] !== undefined)) {
    throw new Error('--style does not apply to the private checkout Build.');
  }
  const [ctx, choices] = await Promise.all([api.context(), api.catalog()]);
  const brand = guided ? await pick('Brand', ctx.brands, nameOf) : byId(ctx.brands, required(flags, 'brand'), 'Brand');
  const { productId: product, ...focus } = await brandPicks(flags, brand);
  const productId = guided
    ? (await pick('Product', [{ name: 'No product', id: null }, ...brand.products], p => p.name)).id
    : product ?? null;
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
  let copy = option(flags, 'copy');
  if (guided && await pick('Who supplies the copy?', ['Write It for Me', 'Use My Copy'], s => s) === 'Use My Copy') copy = await text('Copy file path:');
  const brief = copy ? option(flags, 'brief') ?? '' : guided ? await text('What is this page about?') : required(flags, 'brief');
  const endings = { vsl: 'Video page', pdp: 'Product page', checkout: 'Checkout', quiz: 'Quiz' };
  const sendsTo = guided ? await pick('Sends people to', Object.keys(endings) as (keyof typeof endings)[], kind => endings[kind]) : option(flags, 'sends-to');
  if (sendsTo && !['vsl', 'pdp', 'checkout', 'quiz'].includes(sendsTo)) throw Error('--sends-to takes vsl, pdp, checkout or quiz.');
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
  const base = { workspaceId: brand.id, productId, name, brief, offerUrl, ...(declineUrl && { declineUrl }), ...(styleId && { styleId }) };
  if (checkoutBuildOptions.some(key => flags[key] !== undefined)) {
    if (flags.persona !== undefined || flags.mechanism !== undefined) throw Error('Private checkout takes only a product.');
    if (flags.ad !== undefined || flags['ad-id'] !== undefined) throw Error('Use an ordinary page or funnel for an ad.');
    if (sendsTo && sendsTo !== 'checkout') throw Error('This checkout takes --sends-to checkout only.');
    if (optionJson) throw Error('Use ordinary Build for --options, or the reviewed checkout’s own kit flags.');
    if (captureFields(flags)) throw Error('Checkout Build does not take signup fields.');
    return { job: await checkoutBuild({ ...base, templateId: template.id }, flags, { positionals, occurrences }), workspaceId: brand.id };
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
  const rawAnswer = guided ? await promptAnswer(template.ask) : option(flags, 'answer');
  let askForAnswer = template.ask;
  if (!guided && rawAnswer !== undefined && askForAnswer && (askForAnswer.kind === 'quiz-count' || askForAnswer.kind === 'quiz-outcomes') && !/^\d+$/.test(rawAnswer.trim())) {
    const nonQuizAsk = template.asks?.find(a => a.kind !== 'quiz-count' && a.kind !== 'quiz-outcomes' && a.kind !== 'picture');
    if (nonQuizAsk) askForAnswer = nonQuizAsk;
  }
  const answer = await answerFor(askForAnswer, rawAnswer);
  const capacity = template.imageCapacity;
  const items = count ?? (askForAnswer?.kind === 'count' && answer ? Number(answer) : undefined);
  const room = (items && capacity?.drawsByCount?.[items]) ?? capacity?.pictureCount;
  const memberPictures = await memberImages(flags['member-picture'], occurrences, room);
  let ownCopy: { text: string; fillGaps: boolean } | undefined;
  if (copy) {
    const contents = await readLocalText(copy, 1024 * 1024);
    if (!contents.trim()) throw new Error('The copy file is empty.');
    ownCopy = { text: contents, fillGaps: true };
  }
  const omitBrandImages = flags['brand-photos'] === false;
  const modelOverrides = parseCliModelOverrides(flags);
  const adInFront = await resolveCliAd(flags, brand.id);
  const order = {
    ...base,
    ...focus,
    ...(adInFront && { adInFront }),
    kind: 'page',
    templateId: template.id,
    templateLook,
    ...(redesign && { redesign }),
    ...(templatePath && { templatePath }),
    answer,
    ...(sendsTo && { sendsTo }),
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
    ...(omitBrandImages && { omitBrandImages: true }),
    ...modelOverrides,
    capture: captureFields(flags),
    ...(optionJson && { options: purchaseOptions }),
  };
  if (flags['review-image-plan'] === true) {
    if (flags.yes !== true) {
      const quote = await reviewedBuildQuote(order, required(flags, 'request-key'));
      // Released kits accept exactly these three fields. New kits can request the template limit too.
      const { requestKey, requiredMicros, standInOnly } = quote;
      const imageCount = flags['with-image-count'] === true ? room : undefined;
      console.log(flags.json ? JSON.stringify({ requestKey, requiredMicros, standInOnly, imageCount }) : `Nothing started. Build ceiling: ${usd(requiredMicros)}. Confirm the same setup and key with ${standInOnly ? "" : `--max-spend ${usd(requiredMicros).slice(1)} `}--yes. This limit covers writing now and images after you approve the plan.`);
      return { workspaceId: brand.id, job: undefined };
    }
    const followOpts = api.followOptionsFromFlags(flags);
    const receipt = await requestReviewedBuild(order, flags);
    if (flags.wait === false) {
      const job = receipt.status === 'done' ? await api.status(receipt.jobId) : receipt;
      return { job: { ...job, requestKey: receipt.requestKey, requiredMicros: receipt.requiredMicros }, workspaceId: brand.id };
    }
    const job = await api.follow(receipt.jobId, followOpts);
    if (job.jobId !== receipt.jobId || !job.pageId || !job.versionId) throw new Error('Missing reviewed page or version. Retry the original Build with the same request key.');
    return { job: { ...job, requestKey: receipt.requestKey, requiredMicros: receipt.requiredMicros }, workspaceId: brand.id };
  }
  return { job: await approve({ ...order, requestKey: orderKey(flags) }, flags, guided, room), workspaceId: brand.id };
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
    ...parseCliModelOverrides(flags),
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
  if (ti?.calculatorMetric || t.id === 'quiz/calculator-playback') parts.push('--calc-metric <text>');
  if (ti?.calendarLink || t.id === 'quiz/qualification-call' || t.id === 'opt-in/book-a-call' || t.asks?.some(a => a.field === 'calendar_link')) {
    parts.push('--calendar-link <https://...>');
  }
  const countRange = ti?.count ?? (t.ask?.kind === 'count' ? t.ask.range : undefined);
  if (countRange) parts.push(`--count/--items <${countRange.min}-${countRange.max}> (default ${countRange.default})`);
  else if (t.ask?.kind === 'choice') parts.push(`--answer <${t.ask.choices.map(c => c.value).join('|')}>`);
  else if (t.ask?.kind === 'video') parts.push('--video-url <https://...> [--video-reveal <sec>]');
  else if (t.ask?.kind === 'five-picks') parts.push(`--answer <${t.ask.lines} newline-separated picks>`);
  else if (t.ask?.kind === 'picture') parts.push('--answer <image-path>');
  else if (t.ask?.kind === 'real-input' && t.ask.field !== 'calendar_link') parts.push(`--answer <${t.ask.label}>`);
  if (t.options?.slots.length) parts.push(`--options <${t.options.min}-${t.options.max} items>`);
  if (t.capture) parts.push('--capture-action <https://...> --capture-email <field>');
  if (t.hasDecline) parts.push('--decline-url <https://...>');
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
