export declare function pinFormatRequest(uuid: string, digest: string): Promise<void>;
export declare function pinDownloadRequest(scope: string, replace?: {
    previous: string;
    next: string;
}): Promise<string>;
