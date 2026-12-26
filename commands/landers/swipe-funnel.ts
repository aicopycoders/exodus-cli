import { setTimeout as delay } from 'node:timers/promises';
import { apiPostDashboard } from '../../lib/client.js';
import { AD_IN_FRONT_FLAGS, parseCliAdInFrontFlags } from '../../lib/landers-ad-in-front.js';
import { LandersCliError } from '../../lib/landers-api.js';
import { MODEL_OVERRIDE_FLAGS, parseCliModelOverrides } from '../../lib/landers-model-flags.js';
import { micros, usd } from '../../lib/landers-money.js';
import { outsideLine } from '../../lib/outside-text.js';
import { option, required, type Flags } from './build-actions.js';
import { parseCliSwipeLevelFlags, parseIntFlag } from './depth-and-mood.js';
import { assertCliPublicSwipeUrl } from './swipe-profile.js';

export const swipeFunnelSwitches = ['max-hops', 'copy-direction', ...AD_IN_FRONT_FLAGS, ...MODEL_OVERRIDE_FLAGS,
  'level', 'brand', 'product', 'pages', 'quote', 'yes', 'quote-token', 'max-spend', 'offer-url', 'status', 'resume', 'json'];
export const swipeFunnelHelp = `  exodus landers swipe-funnel URL [--max-hops 2-4] [--brand ID] [--product ID] [--json]
      [--copy-direction TEXT] [--ad-hook TEXT] [--ad-angle TEXT] [--ad-format static|video|ugc]
      Map for free. Use the returned session ID for the next commands.
  exodus landers swipe-funnel SESSION --quote [--pages JSON] [--offer-url URL] [--level L1-L5]
      [--writer-model MODEL] [--image-model MODEL] [--json]
      Optional ordered JSON array of 2 to 4 {"url":"https://…","role":"presell"} entries.
      Roles: presell, quiz, vsl, opt-in, offer. Omit --pages to keep the map.
  exodus landers swipe-funnel SESSION --yes --quote-token TOKEN --max-spend USD [--json]
  exodus landers swipe-funnel SESSION --status [--json]
  exodus landers swipe-funnel SESSION --resume JOB:ATTEMPT [--json]`;

type FunnelMap = {
  startUrl: string; sessionId: string; status: string; routeId?: string;
  continueAfter?: { jobId: string; attempt: number; maxCostMicros: number };
  hops: { url: string; title?: string; role?: string; recommendedRole?: string; status?: string; error?: string;
    pageId?: string; jobId?: string; attempt?: number; retryable?: boolean }[];
  terminalEndpoint?: { url: string; kind: string };
  maxCostMicros?: number; quoteToken?: string; expiresAt?: number; note?: string; error?: string;
};
const usage = (message: string) => new LandersCliError(message, { code: 'INVALID_USAGE' });
function publicFunnelUrl(raw: string) {
  const trimmed = raw.trim();
  const input = trimmed.startsWith('//') ? `https:${trimmed}` : /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (/\s/.test(trimmed) || !URL.canParse(input)) throw usage('Provide a public page URL starting with https:// or http://.');
  const url = new URL(input);
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || !/[.:]/.test(url.hostname.replace(/\.+$/, ''))) throw usage('Provide a public page URL without credentials.');
  assertCliPublicSwipeUrl(url.href);
  return url.href;
}

function pages(raw: string) {
  let entries: unknown;
  try { entries = JSON.parse(raw); } catch { throw usage('Use an ordered JSON array for --pages.'); }
  if (!Array.isArray(entries) || entries.length < 2 || entries.length > 4) throw usage('Choose 2 to 4 pages.');
  return entries.map(page => {
    if (typeof page?.url !== 'string' || !['presell', 'quiz', 'vsl', 'opt-in', 'offer'].includes(page.role)) throw usage('Each page needs a URL and a role.');
    return { url: publicFunnelUrl(page.url), role: page.role };
  });
}

