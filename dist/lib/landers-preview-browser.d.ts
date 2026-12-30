export declare const DESKTOP_TILE_WIDTH = 1280;
export declare const DESKTOP_TILE_HEIGHT = 1500;
export declare const TABLET_TILE_WIDTH = 768;
export declare const TABLET_TILE_HEIGHT = 1400;
export declare const PHONE_TILE_WIDTH = 390;
export declare const PHONE_TILE_HEIGHT = 1400;
export type TileSliceRect = {
    x: number;
    y: number;
    width: number;
    height: number;
    index: number;
};
export type RenderedTileInfo = {
    path: string;
    index: number;
    yStart: number;
    yEnd: number;
    width: number;
    height: number;
};
export type PreviewCheckBrowserResult = {
    rendered: boolean;
    overlap?: {
        checked: boolean;
        issues: string[];
    };
    browserSource?: string;
    installHint?: string;
    error?: string;
    desktopHeightPx?: number;
    tabletHeightPx?: number;
    mobileHeightPx?: number;
    desktopScreenshot?: string;
    tabletScreenshot?: string;
    mobileScreenshot?: string;
    desktopTiles: RenderedTileInfo[];
    tabletTiles?: RenderedTileInfo[];
    mobileTiles: RenderedTileInfo[];
    brokenImages: string[];
    tabletOverflowPx?: number | null;
    mobileOverflowPx: number | null;
    flattenedStickyCount?: number;
};
interface PwPage {
    goto(url: string, opts: {
        waitUntil: 'load';
        timeout: number;
    }): Promise<unknown>;
    evaluate<R>(fn: string): Promise<R>;
    screenshot(opts: {
        path: string;
        type?: 'png' | 'jpeg';
        quality?: number;
        fullPage: boolean;
        clip?: {
            x: number;
            y: number;
            width: number;
            height: number;
        };
    }): Promise<Buffer>;
}
export declare function computeTileSlices(totalHeight: number, width: number, sliceHeight: number): TileSliceRect[];
export declare function safeDecodeRequestPath(rawUrl: string): string;
export declare function encodeAssetUrlPath(relPath: string): string;
export declare function missingBrowserInstallCommand(): string;
export declare const FLATTEN_STICKY_SCRIPT = "(() => {\n  let count = 0;\n  for (const el of document.querySelectorAll('*')) {\n    const pos = getComputedStyle(el).position;\n    if (pos === 'fixed' || pos === 'sticky') {\n      el.style.setProperty('position', 'static', 'important');\n      count++;\n    }\n  }\n  return count;\n})()";
export declare function captureViewportMetricsAndTiles(page: PwPage, opts: {
    url: string;
    outDir: string;
    prefix: 'desktop' | 'tablet' | 'phone';
    width: number;
    minHeight: number;
    tileHeight: number;
    measureOverflow: boolean;
    fullScreenshotName: string;
    clipFullScreenshot?: boolean;
}): Promise<{
    height: number;
    broken: string[];
    overflow: number | null;
    flattenedCount: number;
    overlaps: string[];
    overlapChecked: boolean;
    tiles: RenderedTileInfo[];
    fullScreenshot?: string;
}>;
export declare function renderPreviewWithPlaywright(folder: string, entryPath: string, sanitizedHtml: string, outDir: string): Promise<PreviewCheckBrowserResult>;
export {};
