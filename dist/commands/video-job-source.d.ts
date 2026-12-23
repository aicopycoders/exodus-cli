import { type VideoDeps } from "./video-job-deps.js";
export declare function validateVideoFileFlag(rawPath: string | undefined, statFile?: VideoDeps["statFile"]): {
    filePath: string;
    fileName: string;
    contentType: string;
    size: number;
} | {
    usage: string;
};
