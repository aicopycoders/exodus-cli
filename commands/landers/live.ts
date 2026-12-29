import { apiPostDashboard } from '../../lib/client.js';
import { micros, usd } from '../../lib/landers-money.js';
import { option, orderKey, required, type Flags } from './build-actions.js';

const approval = ['yes', 'quote', 'request-key', 'json'];
const settings = ['domain', 'meta-pixel', 'tiktok-pixel', 'ga4', 'gtm', 'hyros-url', 'triple-whale', 'utm'];
export const liveSwitches: Record<string, string[]> = {
  'animate-picture': ['version', 'slot', 'motion', 'max-spend', ...approval],
  publish: ['version', 'slug', ...settings, ...approval],
  'publish-funnel': ['slug', ...settings, ...approval],
  'split-show': ['slug', 'json'],
  'split-start': ['variant', 'variant-version', 'weights', 'slug', ...approval],
  'split-stop': ['slug', ...approval],
  'publish-undo': ['slug', 'deployment', ...approval],
};
export const liveHelp = [
  '  exodus landers animate-picture PAGE --version ID --slot N [--motion TEXT]',
  '      Get a GIF price first. Repeat with --max-spend USD --quote CODE --request-key UUID --yes [--json].',
  '  exodus landers publish PAGE [--version ID] [--slug SLUG] [--domain HOST] [--meta-pixel ID] [--tiktok-pixel ID]',
  '      [--ga4 ID] [--gtm ID] [--hyros-url HTTPS] [--triple-whale HOST] [--utm on|off]',
  '      These options apply to this publication, not the brand defaults. Cloudflare binds the domain to the project.',
  '  exodus landers publish-funnel ROUTE [--slug SLUG] [same domain and pixel options as publish]',
  '      Check every step. Repeat the confirmed command and request key to resume a stopped publish.',
  '  exodus landers split-show PAGE [--slug SLUG] [--json]  See the active Split Test.',
  '  exodus landers split-start PAGE --variant PAGE [--variant-version ID] --weights 65,35 [--slug SLUG]',
  '  exodus landers split-stop PAGE [--slug SLUG]',
  '  exodus landers publish-undo PAGE [--slug SLUG] [--deployment ID]  Restore the previous or a selected published version at this address.',
  '      Preview first. Repeat with --quote CODE --request-key UUID --yes [--json] to change live traffic.',
  '      Connect Cloudflare only in the dashboard: Landers → open a page → Publish. Never paste credentials in chat.',
].join('\n');

type Reply = { ok: boolean; error?: string; message: string; quoteToken?: string; requestKey: string; maxCostUsd?: number };
export async function liveCommand(action: string, args: string[], flags: Flags) {
  const id = args[0];
  if (!id || args.length !== 1) throw Error('Provide one saved ' + (action === 'publish-funnel' ? 'funnel' : 'page') + ' ID. See exodus landers ' + action + ' --help.');
  const quoteToken = option(flags, 'quote');
  if ((flags.yes === true) !== !!quoteToken || (quoteToken && !flags['request-key'])) {
    throw Error('Preview first, then repeat with --quote CODE --request-key UUID --yes.');
  }
  const requestKey = orderKey(flags);
  const utm = option(flags, 'utm');
  if (utm && !['on', 'off'].includes(utm)) throw Error('--utm takes on or off.');
  const body = { action, id, slug: option(flags, 'slug'), requestKey, quoteToken,
    ...(action === 'animate-picture' && { versionId: required(flags, 'version'), slot: Number(required(flags, 'slot')),
      motionPrompt: option(flags, 'motion'), maxSpend: quoteToken ? micros(required(flags, 'max-spend')) / 1e6 : undefined }),
    ...(action === 'publish' && { versionId: option(flags, 'version') }),
    ...((action === 'publish' || action === 'publish-funnel') && { customDomain: option(flags, 'domain'), tracking: {
      metaPixelId: option(flags, 'meta-pixel'), tiktokPixelId: option(flags, 'tiktok-pixel'),
      ga4Id: option(flags, 'ga4'), gtmId: option(flags, 'gtm'), hyrosScriptUrl: option(flags, 'hyros-url'),
      tripleWhaleDomain: option(flags, 'triple-whale'), utmPassthrough: utm ? utm === 'on' : undefined,
    } }),
    ...(action === 'publish-undo' && { deployment: option(flags, 'deployment') }),
    ...(action === 'split-start' && { variant: required(flags, 'variant'), variantVersion: option(flags, 'variant-version'),
      weights: required(flags, 'weights').split(',').map(Number) }),
  };
  const { data, ok, status } = await apiPostDashboard<Reply>('/api/v2/landers/live', body);
  if (!ok) throw Error(data?.error || 'Could not confirm the change (HTTP ' + status + '). Check publish-status before retrying.');
  if (!data.ok) process.exitCode = 1;
  if (flags.json) return JSON.stringify(data);
  const spend = data.maxCostUsd === undefined ? '' : ' --max-spend ' + usd(Math.round(data.maxCostUsd * 1e6)).slice(1);
  return [data.message, data.quoteToken && 'Repeat the same command with --quote ' + data.quoteToken + ' --request-key ' + requestKey + spend + ' --yes'].filter(Boolean).join('\n');
}
