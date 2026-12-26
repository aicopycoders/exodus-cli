export { isIgnoredUploadPath, isAllowedPageAssetPath, parseSrcsetUrls } from './landers-upload-assets.js';
export declare function landerVersionDashboardUrl(pageId: string, versionId: string): string;
export declare function packetFor(selected: string, requested?: string): Promise<{
    bytes: ArrayBuffer;
    intent: {
        name: string;
        format: "folder" | "html" | "zip";
        entryPath: string;
        size: number;
        sha256: string;
    };
}>;
export type UploadPageOptions = {
    wait?: boolean;
    timeoutMs?: number;
    requestKey?: string;
    pageId?: string;
    expectedVersionId?: string;
    name?: string;
    productId?: string;
    sourceUrl?: string;
    sourceCaptureJobId?: string;
};
export declare function uploadPage(selected: string, entry?: string, brand?: string, opts?: UploadPageOptions): Promise<{
    pageId?: string | undefined;
    jobId: string;
    status: "queued";
    requestKey: string;
    sha256: string;
    waited: false;
    versionId?: undefined;
    dashboardUrl?: undefined;
} | {
    jobId: string;
    status: "queued" | "running" | "failed" | "cancelled" | "done";
    pageId: string;
    versionId: string;
    dashboardUrl: string;
}>;
export declare function runUploadCommand(arg0: string | undefined, flags: Record<string, string | boolean>, orderKey: (flags: Record<string, string | boolean>) => string): Promise<string>;
