import { brandPicks, hasBrandFlags, oldServer } from '../../lib/landers-brand-choices.js';
import { pageLook } from '../../lib/landers-input.js';
import { setTimeout as delay } from 'node:timers/promises';
import { apiPostDashboard } from '../../lib/client.js';
import { context, followOptionsFromFlags, DEFAULT_FOLLOW_TIMEOUT_SECONDS, LandersCliError, links } from '../../lib/landers-api.js';
import { savedVersion } from '../../lib/landers-download.js';
import { parseCliModelOverrides } from '../../lib/landers-model-flags.js';
import { micros, usd } from '../../lib/landers-money.js';
import { outsideLine } from '../../lib/outside-text.js';
import { option, orderKey, QuotedLimit, required, type Flags } from './build-actions.js';
import { parseCliVariationChange, parseIntFlag } from './depth-and-mood.js';

/** The published CLI cannot import from outside its folder, so this repeats landers/contracts/multiply-designs.ts. */
export const MULTIPLY_PAGE_DESIGNS = ['editorial-magazine', 'clean-clinical', 'bold-direct-response', 'warm-minimal'];

type Progress = {
  requestKey: string; orderId: string; status: 'running' | 'done' | 'partial' | 'cancelled'; count: number;
  sourceVersionId: string; blockedReason?: string;
  canResume: boolean; revision: number; pages: Array<{ ordinal: number; pageId: string; versionId: string }>;
};
type Source = { productId?: string | null; concept: string; angle: string; pictures: Array<{ id: string; label: string }>;
  sections?: Array<{ id: string; label: string }>; choices?: Array<{ id: string; label: string; prompt: string }> };
type Quote = { focusToken?: string; quoteId: string; maxCostMicros: number; count: number };

async function send<T>(body: object) {
  const { ok, status, data } = await apiPostDashboard<T & { error?: string; code?: string }>('/api/v2/landers/multiply', body);
  if (!ok || data.error) throw new LandersCliError(data.error || `Multiply request failed (HTTP ${status}).`, { code: data.code, httpStatus: status });
  return data;
}

function ids(flags: Flags, name: string) {
  const value = option(flags, name);
  if (!value) return;
  const result = value.split(',').map(id => id.trim());
  if (result.some(id => !id) || new Set(result).size !== result.length) throw Error(`--${name} needs distinct, nonempty IDs.`);
  return result;
}

/** The order this request key already started from this page, if any. */
async function placed(workspaceId: string, pageId: string, requestKey: string) {
  try { return await send<Progress>({ operation: 'status', workspaceId, pageId, requestKey }); }
  catch (error) {
    if (error instanceof LandersCliError && error.httpStatus === 404) return;
    throw error;
  }
}

