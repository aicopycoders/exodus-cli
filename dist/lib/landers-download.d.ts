export declare function savedVersion(pageId: string, requested?: string): Promise<string>;
export declare function downloadPage(workspaceId: string, pageId: string, versionId: string, folder: string): Promise<{
    pageId: string;
    versionId: string;
    file: string;
}>;
