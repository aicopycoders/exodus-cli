import type { VideoDeps } from "./video-job-deps.js";
import { type Parsed } from "./video-job-edit.js";
export declare const MEGA_SWIPE_PATH = "/api/v2/video/mega-swipe";
export declare function wordsOf(p: Parsed, name: string, readText: (file: string) => string): {
    words?: string;
} | {
    fault: string;
};
export type Fault = {
    fault: string;
    usage?: boolean;
};
interface StartTexts {
    buyer?: string;
    mechanism?: string;
    castRequest?: string;
    exclude?: string[];
}
export declare function startTexts(p: Parsed, readText: (file: string) => string): StartTexts | Fault;
export declare function linkAd(value: string): {
    from: "link";
    url: string;
} | Fault;
export declare function sendFile(value: string | undefined, deps: Pick<VideoDeps, "post" | "readFileBytes" | "statFile" | "uploadBytes">): Promise<{
    from: "file";
    storageId: string;
    receiptId: string;
    fileName: string;
} | Fault>;
export {};
