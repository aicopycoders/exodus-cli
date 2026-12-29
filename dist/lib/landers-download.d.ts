export declare function savedVersion(pageId: string, requested?: string): Promise<string>;
export declare function savedVersionInfo(pageId: string, requested?: string): Promise<{
    id: string;
    parentPageId: string | undefined;
}>;
export declare function downloadPage(workspaceId: string, pageId: string, versionId: string, folder: string): Promise<{
    pageId: string;
    versionId: string;
    file: string;
}>;
