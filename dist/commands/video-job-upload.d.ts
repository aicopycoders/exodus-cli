import type { ApiResponse } from "../lib/client.js";
import { type AdLinkDeps, type AdRef } from "./video-job-ad.js";
import { type VideoDeps } from "./video-job-deps.js";
export declare const MAX_VIDEO_FILE_BYTES: number;
export declare const VIDEO_MIME_BY_EXT: Readonly<Record<string, string>>;
export declare function looksLikeVideoFile(bytes: Uint8Array): boolean;
export interface DownloadedVideo {
    bytes: Uint8Array;
    contentType: string;
    fileName: string;
}
export interface SourceDeps extends AdLinkDeps {
    statFile: VideoDeps["statFile"];
    readFileBytes: VideoDeps["readFileBytes"];
    uploadBytes: VideoDeps["uploadBytes"];
    downloadVideo: (url: string, fallbackStem: string) => Promise<DownloadedVideo>;
}
export declare const isRecord: (value: unknown) => value is Record<string, unknown>;
export declare function safeNonEmpty(value: unknown): string | null;
export declare function defaultDownloadVideo(url: string, fallbackStem: string): Promise<DownloadedVideo>;
export declare function waitForBreakdown(id: string, deps: AdLinkDeps, errorLine: (res: ApiResponse<unknown>) => string, made: boolean, resumeText: (id: string) => string): Promise<AdRef>;
export declare const uploadResumeText: (id: string) => string;
export declare const sameCommandResumeText: (id: string) => string;
export declare function uploadBytesAndRead(video: DownloadedVideo, deps: SourceDeps, errorLine: (res: ApiResponse<unknown>) => string): Promise<AdRef>;
