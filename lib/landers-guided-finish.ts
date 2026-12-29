import { randomUUID } from 'node:crypto';
import { apiPostDashboard } from './client.js';
import { LandersCliError } from './landers-api.js';
import { resolveBrandWorkspaceId } from './landers-brand-pin.js';
import { micros, usd } from './landers-money.js';
import { outsideLine } from './outside-text.js';

export const guidedFinishHelp = `  exodus landers guided-finish PROJECT --brand ID [--scope page|all] [--yes --max-spend USD --at PLACE --request-key UUID] [--json]
  exodus landers guided-finish PROJECT --brand ID --status | --stop [--json]
      One total and one yes for every slice left and the final images. On a funnel, --scope all also builds every later page.
      Confirm with the --at and --request-key printed with the total. If you kept or redid a slice since, it asks you to check the total again.
      It keeps the slice on screen first. Kept slices never change. Repeat the same key after a lost reply; it is never charged twice.`;

type Flags = Record<string, string | boolean>;
type Total = { slices: number; maxCostMicros: number };
type Quote = { at: string; standInOnly: boolean; keepsCurrent: boolean; page: Total & { number: number }; all?: Total & { pages: number } };
type View = { requestKey: string; scope: 'page' | 'all'; maxCostMicros: number; status: string; error?: string } | null;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function guidedFinish(sessionId: string | undefined, flags: Flags): Promise<string> {
  if (!sessionId || sessionId.startsWith('-')) throw Error('Provide the saved Slice by Slice project ID.');
  if (typeof flags.brand !== 'string') throw Error('Provide --brand.');
  const workspaceId = await resolveBrandWorkspaceId(flags.brand);
  const send = async <T>(operation: string, more?: object): Promise<T> => {
    const { ok, status, data } = await apiPostDashboard<T & { error?: string }>('/api/v2/landers/build-funnel/rest', { operation, workspaceId, sessionId, ...more });
    if (!ok) throw new LandersCliError(outsideLine(data?.error || `Finish the Rest failed (HTTP ${status}).`), { httpStatus: status });
    return data;
  };
  const follow = `exodus landers guided-finish ${sessionId} --brand ${workspaceId}`;
  const show = (view: View) => flags.json ? JSON.stringify(view) : !view ? 'Finish the Rest was not used on this project.'
    : [`${view.status}: ${view.scope === 'all' ? 'every page' : 'this page'}, at most ${usd(view.maxCostMicros)} USD`, view.error && outsideLine(view.error),
      `Request key: ${view.requestKey}`, view.status !== 'done' && `Follow: ${follow} --status`].filter(Boolean).join('\n');
  if (flags.status || flags.stop) {
    if (flags.status && flags.stop || ['yes', 'scope', 'max-spend', 'at', 'request-key'].some(key => flags[key] !== undefined)) throw Error('Use --status or --stop on its own.');
    return show(await send<View>(flags.stop ? 'stop' : 'status'));
  }
  const key = flags['request-key'] ?? randomUUID();
  if (typeof key !== 'string' || !uuid.test(key)) throw Error('--request-key takes the UUID printed by an earlier run.');
  if (flags.yes === true) {
    if (flags['request-key'] === undefined) throw Error('Repeat with the --request-key printed with the total.');
    if (typeof flags.at !== 'string' || !flags.at.trim()) throw Error('Repeat with the --at printed with the total.');
    if (flags.scope !== undefined && flags.scope !== 'page' && flags.scope !== 'all') throw Error('--scope takes page or all.');
    if (typeof flags['max-spend'] !== 'string') throw Error('Repeat with --max-spend USD.');
    const allowedSpend = micros(flags['max-spend']);
    // An earlier try with this key may have started although its reply was lost.
    const started = await send<View>('status', { requestKey: key });
    if (started) {
      if (flags.scope !== undefined && started.scope !== flags.scope) {
        throw Error('That --request-key already started with a different --scope. Check --status before ordering again.');
      }
      if (started.maxCostMicros > allowedSpend) {
        throw Error(`That --request-key already started at ${usd(started.maxCostMicros)} USD, above --max-spend. Check --status.`);
      }
      return show(started);
    }
  }
  const quote = await send<Quote>('quote');
  if (flags.yes === true && quote.at !== flags.at) throw Error('This page changed since that total. Nothing started. Run it again without --yes to check the new total.');
  const scope = flags.scope ?? (quote.all ? undefined : 'page');
  if (scope !== undefined && scope !== 'page' && scope !== 'all') throw Error('--scope takes page or all.');
  if (scope === 'all' && !quote.all) throw Error('No later page is waiting. Use --scope page.');
  if (flags.yes !== true || !scope) {
    if (flags.json) return JSON.stringify({ ...quote, requestKey: key });
    const line = (name: string, { slices, maxCostMicros }: Total) => `--scope ${name}: ${slices} more ${slices === 1 ? 'slice' : 'slices'} and the final images, at most ${usd(maxCostMicros)} USD`;
    return [...(quote.keepsCurrent ? ['The slice on screen is kept first.'] : []), line('page', quote.page),
      ...(quote.all ? [`${line('all', quote.all)}, with ${quote.all.pages} later ${quote.all.pages === 1 ? 'page' : 'pages'}`] : []),
      `Nothing started. Repeat with --scope NAME --yes --max-spend USD --at ${quote.at} --request-key ${key}`].join('\n');
  }
  const { maxCostMicros } = scope === 'all' ? quote.all! : quote.page;
  if (typeof flags['max-spend'] !== 'string' || maxCostMicros > micros(flags['max-spend'])) {
    throw Error(`At most ${usd(maxCostMicros)} USD. Nothing started. Repeat with --max-spend ${usd(maxCostMicros).slice(1)}.`);
  }
  return show(await send<View>('submit', { requestKey: key, at: quote.at, scope, maxCostMicros, yes: true }));
}