function order(input: string, flags: Flags) {
  const actions = ['quote', 'yes', 'status', 'resume'].filter(k => flags[k] !== undefined);
  if (actions.length > 1 || actions.some(k => k !== 'resume' && flags[k] !== true)) throw usage(swipeFunnelHelp);
  const sessionId = input.trim();
  if (flags.yes) {
    const token = required(flags, 'quote-token');
    const maxCostMicros = micros(required(flags, 'max-spend'));
    return { operation: 'start', sessionId, confirm: { token, maxCostMicros } };
  }
  if (flags['quote-token'] || flags['max-spend']) throw usage('Use the saved quote with --yes.');
  if (flags.status) return { operation: 'status', sessionId };
  if (flags.resume) {
    const ref = /^([a-zA-Z0-9_-]+):([1-9][0-9]*)$/.exec(required(flags, 'resume'));
    if (!ref) throw usage('Use --resume JOB:ATTEMPT from the failed page.');
    return { operation: 'resume', sessionId, resume: { jobId: ref[1], attempt: Number(ref[2]) } };
  }
  const { swipeLevel: level } = parseCliSwipeLevelFlags(flags);
  if (flags.level !== undefined && !level) throw usage('--level must be 1-5 or L1-L5.');
  const adInFront = parseCliAdInFrontFlags(flags), copyDirection = option(flags, 'copy-direction')?.trim();
  const inputs = { ...(level && { level }), ...(adInFront && { adInFront }), ...(copyDirection && { copyDirection }) };
  if (flags.quote) {
    const raw = option(flags, 'pages'), offerUrl = option(flags, 'offer-url');
    return { operation: 'quote', sessionId, ...inputs, ...parseCliModelOverrides(flags),
      ...(raw && { pages: pages(raw) }), ...(offerUrl && { offerUrl }) };
  }
  if (flags.pages || flags['offer-url'] || MODEL_OVERRIDE_FLAGS.some(k => flags[k] !== undefined)) throw usage('Select pages, offer and models with SESSION --quote.');
  const maxHops = parseIntFlag(option(flags, 'max-hops'), 'max-hops', 2, 4);
  const productId = option(flags, 'product');
  return { url: publicFunnelUrl(input), ...inputs, ...(productId && { productId }), ...(maxHops && { maxHops }) };
}

export async function swipeFunnelCommand(positionals: string[], flags: Flags): Promise<string> {
  const [input] = positionals;
  if (positionals.length !== 1 || !input?.trim() || input.startsWith('-')) throw usage(`Usage:\n${swipeFunnelHelp}`);
  const brand = option(flags, 'brand');
  async function send(body: object) {
    const { ok, status, data } = await apiPostDashboard<FunnelMap>('/api/landers/swipe-funnel', body,
      brand ? { activeBrandOverride: brand } : undefined);
    if (!ok || data?.error) throw new LandersCliError(data?.error || `Funnel request failed (HTTP ${status}). Check the same session with --status.`, {
      code: 'SWIPE_FUNNEL_FAILED', httpStatus: status || undefined,
    });
    if (typeof data?.startUrl !== 'string' || !Array.isArray(data.hops)) throw usage('Landers did not return a funnel map.');
    return data;
  }
  let data = await send(order(input, flags));
  // Only wait for the two free steps. Paid work runs independently of this process.
  const until = Date.now() + 180_000;
  while (!flags.status && ['mapping', 'inspecting'].includes(data.status) && Date.now() < until) {
    await delay(2500);
    data = await send({ operation: 'status', sessionId: data.sessionId });
  }
  if (flags.json === true) return JSON.stringify(data);
  const prefix = `exodus landers swipe-funnel ${data.sessionId}`;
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
    ...(data.status === 'mapped' ? [`${prefix} --quote`] : []),
    ...(data.status === 'quoted' && data.maxCostMicros ? [`Total: up to ${usd(data.maxCostMicros)} USD${data.expiresAt ? `, until ${new Date(data.expiresAt).toISOString()}` : ''}`,
      `${prefix} --yes --quote-token ${data.quoteToken} --max-spend ${usd(data.maxCostMicros).slice(1)}`] : []),
    ...(data.routeId ? [`Funnel: ${data.routeId}`] : []), `${prefix} --status`,
  ].join('\n');
}