export async function runMultiply(pageId: string, flags: Flags) {
  const { timeoutMs } = followOptionsFromFlags(flags);
  if ((flags.read || flags.status || flags.resume) && hasBrandFlags(flags)) throw Error('Choose brand options when quoting new versions.');
  const { workspaceId, brands } = await context();
  let progress: Progress;
  if (flags.resume || flags.status) {
    const requestKey = required(flags, flags.resume ? 'resume' : 'status');
    if (flags.resume && flags.status) throw Error('Choose --resume or --status.');
    progress = await send<Progress>({ operation: 'status', workspaceId, pageId, requestKey });
    if (flags.resume && progress.canResume) {
      progress = await send<Progress>({ operation: 'resume', workspaceId, pageId, requestKey, revision: progress.revision });
    }
  } else {
    const sections = ids(flags, 'sections');
    const pictureIds = ids(flags, 'picture-ids');
    const requestKey = orderKey(flags);
    const approved = { versionId: option(flags, 'version'), quoteId: option(flags, 'quote-id') };
    // An order that already started is reopened from its key. A new one must name the version and quote the member saw.
    const started = !flags.read && flags.yes === true && flags['request-key'] && !(approved.versionId && approved.quoteId)
      ? await placed(workspaceId, pageId, requestKey) : undefined;
    const requested = approved.versionId ?? started?.sourceVersionId;
    if ((sections || pictureIds) && !requested) required(flags, 'version');
    const versionId = await savedVersion(pageId, requested);
    const source = { workspaceId, pageId, versionId };
    if (flags.read !== undefined) {
      if (flags.read !== true) throw Error('Use --read without a value.');
      const data = await send<Source>({ operation: 'read', ...source, ...(flags.ai === false && { noAi: true }) });
      console.log(flags.json ? JSON.stringify({ ...data, versionId }) : [`Version: ${versionId}`,
        data.productId && `Product: ${outsideLine(data.productId)}`,
        data.concept && `Concept: ${outsideLine(data.concept)}`, data.angle && `Angle: ${outsideLine(data.angle)}`,
        ...data.pictures.map(p => `Image ${outsideLine(p.id)}\t${outsideLine(p.label)}`),
        ...(data.sections ?? []).map(s => `Section ${outsideLine(s.id)}\t${outsideLine(s.label)}`),
        ...(data.choices ?? []).map(c => `${outsideLine(c.label)} (--change ${outsideLine(c.id)}): ${outsideLine(c.prompt)}`),
        `Quote: exodus landers multiply ${pageId} --version ${versionId} --change headlines --count 3`,
      ].filter(Boolean).join('\n'));
      return;
    }
    const changePreset = parseCliVariationChange(option(flags, 'change')) ?? 'custom';
    const direction = option(flags, 'direction');
    if (changePreset === 'custom' && !direction) throw Error('Provide --change or --direction <text>.');
    const count = parseIntFlag(option(flags, 'count'), 'count', 1, 50) ?? 1;
    if (changePreset !== 'page-look' && (flags['page-look'] !== undefined || flags.redesign !== undefined))
      throw Error('Use --page-look and --redesign with --change page-look.');
    if (changePreset !== 'product' && flags['destination-url'] !== undefined)
      throw Error('Use --destination-url with --change product.');
    const draft = { count, changePreset, direction, notes: option(flags, 'notes'), pictureIds, sections, ...parseCliModelOverrides(flags),
      ...(changePreset === 'page-look' && pageLook(flags, MULTIPLY_PAGE_DESIGNS)),
      ...(changePreset === 'product' && { destinationUrl: required(flags, 'destination-url') }) };
    const { productId, ...other } = await brandPicks(flags, brands.find(b => b.id === workspaceId));
    if (changePreset === 'product' && !productId) throw Error('Choose another product with --product.');
    if (changePreset === 'persona' && !other.personaId) throw Error('Choose another persona with --persona.');
    if (changePreset === 'mechanism' && !other.mechanismId) throw Error('Choose another mechanism with --mechanism.');
    const focus = changePreset === 'product' ? { ...other, productId } : other;
    if (productId && changePreset !== 'product') {
      const page = await send<Source>({ operation: 'read', ...source, noAi: true });
      if (page.productId === undefined) throw Error(oldServer);
      if (page.productId !== productId) throw Error('Multiply keeps the page’s own product. Omit --product or choose that product.');
    }
    const quote = await send<Quote>({ operation: 'quote', ...source, draft, ...focus });
    const hasFocus = changePreset === 'product' || focus.personaId !== undefined || focus.mechanismId !== undefined;
    if (hasFocus && !quote.focusToken) throw Error(oldServer);
    if (quote.count !== count || !quote.quoteId || !Number.isSafeInteger(quote.maxCostMicros) || quote.maxCostMicros < 0) throw Error('Invalid Multiply quote. Nothing started.');
    const price = `Up to ${usd(quote.maxCostMicros)} USD for ${count} version${count === 1 ? '' : 's'}.`;
    if (flags.yes !== true || !started && (approved.versionId !== versionId || approved.quoteId !== quote.quoteId)) {
      const changed = flags.yes !== true ? '' : approved.versionId && approved.quoteId
        ? 'This is not the total you approved: the page, your choices or the price changed. '
        : 'Confirm with the version and quote you approved. ';
      throw new QuotedLimit(`${changed}${price} Nothing started. Use --yes --version ${versionId} --quote-id ${quote.quoteId} --max-spend ${usd(quote.maxCostMicros).slice(1)} --request-key ${requestKey}.`,
        { code: 'APPROVAL_REQUIRED', requestKey }, { ...quote, kind: 'multiply', pageId, versionId, changePreset });
    }
    if (quote.maxCostMicros > micros(required(flags, 'max-spend'))) throw Error(`${price} Above --max-spend. Nothing started.`);
    console.error(`${price} Request key: ${requestKey}`);
    progress = await send<Progress>({ operation: 'submit', ...source, draft, ...focus,
      ...(hasFocus && { focusToken: quote.focusToken }), requestKey, yes: true, quoteId: quote.quoteId, maxCostMicros: quote.maxCostMicros });
  }
  const end = Date.now() + (timeoutMs ?? DEFAULT_FOLLOW_TIMEOUT_SECONDS * 1000);
  while (flags.wait !== false && !flags.status && !progress.blockedReason && progress.status === 'running' && Date.now() < end) {
    await delay(3000);
    progress = await send<Progress>({ operation: 'status', workspaceId, requestKey: progress.requestKey });
  }
  const { orderId: jobId, pages, status, requestKey } = progress;
  const pageIds = pages.map(p => p.pageId).filter(Boolean);
  const jobLinks = links({ jobId, status: status === 'done' ? 'done' : status === 'cancelled' ? 'cancelled' : 'running', pageIds });
  if (flags.json) console.log(JSON.stringify({ ...progress, jobId, pageIds, links: jobLinks }));
  else console.log([`${jobId}: ${status} (${pages.length}/${progress.count})`,
    ...pages.map(p => `Version ${p.ordinal}: ${p.pageId} ${p.versionId}`),
    progress.blockedReason && outsideLine(progress.blockedReason),
    (status === 'running' || progress.canResume) && `exodus landers multiply ${pageId} --${progress.canResume ? 'resume' : 'status'} ${requestKey}`,
    ...jobLinks,
  ].filter(Boolean).join('\n'));
}
