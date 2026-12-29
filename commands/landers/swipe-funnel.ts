import { brandFlags, brandHelp, brandPicks, quoteBrandHelp, requireQuotedPicks, type BrandPicks } from '../../lib/landers-brand-choices.js';
import { setTimeout as delay } from 'node:timers/promises';
import { apiPostDashboard } from '../../lib/client.js';
import { AD_IN_FRONT_FLAGS, parseCliAdInFrontFlags, resolveCliAd } from '../../lib/landers-ad-in-front.js';
import { resolveBrandWorkspaceId } from '../../lib/landers-brand-pin.js';
import { savedSwipeFile, type SavedSwipe } from '../../lib/landers-swipe-source.js';
import { transferLanderFile } from '../../lib/landers-upload-transfer.js';
import { LandersCliError } from '../../lib/landers-api.js';
import { MODEL_OVERRIDE_FLAGS, parseCliModelOverrides } from '../../lib/landers-model-flags.js';
import { micros, usd } from '../../lib/landers-money.js';
import { outsideLine } from '../../lib/outside-text.js';
import { option, required, type Flags } from './build-actions.js';
import { parseCliSwipeLevelFlags, parseIntFlag } from './depth-and-mood.js';
import { assertCliPublicSwipeUrl } from './swipe-profile.js';

export const swipeFunnelSwitches = ['max-hops', 'copy-direction', ...AD_IN_FRONT_FLAGS, 'ad', 'ad-id', ...MODEL_OVERRIDE_FLAGS,
  'level', 'brand', ...brandFlags, 'pages', 'name', 'sends-to', 'inspect', 'quote', 'yes', 'quote-token', 'max-spend', 'offer-url', 'status', 'resume', 'json'];
export const swipeFunnelHelp = `  exodus landers swipe-funnel LINK [--max-hops 2-4] [--brand ID] [--json]
${brandHelp}
      [--copy-direction TEXT] [--ad-id ID | --ad LINK_OR_COPY] [--ad-hook TEXT] [--ad-angle TEXT] [--ad-format static|video|ugc]
      Map for free. Use the returned funnel ID for the next commands.
  exodus landers swipe-funnel PROJECT --inspect [--pages JSON] [--json]  Preview 1 to 4 pages for free.
  exodus landers swipe-funnel PROJECT --quote [--name TEXT] [--pages JSON] [--offer-url LINK] [--sends-to vsl|pdp|checkout|quiz] [--level L1-L5]
      [--ad-id ID | --ad LINK_OR_COPY] [--copy-direction TEXT]
      [--writer-model MODEL] [--image-model MODEL] [--json]
      ${quoteBrandHelp}
      Optional ordered JSON array of 2 to 4 {"url":"https://…","role":"presell"} entries.
      Roles: presell, quiz, vsl, opt-in, offer. Omit --pages to keep the map.
      To reorder saved steps, keep the upload object from --status --json on each uploaded step.
      For a blocked page add "source":"page.html" or "source":"page.pdf" to its entry. Use "entry" to pick a page inside a ZIP or folder.
  exodus landers swipe-funnel PROJECT --yes --quote-token CODE --max-spend USD [--json]
  exodus landers swipe-funnel PROJECT --status [--json]
  exodus landers swipe-funnel PROJECT --resume REQUEST:ATTEMPT [--json]`;

