import type { VideoDeps } from "./video-job-deps.js";
export declare const limits: Record<string, [number, number]>;
export declare const planForm: string;
export declare const readyUsage: string;
type Timed = {
    start: number;
    end: number;
    words: string;
};
type Copy = {
    lines: Timed[];
    cards: Timed[];
};
type Input = {
    copy?: Copy;
    silent?: boolean;
    script?: string;
    plan?: string;
    facts?: string;
    model?: string;
    song?: boolean;
    starts?: number[];
};
export declare function checkReady(input: Input): {
    code: number;
    checked: string[];
    problems: string[];
};
export declare function ready(args: string[], post?: VideoDeps["post"]): Promise<{
    code: number;
    lines: string[];
}>;
export {};
