export declare function postBuild<T>(path: string, order: object, options?: {
    activeBrandOverride?: string;
}): Promise<import("./client.js").ApiResponse<T>>;