type FunnelMap = BrandPicks & {
  startUrl: string; sessionId: string; status: string; routeId?: string;
  offerUrl?: string; sendsTo?: string; level?: string;
  modelOverrides?: { writerModel?: string; imageModel?: string };
  continueAfter?: { jobId: string; attempt: number; maxCostMicros: number };
  hops: { url: string; title?: string; role?: string; recommendedRole?: string; status?: string; error?: string; upload?: { sha256: string };
    pageId?: string; jobId?: string; attempt?: number; retryable?: boolean }[];
  terminalEndpoint?: { url: string; kind: string };
  maxCostMicros?: number; quoteToken?: string; expiresAt?: number; note?: string; error?: string;
};
/** Who and which pages, in what order: what a price is for. */
const pricedFor = (
  { productId, personaId, mechanismId, offerUrl, sendsTo, level, modelOverrides }: BrandPicks & {
    offerUrl?: string; sendsTo?: string; level?: string; modelOverrides?: { writerModel?: string; imageModel?: string };
  },
  pages: Pick<FunnelMap['hops'][number], 'url' | 'role' | 'upload'>[],
) => JSON.stringify([
  productId ?? null,
  personaId ?? null,
  mechanismId ?? null,
  offerUrl ?? null,
  sendsTo ?? null,
  level ?? null,
  modelOverrides?.writerModel ?? null,
  modelOverrides?.imageModel ?? null,
  ...pages.map(({ url, role, upload }) => [url, role, upload?.sha256]),
]);
const usage = (message: string) => new LandersCliError(message, { code: 'INVALID_USAGE' });
function publicFunnelUrl(raw: string) {
  const trimmed = raw.trim();
  const input = trimmed.startsWith('//') ? `https:${trimmed}` : /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (/\s/.test(trimmed) || !URL.canParse(input)) throw usage('Provide a public page link starting with https:// or http://.');
  const url = new URL(input);
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || !/[.:]/.test(url.hostname.replace(/\.+$/, ''))) throw usage('Provide a public page link without credentials.');
  assertCliPublicSwipeUrl(url.href);
  return url.href;
}

type Page = { url: string; role: string; local?: SavedSwipe; upload?: { fileId: string; sha256: string } };

function pages(raw: string, minimum: number): Page[] {
  let entries: unknown;
  try { entries = JSON.parse(raw); } catch { throw usage('Use an ordered JSON array for --pages.'); }
  if (!Array.isArray(entries) || entries.length < minimum || entries.length > 4) throw usage(`Choose ${minimum} to 4 pages.`);
  return entries.map(page => {
    if (typeof page?.url !== 'string' || !['presell', 'quiz', 'vsl', 'opt-in', 'offer'].includes(page.role)) throw usage('Each page needs a link and a role.');
    if (page.source !== undefined && (typeof page.source !== 'string' || !page.source.trim()) ||
        page.entry !== undefined && (!page.source || typeof page.entry !== 'string' || !page.entry.trim())) throw usage('Choose a saved page with source and an optional entry.');
    if (page.upload !== undefined) {
      const { fileId, sha256 } = page.upload ?? {};
      if (page.source || typeof fileId !== 'string' || !fileId || typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256)) {
        throw usage('Reuse an upload from this funnel or choose a new source, not both.');
      }
      return { url: publicFunnelUrl(page.url), role: page.role, upload: { fileId, sha256 } };
    }
    return { url: publicFunnelUrl(page.url), role: page.role, ...(page.source && { local: { source: page.source, entry: page.entry } }) };
  });
}

async function attachSources(sessionId: string, pages: Page[], brand?: string) {
  let workspaceId: string | undefined;
  for (const page of pages) {
    if (!page.local) continue;
    const { bytes, metadata } = await savedSwipeFile(page.local);
    workspaceId ??= await resolveBrandWorkspaceId(brand);
    const { ok, data } = await apiPostDashboard<{ uploadUrl?: string; error?: string }>('/api/v2/landers/swipes/funnel-source',
      { sessionId, workspaceId, source: metadata });
    if (!ok || !data.uploadUrl) throw Error(data?.error || 'Could not upload the saved page.');
    await transferLanderFile(data.uploadUrl, bytes, metadata.contentType, metadata.sha256);
    page.upload = { fileId: new URL(data.uploadUrl).searchParams.get('fileId')!, sha256: metadata.sha256 };
    delete page.local;
  }
}

