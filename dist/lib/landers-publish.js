import { apiGetDashboard, apiPostDashboard } from './client.js';
export const LANDER_VISUAL_MOODS = ['raw-ugc', 'editorial', 'clinical', 'bold-dr'];
export const publishSwitches = {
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
function opt(flags, key) {
    const value = flags[key];
    if (value === undefined)
        return undefined;
    if (typeof value !== 'string' || !value.trim())
        throw new Error(`--${key} needs a value.`);
    return value.trim();
}
export function parseLanderMood(raw) {
    if (raw === undefined)
        return undefined;
    const normalized = raw.trim().toLowerCase();
    if (!LANDER_VISUAL_MOODS.includes(normalized)) {
        throw new Error(`--mood must be one of: ${LANDER_VISUAL_MOODS.join(', ')}.`);
    }
    return normalized;
}
export function parseFromAd(raw) {
    if (raw === undefined)
        return undefined;
    const trimmed = raw.trim();
    if (!trimmed)
        throw new Error('--from-ad needs a non-empty ad ID.');
    return trimmed;
}
function unwrap(res, fallback) {
    if (!res.ok || (res.data && typeof res.data === 'object' && 'error' in res.data && res.data.error)) {
        const err = res.data && typeof res.data === 'object' && 'error' in res.data ? res.data.error : undefined;
        throw new Error(err || `${fallback} (HTTP ${res.status}).`);
    }
    return res.data;
}
export function formatPreflightTable(scorecard) {
    const verdict = scorecard.readyForPaidTraffic ? 'READY FOR PAID TRAFFIC' : 'NEEDS ATTENTION';
    const metrics = [
        scorecard.estimatedMobileLcpMs !== undefined ? `Est. Mobile LCP: ${scorecard.estimatedMobileLcpMs}ms` : undefined,
        scorecard.totalBytes !== undefined ? `Size: ${(scorecard.totalBytes / 1024).toFixed(1)} KB` : undefined,
    ].filter(Boolean);
    const header = [
        `Pre-Flight Score: ${scorecard.score}/100 (${verdict})`,
        metrics.length ? metrics.join(' · ') : undefined,
    ].filter(Boolean).join('\n');
    if (!scorecard.checks.length)
        return `${header}\nNo checks reported.`;
    const lines = scorecard.checks.map(check => {
        const tag = check.severity.toUpperCase().padEnd(4);
        const cat = check.category.padEnd(11);
        return `  [${tag}] ${cat}  ${check.title} — ${check.detail}`;
    });
    return `${header}\n${lines.join('\n')}`;
}
export function formatPublishTargetStatus(target) {
    if (!target.connected) {
        return 'Cloudflare Pages target: NOT CONNECTED\nConnect your Cloudflare Account ID & API token in the Landers Publish drawer.';
    }
    const lines = [
        'Cloudflare Pages target: CONNECTED',
        target.projectName ? `  Project: ${target.projectName}` : undefined,
        target.accountIdMasked ? `  Account: ${target.accountIdMasked}` : undefined,
        target.customDomain ? `  Custom domain: https://${target.customDomain}` : undefined,
        target.pagesUrl ? `  Pages URL: ${target.pagesUrl}` : undefined,
    ].filter(Boolean);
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
export async function publishCommand(sub, pageId, flags) {
    if (sub === 'publish-status' || sub === 'publish-target') {
        const target = unwrap(await apiGetDashboard('/api/landers/publish/target'), 'Publish target lookup failed');
        return flags.json === true ? JSON.stringify(target) : formatPublishTargetStatus(target);
    }
    if (!pageId || pageId.startsWith('-')) {
        throw new Error(sub === 'preflight'
            ? 'Usage: exodus landers preflight <pageId> [--version <versionId>] [--json]'
            : 'Usage: exodus landers publish <pageId> [--version <versionId>] [--slug <slug>] [--json]');
    }
    const versionId = opt(flags, 'version');
    if (sub === 'preflight') {
        const raw = unwrap(await apiPostDashboard('/api/landers/publish/preflight', { pageId, ...(versionId ? { versionId } : {}) }), 'Pre-flight check failed');
        const scorecard = raw.scorecard ?? raw;
        return flags.json === true ? JSON.stringify(scorecard) : formatPreflightTable(scorecard);
    }
    const slug = opt(flags, 'slug');
    const deployed = unwrap(await apiPostDashboard('/api/landers/publish/deploy', { pageId, ...(versionId ? { versionId } : {}), ...(slug ? { slug } : {}) }), 'Publish deploy failed');
    if (flags.json === true)
        return JSON.stringify(deployed);
    const scorecard = deployed.preflightScorecard ?? deployed.scorecard;
    return [
        `Published live: ${deployed.url}`,
        `Deployment ID: ${deployed.deploymentId}`,
        deployed.slug ? `Slug: ${deployed.slug}` : undefined,
        scorecard ? `Pre-Flight Score: ${scorecard.score}/100 (${scorecard.readyForPaidTraffic ? 'READY FOR PAID TRAFFIC' : 'NEEDS ATTENTION'})` : undefined,
    ].filter(Boolean).join('\n');
}
