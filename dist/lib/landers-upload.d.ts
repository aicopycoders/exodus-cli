export { isIgnoredUploadPath, isAllowedPageAssetPath, parseSrcsetUrls } from './landers-upload-assets.js';
export declare function landerVersionDashboardUrl(pageId: string, versionId: string): string;
export declare function packetFor(selected: string, requested?: string): Promise<{
    bytes: ArrayBuffer;
    report: {
        removedMetadata?: string[] | undefined;
        page: string;
        files: string[];
        leftOut: string[];
        missing: string[];
        missingImages: string[];
        missingStylesheets: string[];
        missingLinks: string[];
        placeholderImages: string[];
    };
    intent: {
        name: string;
        format: "folder" | "html" | "zip";
        entryPath: string;
        size: number;
        sha256: string;
    };
}>;
export type UploadPageOptions = {
    allowMissing?: boolean;
    wait?: boolean;
    timeoutMs?: number;
    requestKey?: string;
    pageId?: string;
    expectedVersionId?: string;
    name?: string;
    productId?: string;
    personaId?: string;
    mechanismId?: string;
    templateId?: string;
    variationOf?: string;
    sourceUrl?: string;
    sourceCaptureJobId?: string;
};
export declare function uploadPage(selected: string, entry?: string, brand?: string, opts?: UploadPageOptions): Promise<{
    pageId?: string | undefined;
    leftOut: number;
    jobId: string;
    status: "queued";
    requestKey: string;
    sha256: string;
    waited: false;
    removedMetadata?: string[] | undefined;
    draft?: true | undefined;
} | {
    leftOut: number;
    jobId: string;
    status: "queued" | "running" | "done" | "failed" | "cancelled";
    pageId: string;
    versionId: string;
    dashboardUrl: string;
    parentPageId?: string | undefined;
    removedMetadata?: string[] | undefined;
    draft?: true | undefined;
}>;
export declare function runUploadCommand(arg0: string | undefined, flags: Record<string, string | boolean>, orderKey: (flags: Record<string, string | boolean>) => string): Promise<string>;
