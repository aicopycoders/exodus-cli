import { type ApiResponse } from "../lib/client.js";
export interface FlowResult {
    code: number;
    lines: string[];
    usage?: true;
}
export declare function checkDownloadSize(received: number, headers: Pick<Headers, "get">): void;
interface RequestOptions {
    signal?: AbortSignal;
    activeBrandOverride?: string;
    expectedWorkspaceId?: string;
}
export interface VideoDeps {
    get: (path: string, options?: RequestOptions) => Promise<ApiResponse<unknown>>;
    post: (path: string, body: unknown, options?: RequestOptions) => Promise<ApiResponse<unknown>>;
    mkdirp: (dir: string) => void;
    writeFile: (filePath: string, text: string) => void;
    downloadToFile: (url: string, filePath: string) => Promise<void>;
    piecesOnly?: true;
    readFile: (filePath: string) => string;
    readFileBytes: (filePath: string) => Uint8Array;
    statFile: (filePath: string) => {
        size: number;
        mtimeMs?: number;
    } | null;
    uploadBytes: (uploadUrl: string, contentType: string, bytes: Uint8Array) => Promise<{
        ok: boolean;
        status: number;
        storageId?: string;
        body?: string;
    }>;
    probeDurationSec: (filePath: string) => number | null;
    sleep: (ms: number) => Promise<void>;
    now: () => number;
    dashboardUrl: string;
    cutScriptOf?: () => string | null;
}
export declare const defaultDeps: VideoDeps;
export {};
