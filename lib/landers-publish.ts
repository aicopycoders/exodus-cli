import { apiGetDashboard, apiPostDashboard, type ApiResponse } from './client.js';

export const LANDER_VISUAL_MOODS = ['raw-ugc', 'editorial', 'clinical', 'bold-dr'] as const;
export type LanderVisualMood = (typeof LANDER_VISUAL_MOODS)[number];

export const publishSwitches: Record<string, string[]> = {
  preflight: ['version', 'json'],
  publish: ['version', 'slug', 'json'],
  'publish-status': ['json'],
  'publish-target': ['json'],
};

export const publishHelp = `  exodus landers preflight PAGE [--version ID] [--json]
      Run the 0-100 Conversion & Ad-Policy Pre-Flight Scorecard on a saved page.
  exodus landers publish PAGE [--version ID] [--slug SLUG] [--json]
      Deploy a saved page to the connected Cloudflare Pages target and return the live URL.
  exodus landers publish-status [--json]      Show connected Cloudflare target, pixels, and recent deployments
  exodus landers publish-target [--json]      Alias for publish-status`;

export interface PreflightCheckRow {
  id: string;
  category: string;
  title: string;
  detail: string;
  severity: 'pass' | 'warn' | 'fail';
  fixPrompt?: string;
  selector?: string;
}

export interface PreflightScorecardResponse {
  score: number;
  readyForPaidTraffic: boolean;
  checks: PreflightCheckRow[];
  estimatedMobileLcpMs?: number;
  totalBytes?: number;
}

export interface PublishDeployResponse {
  deploymentId: string;
  url: string;
  slug?: string;
  status?: string;
  preflightScorecard?: PreflightScorecardResponse;
  scorecard?: PreflightScorecardResponse;
}

export interface PublishTargetResponse {
  connected: boolean;
  accountIdMasked?: string;
  projectName?: string;
  customDomain?: string;
  pagesUrl?: string;
  tracking?: {
    metaPixelId?: string;
    tiktokPixelId?: string;
    ga4Id?: string;
    gtmId?: string;
    hyrosScriptUrl?: string;
    tripleWhaleDomain?: string;
    utmPassthrough?: boolean;
  };
  deployments?: Array<{
    deploymentId: string;
    pageId?: string;
    versionId?: string;
    slug: string;
    url: string;
    status: string;
    deployedAt: number;
  }>;
}

type Flags = Record<string, string | boolean>;

function opt(flags: Flags, key: string): string | undefined {
  const value = flags[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !value.trim()) throw new Error(`--${key} needs a value.`);
  return value.trim();
}

export function parseLanderMood(raw: string | undefined): LanderVisualMood | undefined {
  if (raw === undefined) return undefined;
  const normalized = raw.trim().toLowerCase();
  if (!(LANDER_VISUAL_MOODS as readonly string[]).includes(normalized)) {
    throw new Error(`--mood must be one of: ${LANDER_VISUAL_MOODS.join(', ')}.`);
  }
  return normalized as LanderVisualMood;
}

export function parseFromAd(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) throw new Error('--from-ad needs a non-empty ad ID.');
  return trimmed;
}

function unwrap<T>(res: ApiResponse<T & { error?: string }>, fallback: string): T {
  if (!res.ok || (res.data && typeof res.data === 'object' && 'error' in res.data && res.data.error)) {
    const err = res.data && typeof res.data === 'object' && 'error' in res.data ? res.data.error : undefined;
    throw new Error(err || `${fallback} (HTTP ${res.status}).`);
  }
  return res.data;
}

export function formatPreflightTable(scorecard: PreflightScorecardResponse): string {
  const verdict = scorecard.readyForPaidTraffic ? 'READY FOR PAID TRAFFIC' : 'NEEDS ATTENTION';
  const metrics = [
    scorecard.estimatedMobileLcpMs !== undefined ? `Est. Mobile LCP: ${scorecard.estimatedMobileLcpMs}ms` : undefined,
    scorecard.totalBytes !== undefined ? `Size: ${(scorecard.totalBytes / 1024).toFixed(1)} KB` : undefined,
  ].filter(Boolean);
  const header = [
    `Pre-Flight Score: ${scorecard.score}/100 (${verdict})`,
    metrics.length ? metrics.join(' · ') : undefined,
  ].filter(Boolean).join('\n');

  if (!scorecard.checks.length) return `${header}\nNo checks reported.`;

  const lines = scorecard.checks.map(check => {
    const tag = check.severity.toUpperCase().padEnd(4);
    const cat = check.category.padEnd(11);
    return `  [${tag}] ${cat}  ${check.title} — ${check.detail}`;
  });
  return `${header}\n${lines.join('\n')}`;
}