function order(input: string, flags: Flags) {
  const actions = ['inspect', 'quote', 'yes', 'status', 'resume'].filter(k => flags[k] !== undefined);
  if (actions.length > 1 || actions.some(k => k !== 'resume' && flags[k] !== true)) throw usage(swipeFunnelHelp);
  const sessionId = input.trim();
  if (flags.yes || flags.status || flags.resume) {
    const allowed = ['brand', 'json', 'status', 'resume', 'yes', 'quote-token', 'max-spend'];
    if (Object.keys(flags).some(k => !allowed.includes(k))) throw usage('Change pages or settings before confirming. Get a new quote first.');
  }
  if (flags.yes) {
    const token = required(flags, 'quote-token');
    const maxCostMicros = micros(required(flags, 'max-spend'));
    return { operation: 'start', sessionId, confirm: { token, maxCostMicros } };
  }
  if (flags['quote-token'] || flags['max-spend']) throw usage('Use the saved quote with --yes.');
  if (flags.status) return { operation: 'status', sessionId };
  if (flags.resume) {
    const ref = /^([a-zA-Z0-9_-]+):([1-9][0-9]*)$/.exec(required(flags, 'resume'));
    if (!ref) throw usage('Use --resume REQUEST:ATTEMPT from the failed page.');
    return { operation: 'resume', sessionId, resume: { jobId: ref[1], attempt: Number(ref[2]) } };
  }
  const { swipeLevel: level } = parseCliSwipeLevelFlags(flags);
  if (flags.level !== undefined && !level) throw usage('--level must be 1-5 or L1-L5.');
  const adInFront = parseCliAdInFrontFlags(flags), copyDirection = option(flags, 'copy-direction')?.trim();
  const inputs = { ...(level && { level }), ...(adInFront && { adInFront }), ...(copyDirection && { copyDirection }) };
  if (flags.quote || flags.inspect) {
    if (flags['max-hops']) throw usage('Choose the page limit when mapping the funnel.');
    const raw = option(flags, 'pages'), offerUrl = option(flags, 'offer-url');
    const name = option(flags, 'name'), sendsTo = option(flags, 'sends-to');
    return { operation: flags.inspect ? 'inspect' : 'quote', sessionId, ...inputs, ...parseCliModelOverrides(flags),
      ...(name && { name }), ...(sendsTo && { sendsTo }),
      ...(raw && { pages: pages(raw, flags.inspect ? 1 : 2) }), ...(offerUrl && { offerUrl }) };
  }
  if (['pages', 'name', 'sends-to', 'offer-url', ...MODEL_OVERRIDE_FLAGS].some(k => flags[k] !== undefined)) throw usage('Select pages, destination and models with PROJECT --quote.');
  const maxHops = parseIntFlag(option(flags, 'max-hops'), 'max-hops', 2, 4);
  return { url: publicFunnelUrl(input), ...inputs, ...(maxHops && { maxHops }) };
}

