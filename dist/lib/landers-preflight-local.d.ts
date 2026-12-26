export type LocalPreflightCategory = 'conversion' | 'policy' | 'mobile' | 'attribution' | 'links';
export type LocalPreflightSeverity = 'pass' | 'warn' | 'fail';
export interface LocalPreflightCheck {
    id: string;
    category: LocalPreflightCategory;
    title: string;
    detail: string;
    severity: LocalPreflightSeverity;
}
export interface LocalPreflightScorecard {
    score: number;
    readyForPaidTraffic: boolean;
    checks: LocalPreflightCheck[];
    estimatedMobileLcpMs: number;
    totalBytes: number;
}
export interface LocalPageByteAsset {
    path: string;
    size: number;
    contentType?: string;
}
export declare function computeEffectivePageBytesLocal({ html, entryPath, htmlSize, assets, cssByPath, }: {
    html: string;
    entryPath?: string;
    htmlSize?: number;
    assets: readonly LocalPageByteAsset[];
    cssByPath?: ReadonlyMap<string, string>;
}): number;
export declare function evaluateLocalPreflightScorecard(html: string, options?: {
    offerUrl?: string;
    hasTracking?: boolean;
    totalBytes?: number;
}): LocalPreflightScorecard;
