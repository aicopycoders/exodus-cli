import { type CliCroAuditReport } from './landers-audit.js';
import { DOWNLOAD_IMAGE_MAX_EDGE } from './landers-image-probe.js';
import { type LocalPreflightScorecard } from './landers-preflight-local.js';
import { computeTileSlices, DESKTOP_TILE_HEIGHT, DESKTOP_TILE_WIDTH, encodeAssetUrlPath, PHONE_TILE_HEIGHT, PHONE_TILE_WIDTH, safeDecodeRequestPath, TABLET_TILE_HEIGHT, TABLET_TILE_WIDTH, type PreviewCheckBrowserResult, type RenderedTileInfo, type TileSliceRect } from './landers-preview-browser.js';
import { previewAssetPathLocal, projectPreviewLocal, type LocalPreviewProjection, type PreviewSanitizerWarnings } from './landers-preview-policy.js';
export { computeTileSlices, DESKTOP_TILE_HEIGHT, DESKTOP_TILE_WIDTH, DOWNLOAD_IMAGE_MAX_EDGE, encodeAssetUrlPath, PHONE_TILE_HEIGHT, PHONE_TILE_WIDTH, previewAssetPathLocal, projectPreviewLocal, safeDecodeRequestPath, TABLET_TILE_HEIGHT, TABLET_TILE_WIDTH, type LocalPreviewProjection, type PreviewCheckBrowserResult, type PreviewSanitizerWarnings, type RenderedTileInfo, type TileSliceRect, };
export declare const previewCheckSwitches: {
    'preview-check': string[];
};
export declare const previewCheckHelp = "  exodus landers preview-check FOLDER-OR-HTML [--entry PAGE.html] [--ref REF-FOLDER] [--out DIR] [--writer-mode TEXT] [--no-browser] [--json]\n      Run Exodus preview sanitizer parity checks, local Chromium desktop (1280x1500 tiles) + tablet (768x1400 tiles) + phone (390x1400 tiles),\n      overlap, overflow & broken-image checks, height-paired reference comparison, offline Page Check, and run-record.json\n      without touching index.html.";
export type PreviewCheckVerdict = 'PASS' | 'not looked at' | 'needs fixes';
export type RefHeightPair = {
    index: number;
    yStart: number;
    yEnd: number;
    pageTile: string | null;
    refTile: string | null;
};
export type PreviewCheckRefComparison = {
    refDir: string;
    desktopRefs: string[];
    mobileRefs: string[];
    desktopPairs: RefHeightPair[];
    mobilePairs: RefHeightPair[];
};
export type PreviewCheckResult = {
    passed: boolean;
    verdict: PreviewCheckVerdict;
    folder: string;
    entryPath: string;
    outDir: string;
    originalUntouched: true;
    runRecordPath: string;
    warnings: PreviewSanitizerWarnings;
    stylesIncomplete: boolean;
    browser: PreviewCheckBrowserResult;
    preflight: LocalPreflightScorecard;
    audit: Pick<CliCroAuditReport, 'score' | 'grade' | 'summary' | 'metrics'> & {
        failedChecks: string[];
        warnChecks: string[];
    };
    refComparison?: PreviewCheckRefComparison;
};
export declare function computePreviewVerdict(projected: LocalPreviewProjection, browser: PreviewCheckBrowserResult, failedChecks: readonly string[]): {
    passed: boolean;
    verdict: PreviewCheckVerdict;
};
export declare function runPreviewCheck(target: string, options?: {
    entry?: string;
    refDir?: string;
    outDir?: string;
    writerMode?: string;
    skipBrowser?: boolean;
    renderBrowser?: (folder: string, entryPath: string, sanitizedHtml: string, outDir: string) => Promise<PreviewCheckBrowserResult>;
}): Promise<PreviewCheckResult>;