export async function swipeFunnelCommand(positionals: string[], flags: Flags): Promise<string> {
  const [input] = positionals;
  if (positionals.length !== 1 || !input?.trim() || input.startsWith('-')) throw usage(`Usage:\n${swipeFunnelHelp}`);
  const brand = option(flags, 'brand');
  async function send(body: object) {
    const { ok, status, data } = await apiPostDashboard<FunnelMap>('/api/landers/swipe-funnel', body,
      brand ? { activeBrandOverride: brand } : undefined);
    if (!ok || data?.error) throw new LandersCliError(data?.error || `Funnel request failed (HTTP ${status}). Check the same funnel with --status.`, {
      code: 'SWIPE_FUNNEL_FAILED', httpStatus: status || undefined,
    });
    if (typeof data?.startUrl !== 'string' || !Array.isArray(data.hops)) throw usage('Landers did not return a funnel map.');
    return data;
  }
  const body = order(input, flags);
  const picks = await brandPicks(flags);
  Object.assign(body, picks);
  if ('pages' in body && body.pages) await attachSources(input.trim(), body.pages, brand);
  if (flags.ad !== undefined || flags['ad-id'] !== undefined) {
    Object.assign(body, { adInFront: await resolveCliAd(flags, await resolveBrandWorkspaceId(brand)) });
  }
  let data = await send(body);
  if (flags.quote || flags.inspect) requireQuotedPicks(picks, data);
  const bodyModels = 'writerModel' in body || 'imageModel' in body
    ? { writerModel: 'writerModel' in body ? body.writerModel : undefined, imageModel: 'imageModel' in body ? body.imageModel : undefined }
    : undefined;
  const asked = pricedFor({
    ...data,
    ...picks,
    // Landers saves the link as a full address, so https://shop.example comes back as https://shop.example/.
    ...('offerUrl' in body && body.offerUrl ? { offerUrl: URL.canParse(body.offerUrl) ? new URL(body.offerUrl).href : body.offerUrl } : {}),
    ...('sendsTo' in body && body.sendsTo ? { sendsTo: body.sendsTo } : {}),
    ...('level' in body && body.level ? { level: body.level } : {}),
    ...(bodyModels ? { modelOverrides: { ...data.modelOverrides, ...bodyModels } } : {}),
  }, 'pages' in body && body.pages || data.hops);
  // Only wait for the two free steps. Paid work runs independently of this process.
  const until = Date.now() + 180_000;
  while (!flags.status && ['mapping', 'inspecting'].includes(data.status) && Date.now() < until) {
    await delay(2500);
    data = await send({ operation: 'status', sessionId: data.sessionId });
  }
  if (flags.inspect && (data.quoteToken || data.status === 'quoted')) {
    throw new LandersCliError('This funnel was priced by another client while inspecting. Nothing was charged. Check --status or run --quote explicitly.', { code: 'SWIPE_FUNNEL_FAILED' });
  }
  // Another client can change this same funnel while its pages are read. Its price is never offered as this one's.
  if (flags.quote && data.quoteToken && pricedFor(data, data.hops) !== asked) {
    throw new LandersCliError('This funnel was changed somewhere else while it was being priced. Nothing was charged. Ask for the quote again.', { code: 'SWIPE_FUNNEL_FAILED' });
  }
  if (flags.json === true) return JSON.stringify(data);
  const prefix = `exodus landers swipe-funnel ${data.sessionId}${brand ? ' --brand ' + brand : ''}`;
  return [
    `Funnel ${data.status}: ${outsideLine(data.startUrl)}`,
    ...data.hops.flatMap((hop, i) => [
      `  ${i + 1}. ${[hop.role ?? hop.recommendedRole, hop.title, hop.url, hop.status, hop.pageId, hop.error].map(value => outsideLine(value)).filter(Boolean).join(' · ')}`,
      ...(hop.retryable && !data.continueAfter ? [`  ${prefix} --resume ${hop.jobId}:${hop.attempt}`] : []),
    ]),
    ...(data.continueAfter ? [`Continue the unstarted pages: up to ${usd(data.continueAfter.maxCostMicros)} USD`,
      `${prefix} --resume ${data.continueAfter.jobId}:${data.continueAfter.attempt}`] : []),
    ...(data.terminalEndpoint ? [`Reference destination (${outsideLine(data.terminalEndpoint.kind)}): ${outsideLine(data.terminalEndpoint.url)}`] : []),
    ...(data.note ? [outsideLine(data.note)] : []),
    ...(['mapped', 'inspected', 'unreadable'].includes(data.status) ? [`${prefix} --quote`] : []),
    ...(data.status === 'quoted' && data.maxCostMicros ? [`For: Product ${outsideLine(data.productId ?? 'none')} · Persona ${outsideLine(data.personaId ?? 'none')} · Mechanism ${outsideLine(data.mechanismId ?? 'none')}`,
      `Total: up to ${usd(data.maxCostMicros)} USD${data.expiresAt ? `, until ${new Date(data.expiresAt).toISOString()}` : ''}`,
      `${prefix} --yes --quote-token ${data.quoteToken} --max-spend ${usd(data.maxCostMicros).slice(1)}`] : []),
    ...(data.routeId ? [`Funnel: ${data.routeId}`] : []), `${prefix} --status`,
  ].join('\n');
}
