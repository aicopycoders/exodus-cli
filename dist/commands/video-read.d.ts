import type { VideoDeps } from "./video-job-deps.js";
import { ready } from "./video-ready.js";
export declare const readUsage = "  exodus video read (<file> | <link> | --top-ad <id>) [--out <folder>] [--listen] [--json]\n    Make timed pictures and measure cuts and sound locally. Use an MP4, MOV or ad link up to 3 minutes long.\n    Words and optional voice, music and effects use your own keys.\n    Skip paid listening if captions show every word or nobody speaks. Otherwise show the price separately before the two yeses and ask first. Wait for a yes, then get the words before opening the sheet.\n    Repeat the same command with --quote <id>. Keep the output folder to reuse saved words.\n    Use --json with the original brand and key to read encrypted sound results.";
type Deps = Partial<Pick<VideoDeps, "get" | "post">>;
export declare function videoRead(args: string[], deps?: Deps): Promise<{
    code: number;
    lines: string[];
}>;
export declare const freeUsage: string;
export declare const freeVideo: {
    read: typeof videoRead;
    ready: typeof ready;
};
export {};
