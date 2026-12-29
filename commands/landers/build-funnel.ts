import { brandPicks, hasBrandFlags } from '../../lib/landers-brand-choices.js';
import { setTimeout as delay } from 'node:timers/promises';
import { apiPostDashboard } from '../../lib/client.js';
import { resolveCliAd } from '../../lib/landers-ad-in-front.js';
import { DEFAULT_FOLLOW_TIMEOUT_SECONDS, followOptionsFromFlags, LandersCliError, links } from '../../lib/landers-api.js';
import { ensurePinnedLandersBrand } from '../../lib/landers-brand-pin.js';
import { readLocalJson } from '../../lib/landers-local-file.js';
import { micros, usd } from '../../lib/landers-money.js';
import { outsideLine } from '../../lib/outside-text.js';
import { orderKey, required, type Flags } from './build-actions.js';

type Part = { ordinal: number; maxCostMicros: number; slices?: number };
type Quote = { covers?: 'first-slice'; lookNote?: string; quoteId: string; maxCostMicros: number; pages: Part[] };
type Status = { requestKey: string; routeId: string; status: 'running' | 'partial' | 'waiting' | 'done'; sessionId: string; guided?: { page: number; pages: number };
  pictures: 'auto' | 'plan'; canResume: boolean; revision: number; blockedReason?: string;
  pages: (Part & { status: string; pendingImagePlan?: boolean; pageId?: string; versionId?: string; error?: string })[] };

async function send<T>(body: object) {
  const { ok, status, data } = await apiPostDashboard<T & { error?: string }>('/api/v2/landers/build-funnel', body);
  if (!ok || data.error) throw new LandersCliError(data.error || `Make funnel request failed (HTTP ${status}).`, { httpStatus: status });
  return data;
}

export async function runBuildFunnel(flags: Flags) {
  const { timeoutMs } = followOptionsFromFlags(flags);
  const draft = flags.resume || flags.status ? undefined : await readLocalJson(required(flags, 'file'), 1024 * 1024);
  const { workspaceId } = await ensurePinnedLandersBrand();
  const read = (requestKey: string) => send<Status>({ operation: 'status', workspaceId, requestKey });
  let progress: Status;
  if (flags.resume || flags.status) {
    if (hasBrandFlags(flags) || flags.resume && flags.status || flags.file || flags.yes || flags['request-key'] || flags['max-spend'] || flags.ad !== undefined || flags['ad-id'] !== undefined) {
      throw Error('Use --status KEY or --resume KEY without a new order.');
    }
    const requestKey = required(flags, flags.resume ? 'resume' : 'status');
    progress = await read(requestKey);
    if (flags.resume && progress.canResume) {
      progress = await send<Status>({ operation: 'resume', workspaceId, requestKey, revision: progress.revision });
    }
  } else {
    const requestKey = orderKey(flags);
    if (hasBrandFlags(flags)) {
      if (!draft || typeof draft !== 'object' || Array.isArray(draft)) throw Error('Choose a funnel order file.');
      if ('productId' in draft || 'personaId' in draft || 'mechanismId' in draft) {
        throw Error('Choose Product, Persona and Mechanism in the file or with flags, not both.');
      }
      const picks = await brandPicks(flags);
      if (picks.personaId === null) delete picks.personaId;
      Object.assign(draft, picks);
    }
    const ad = await resolveCliAd(flags, workspaceId);
    if (ad) {
      if (!draft || typeof draft !== 'object' || Array.isArray(draft)) throw Error('Choose a funnel order file.');
      if ('adInFront' in draft) throw Error('Choose an ad in the file or with a flag, not both.');
      Object.assign(draft, { adInFront: ad });
    }
    const quote = await send<Quote>({ operation: 'quote', workspaceId, draft });
    const { quoteId, maxCostMicros, pages } = quote;
    if (!quoteId || !Number.isSafeInteger(maxCostMicros) || maxCostMicros < 0 || !Array.isArray(pages)) throw Error('Invalid funnel price. Nothing started.');
    // Slice by Slice buys one slice now. The other pages show what their own first slice will cost.
    const first = quote.covers === 'first-slice' ? pages.find(p => p.slices) : undefined;
    const due = quote.covers === 'first-slice' ? first?.maxCostMicros : pages.reduce((sum, p) => sum + p.maxCostMicros, 0);
    if (due !== maxCostMicros) {
      throw Error('Invalid funnel price. Nothing started.');
    }
    const price = (first ? [`At most ${usd(maxCostMicros)} USD for the first slice of page ${first.ordinal}. Each next slice, redo, the final images and every later page have their own price.`, quote.lookNote]
      : [`At most ${usd(maxCostMicros)} USD for writing and images`, ...pages.map(p => `Page ${p.ordinal}: ${usd(p.maxCostMicros)}`)]).filter(Boolean).join('\n');
    if (flags.yes !== true) {
      console.log(flags.json ? JSON.stringify({ ...quote, requestKey }) :
        `${price}\nNothing started. Repeat with --yes --max-spend ${usd(maxCostMicros).slice(1)} --request-key ${requestKey}`);
      return;
    }
    required(flags, 'request-key');
    if (maxCostMicros > micros(required(flags, 'max-spend'))) throw Error(`${price}\nAbove --max-spend. Nothing started.`);
    console.error(`${price}\nRequest key: ${requestKey}`);
    progress = await send<Status>({ operation: 'submit', workspaceId, draft, yes: true, quoteId, maxCostMicros, requestKey });
  }
  const end = Date.now() + (timeoutMs ?? DEFAULT_FOLLOW_TIMEOUT_SECONDS * 1000);
  while (flags.wait !== false && !flags.status && !progress.blockedReason && progress.status === 'running' && Date.now() < end) {
    await delay(3000);
    progress = await read(progress.requestKey);
  }
  const pageIds = progress.pages.map(p => p.pageId).filter((id): id is string => Boolean(id));
  const jobLinks = links({ jobId: progress.routeId, status: progress.status === 'done' ? 'done' : 'running', routeId: progress.routeId, pageIds });
  if (flags.json) console.log(JSON.stringify({ ...progress, links: jobLinks }));
  else console.log([`${progress.routeId}: ${progress.status}`,
    ...progress.pages.map(p => `Page ${p.ordinal}: ${p.status} ${p.error ? outsideLine(p.error) : [p.pageId, p.versionId].filter(Boolean).join(' ')}`),
    ...progress.pages.flatMap(p => p.pendingImagePlan && p.pageId && p.versionId
      ? [`Review page ${p.ordinal}: exodus landers image-plan-read ${p.pageId} --version ${p.versionId}`] : []),
    progress.guided && progress.status !== 'done' && `Page ${progress.guided.page} of ${progress.guided.pages}, slice by slice. Finish the rest: exodus landers guided-finish ${progress.sessionId} --brand ${workspaceId}`,
    progress.blockedReason && outsideLine(progress.blockedReason),
    `exodus landers build-funnel --${progress.canResume ? 'resume' : 'status'} ${progress.requestKey}`,
    ...jobLinks,
  ].filter(Boolean).join('\n'));
}
