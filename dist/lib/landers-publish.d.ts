export declare const LANDER_VISUAL_MOODS: readonly ["raw-ugc", "editorial", "clinical", "bold-dr"];
export type LanderVisualMood = (typeof LANDER_VISUAL_MOODS)[number];
export declare const publishSwitches: Record<string, string[]>;
export declare const publishHelp = "  exodus landers preflight PAGE [--version ID] [--json]\n      Run the 0-100 Conversion & Ad-Policy Pre-Flight Scorecard on a saved page.\n  exodus landers publish PAGE [--version ID] [--slug SLUG] [--json]\n      Deploy a saved page to the connected Cloudflare Pages target and return the live URL.\n  exodus landers publish-status [--json]      Show connected Cloudflare target, pixels, and recent deployments\n  exodus landers publish-target [--json]      Alias for publish-status";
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
export declare function parseLanderMood(raw: string | undefined): LanderVisualMood | undefined;
export declare function parseFromAd(raw: string | undefined): string | undefined;
export declare function formatPreflightTable(scorecard: PreflightScorecardResponse): string;
export declare function formatPublishTargetStatus(target: PublishTargetResponse): string;
export declare function publishCommand(sub: 'preflight' | 'publish' | 'publish-status' | 'publish-target', pageId: string | undefined, flags: Flags): Promise<string>;
export {};