export function formatPublishTargetStatus(target: PublishTargetResponse): string {
  if (!target.connected) {
    return 'Cloudflare Pages target: NOT CONNECTED\nConnect your Cloudflare Account ID & API token in the Landers Publish drawer.';
  }
  const lines = [
    'Cloudflare Pages target: CONNECTED',
    target.projectName ? `  Project: ${target.projectName}` : undefined,
    target.accountIdMasked ? `  Account: ${target.accountIdMasked}` : undefined,
    target.customDomain ? `  Custom domain: https://${target.customDomain}` : undefined,
    target.pagesUrl ? `  Pages URL: ${target.pagesUrl}` : undefined,
  ].filter(Boolean) as string[];

  const t = target.tracking ?? {};
  const pixels = [
    t.metaPixelId ? `Meta=${t.metaPixelId}` : undefined,
    t.tiktokPixelId ? `TikTok=${t.tiktokPixelId}` : undefined,
    t.ga4Id ? `GA4=${t.ga4Id}` : undefined,
    t.gtmId ? `GTM=${t.gtmId}` : undefined,
    t.hyrosScriptUrl ? 'Hyros=on' : undefined,
    t.tripleWhaleDomain ? `TripleWhale=${t.tripleWhaleDomain}` : undefined,
    t.utmPassthrough !== false ? 'UTM=on' : 'UTM=off',
  ].filter(Boolean);
  lines.push(`  Tracking: ${pixels.join(' · ')}`);

  const deployments = target.deployments ?? [];
  if (deployments.length) {
    lines.push('  Recent deployments:');
    for (const d of deployments.slice(0, 5)) {
      lines.push(`    - [${d.status}] ${d.url} (${d.deploymentId})`);
    }
  }
  return lines.join('\n');
}

export async function publishCommand(
  sub: 'preflight' | 'publish' | 'publish-status' | 'publish-target',
  pageId: string | undefined,
  flags: Flags,
): Promise<string> {
  if (sub === 'publish-status' || sub === 'publish-target') {
    const target = unwrap(
      await apiGetDashboard<PublishTargetResponse>('/api/landers/publish/target'),
      'Publish target lookup failed',
    );
    return flags.json === true ? JSON.stringify(target) : formatPublishTargetStatus(target);
  }

  if (!pageId || pageId.startsWith('-')) {
    throw new Error(
      sub === 'preflight'
        ? 'Usage: exodus landers preflight <pageId> [--version <versionId>] [--json]'
        : 'Usage: exodus landers publish <pageId> [--version <versionId>] [--slug <slug>] [--json]',
    );
  }

  const versionId = opt(flags, 'version');

  if (sub === 'preflight') {
    const raw = unwrap(
      await apiPostDashboard<PreflightScorecardResponse & { scorecard?: PreflightScorecardResponse }>(
        '/api/landers/publish/preflight',
        { pageId, ...(versionId ? { versionId } : {}) },
      ),
      'Pre-flight check failed',
    );
    const scorecard = raw.scorecard ?? raw;
    return flags.json === true ? JSON.stringify(scorecard) : formatPreflightTable(scorecard);
  }

  const slug = opt(flags, 'slug');
  const deployed = unwrap(
    await apiPostDashboard<PublishDeployResponse>(
      '/api/landers/publish/deploy',
      { pageId, ...(versionId ? { versionId } : {}), ...(slug ? { slug } : {}) },
    ),
    'Publish deploy failed',
  );
  if (flags.json === true) return JSON.stringify(deployed);
  const scorecard = deployed.preflightScorecard ?? deployed.scorecard;
  return [
    `Published live: ${deployed.url}`,
    `Deployment ID: ${deployed.deploymentId}`,
    deployed.slug ? `Slug: ${deployed.slug}` : undefined,
    scorecard ? `Pre-Flight Score: ${scorecard.score}/100 (${scorecard.readyForPaidTraffic ? 'READY FOR PAID TRAFFIC' : 'NEEDS ATTENTION'})` : undefined,
  ].filter(Boolean).join('\n');
}
