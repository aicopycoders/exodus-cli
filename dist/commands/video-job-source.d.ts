import type { ApiResponse } from "../lib/client.js";
import { type VideoDeps } from "./video-job-deps.js";
import { type Parsed } from "./video-job-edit.js";
import { MAX_VIDEO_FILE_BYTES, defaultDownloadVideo, type DownloadedVideo, type SourceDeps } from "./video-job-upload.js";
export type { DownloadedVideo, SourceDeps };
export { MAX_VIDEO_FILE_BYTES, defaultDownloadVideo };
export type LiveSourceFlag = "top-ad" | "competitor-ad" | "video-file";
export type ResolvedSource = {
    kind: "ref";
    source: "link" | "ad-library" | "upload";
    ref: string;
    rewriteFlag: "--ad-link" | "--ad-library" | "--upload";
} | {
    kind: "stop";
    lines: string[];
};
export type PrepSourceOutcome = {
    kind: "none";
} | {
    kind: "usage";
    line: string;
} | {
    kind: "api-error";
    res: ApiResponse<unknown>;
} | {
    kind: "stop";
    lines: string[];
} | {
    kind: "ref";
    source: "link" | "ad-library" | "upload";
    ref: string;
    fromFlag: LiveSourceFlag;
    rewriteFlag: "--ad-link" | "--ad-library" | "--upload";
};
export declare function validateVideoFileFlag(rawPath: string | undefined, statFile?: VideoDeps["statFile"]): {
    filePath: string;
    fileName: string;
    contentType: string;
    size: number;
} | {
    usage: string;
};
export declare function validateSourceIdFlag(flag: "top-ad" | "competitor-ad", raw: string | undefined): {
    id: string;
} | {
    usage: string;
};
export declare function replaceSourceFlag(args: readonly string[], fromFlag: string, fromVal: string, toFlag: string, newVal: string): string[];
export declare function resolveVideoFileSource(fileInfo: {
    filePath: string;
    fileName: string;
    contentType: string;
    size: number;
}, make: boolean, withMake: string, deps: SourceDeps, errorLine: (res: ApiResponse<unknown>) => string): Promise<ResolvedSource>;
export declare function resolveCompetitorAdSource(swipeAdId: string, make: boolean, withMake: string, deps: SourceDeps, errorLine: (res: ApiResponse<unknown>) => string): Promise<ResolvedSource>;
export declare function resolveTopAdSource(topAdId: string, make: boolean, withMake: string, deps: SourceDeps, errorLine: (res: ApiResponse<unknown>) => string): Promise<ResolvedSource>;
export declare function resolvePrepSource(p: Parsed, hasQuote: boolean, withMake: string, jobPath: string, deps: Pick<VideoDeps, "get" | "post"> & Partial<SourceDeps>, errorLine: (res: ApiResponse<unknown>) => string): Promise<PrepSourceOutcome>;
