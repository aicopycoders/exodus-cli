type CopyReceipt = {
    requestKey: string;
    sourcePageId: string;
    sourceVersionId: string;
    sessionId: string;
    pageId: string;
    versionId: string;
};
export declare function copyLibraryVersion(pageId: string, versionId: string, requestKey: string, name?: string): Promise<CopyReceipt>;
export {};
