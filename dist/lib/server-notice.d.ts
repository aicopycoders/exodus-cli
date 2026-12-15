export declare function enableServerNotice(options?: {
    readOnly: boolean;
}): void;
export declare function resetServerNoticeForTest(): void;
export declare function serverName(apiUrl: string): string;
export declare function serverNoticeLine(apiUrl: string, lastHost: string | undefined): string | null;
export declare function noteServer(apiUrl: string, write?: (line: string) => void): void;
