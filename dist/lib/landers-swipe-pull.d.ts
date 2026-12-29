import * as api from './landers-api.js';
export declare const swipePullSwitches: {
    'swipe-pull': string[];
};
export declare const swipePullHelp = "  exodus landers swipe-pull LINK-OR-ID --out FOLDER [--brand ID] [--brand-photos|--no-brand-photos] [--request-key KEY] [--timeout SECONDS] [--json]\n      [--product ID_OR_NAME] [--persona ID_OR_NAME|none] [--mechanism ID_OR_NAME|none]\n      Use an ID or an exact name (case-insensitive). List choices with exodus landers brand-options.\n      Choose with flags or JSON, not both. Omit flags for the usual defaults.\n      Capture a public link (free) or pull an existing capture into a local reference kit without replacing existing files:\n      ref-desktop-*.jpg, ref-mobile-*.jpg, telemetry.json, tokens.json, copy.md, images.json, meta.json.";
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
    persona?: string;
    mechanism?: string;
    omitBrandImages?: boolean;
    requestKey?: string;
    pollOpts?: api.FollowOptions;
    fetchPull?: (jobId: string) => Promise<SwipePullPayload>;
    fetchTile?: (url: string) => Promise<Uint8Array>;
};
export declare function isSwipePullUrl(target: string): boolean;
export declare function runSwipePull(target: string, options: SwipePullOptions): Promise<SwipePullResult>;
