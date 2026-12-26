import * as api from './landers-api.js';
export declare const swipePullSwitches: {
    'swipe-pull': string[];
};
export declare const swipePullHelp = "  exodus landers swipe-pull URL-OR-JOB --out FOLDER [--brand ID] [--product ID] [--brand-photos|--no-brand-photos] [--request-key KEY] [--timeout SECONDS] [--json]\n      Capture a public URL (free) or pull an existing capture job into a local reference kit without replacing existing files:\n      ref-desktop-*.jpg, ref-mobile-*.jpg, telemetry.json, tokens.json, copy.md, images.json, meta.json.";
export type SwipePullTile = {
    filename: string;
    url: string;
    size: number;
    sha256: string;
    contentType: string;
};
export type SwipePullImageEntry = {
    path: string;
    contentType: string;
    size: number;
    sha256: string;
    url?: string;
};
export type SwipePullPayload = {
    jobId: string;
    sessionId: string;
    pageId: string;
    versionId: string;
    sourceUrl: string;
    sourceHash: string;
    detectedProfile?: unknown;
    desktopTiles: SwipePullTile[];
    mobileTiles: SwipePullTile[];
    expectedDesktopTileCount?: number;
    expectedMobileTileCount?: number;
    telemetry: Record<string, unknown>;
    tokens: Record<string, unknown>;
    copyMarkdown: string;
    images: SwipePullImageEntry[];
    error?: string;
};
export type SwipePullResult = {
    outDir: string;
    captureJobId: string;
    sessionId: string;
    pageId: string;
    versionId: string;
    sourceUrl: string;
    sourceHash: string;
    desktopTiles: string[];
    mobileTiles: string[];
    files: string[];
};
export type SwipePullOptions = {
    outDir: string;
    brand?: string;
    productId?: string;
    omitBrandImages?: boolean;
    requestKey?: string;
    pollOpts?: api.FollowOptions;
    fetchPull?: (jobId: string) => Promise<SwipePullPayload>;
    fetchTile?: (url: string) => Promise<Uint8Array>;
};
export declare function isSwipePullUrl(target: string): boolean;
export declare function runSwipePull(target: string, options: SwipePullOptions): Promise<SwipePullResult>;
