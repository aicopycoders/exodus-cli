export declare function isIgnoredUploadPath(rawPath: string, isDirectory?: boolean): boolean;
export declare function isAllowedPageAssetPath(rawPath: string): boolean;
export declare function parseSrcsetUrls(srcset: string): string[];
export declare function extractCssRefs(css: string): string[];
export type ExtractedAssetRef = {
    ref: string;
    optional: boolean;
};
export declare function extractHtmlAssetRefs(html: string): ExtractedAssetRef[];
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
export type PackageAssetPlan = {
    assets: Map<string, string>;
    missing: string[];
    disallowed: string[];
};
export declare function resolvePackageAssets(entryPath: string, entryHtml: string, available: ReadonlySet<string>, readCssText: (sourcePath: string) => Promise<string>): Promise<PackageAssetPlan>;
