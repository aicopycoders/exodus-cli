import { type CliAdInFrontSpec } from './landers-ad-in-front.js';
export type CliCroAuditCategory = 'links' | 'media' | 'mobile' | 'speed' | 'render' | 'hygiene';
export type CliCroAuditStatus = 'pass' | 'warn' | 'fail';
export type CliCroAuditImpact = 'high' | 'medium' | 'low';
export type CliCroAuditCheck = {
    id: string;
    category: CliCroAuditCategory | string;
    title: string;
    status: CliCroAuditStatus;
    detail: string;
    impact: CliCroAuditImpact | string;
    aiFixPrompt?: string;
};
export type CliCroAuditReport = {
    score: number;
    grade: 'A' | 'B' | 'C' | 'D' | string;
    summary: string;
    metrics: {
        htmlKb: number;
        imageCount: number;
        brokenImageCount: number;
        videoCount?: number;
        mediaOverlapRiskCount?: number;
        linkCount?: number;
        brokenLinkCount?: number;
        ctaCount?: number;
        hasViewport: boolean;
        blockingHeadScripts?: number;
        inlineFontKb?: number;
    };
    checks: CliCroAuditCheck[];
};
export type CliAdCongruenceReport = {
    applicable: boolean;
    score: number;
    grade: 'A' | 'B' | 'C' | 'D';
    headlineMatch: boolean;
    openingMatch: boolean;
    visualMatch: boolean;
    matchedTerms: string[];
    missedTerms: string[];
    summary: string;
};
export declare const auditSwitches: {
    audit: string[];
};
export declare const auditHelp = "  exodus landers audit --file PATH.html [--ad-hook TEXT] [--ad-angle TEXT] [--ad-format static|video|ugc] [--json]\n      Run a free, offline Page Health & Speed check on a local HTML file (plus an Ad-to-Page Congruence score when --ad-hook/--ad-angle is passed).";
export declare function auditLocalHtml(html: string, preview?: {
    plannedButton: boolean;
}): CliCroAuditReport;
export declare function scoreCliAdCongruence(ad: CliAdInFrontSpec | null | undefined, html: string): CliAdCongruenceReport;
export declare function formatCroAuditReport(pageId: string, versionId: string, report: CliCroAuditReport, adCongruence?: CliAdCongruenceReport | null, adInFront?: CliAdInFrontSpec | null): string;
export declare function auditCommand(pageId: string | undefined, flags: Record<string, string | boolean>): Promise<string>;
