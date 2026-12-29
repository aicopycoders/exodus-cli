import { type DefaultTreeAdapterTypes } from 'parse5';
export declare function isIgnoredUploadPath(rawPath: string, isDirectory?: boolean): boolean;
export declare function isAllowedPageAssetPath(rawPath: string): boolean;
export declare function parseSrcsetUrls(srcset: string): string[];
export declare function extractCssRefs(css: string): string[];
export type ExtractedAssetRef = {
    ref: string;
    optional: boolean;
    sheetOffset?: number;
};
export declare function extractHtmlAssetRefs(html: string, visit?: (element: DefaultTreeAdapterTypes.Element) => void): ExtractedAssetRef[];
export type ResolvedAssetRef = {
    kind: 'external';
} | {
    kind: 'disallowed';
    path: string;
} | {
    kind: 'missing';
    path: string;
} | {
    kind: 'found';
    sourcePath: string;
    targetPath: string;
};
export declare function buildLowerPathIndex(paths: Iterable<string>): Map<string, string[]>;
export declare function resolvePackageAssetRef(fromFile: string, rawRef: string, available: ReadonlySet<string>, byLower: ReadonlyMap<string, readonly string[]>): ResolvedAssetRef;
export declare function appendFontLicenseAssets(resolved: Map<string, string>, byLower: ReadonlyMap<string, readonly string[]>): void;
export declare function portableFunnelLink(href: string, marker: string | undefined, routeTarget?: string): {
    hopId: string;
    fragment: string;
    routeId?: undefined;
    revision?: undefined;
} | {
    routeId: string;
    revision: number;
    hopId: string;
    fragment: string;
} | undefined;
export declare function hasPlaceholderImage(html: string): boolean;
export type PackageAssetPlan = {
    title: string;
    missingLinks: string[];
    placeholderImages: string[];
    removedMetadata: string[];
    markedHtml: string;
    markedCss: Map<string, string>;
    missingImages: string[];
    assets: Map<string, string>;
    missing: string[];
    disallowed: string[];
};
export declare function resolvePackageAssets(entryPath: string, entryHtml: string, available: ReadonlySet<string>, readCssText: (sourcePath: string) => Promise<string>): Promise<PackageAssetPlan>;
export declare function uploadMeta(get: (key: string) => string | undefined, inHead: boolean): string | {
    key: string;
    field: string;
    content: string;
    embed: boolean;
} | undefined;
export declare const privateApiPath: RegExp;
export declare function publicWebLink(value: string): boolean;
