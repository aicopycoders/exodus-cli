import { type Ffmpeg } from "../lib/ffmpeg.js";
import type { FlowResult, VideoDeps } from "./video-job-deps.js";
import { MEGA_SWIPE_PATH } from "./video-mega-swipe-input.js";
import { MEGA_SWIPE_USAGE } from "./video-mega-swipe-usage.js";
import { type SwipeScope } from "./video-mega-swipe-wait.js";
export { MEGA_SWIPE_PATH, MEGA_SWIPE_USAGE };
export declare const CLAUDE_CODE_ONLY = "Swiping works in Claude Code only.";
export type MegaSwipeDeps = Pick<VideoDeps, "get" | "post" | "readFile" | "readFileBytes" | "statFile" | "uploadBytes" | "downloadToFile" | "mkdirp" | "writeFile" | "sleep" | "now"> & SwipeScope & {
    env: Readonly<Record<string, string | undefined>>;
    readText: (file: string) => string;
    outputDir: (slug?: string) => string;
    newId: () => string;
    dashboardUrl: () => string;
    openBrowser: (link: string) => boolean;
    findFfmpeg: () => Ffmpeg;
    decodeFault: (program: string, film: string) => string | null;
};
export declare function megaSwipeCommand(args: readonly string[], deps: MegaSwipeDeps, localBrand?: string): Promise<FlowResult>;
export declare function runMegaSwipeCommand(args: readonly string[], deps: Omit<MegaSwipeDeps, "env" | "readText" | "outputDir" | "newId" | "dashboardUrl" | "openBrowser" | "findFfmpeg" | "decodeFault">): Promise<void>;
