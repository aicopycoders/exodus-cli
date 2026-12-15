export declare function uploadPage(selected: string, entry?: string, brand?: string): Promise<{
    jobId: string;
    status: "queued" | "running" | "failed" | "cancelled" | "done";
    pageId: string;
    versionId: string;
}>;
