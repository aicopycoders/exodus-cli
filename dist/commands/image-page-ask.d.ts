import type { ReadWords } from "../lib/image-order-args.js";
import { type OptionRules, type ReadOptions } from "../lib/strict-options.js";
import { type AdSource } from "../lib/swipe-ask.js";
import { type Goal, type Step } from "./image-page-lines.js";
import { type KindChange } from "./image-page-new.js";
export declare const HELP = "exodus image page --help";
export declare const NO_ID = "Name the page by its id: the last part of its link, or from exodus image page list.";
export declare const tooMany: (word: string) => string;
declare const ONLY: {
    readonly swipe: readonly ["top-ad", "image", "levels", "refs", "brand-info", "no-brand-info"];
    readonly new: readonly ["script", "ad", "type", "format", "count", "make", "add", "drop", "phone", "realistic", "no-realistic"];
};
type PicksGoal = keyof typeof ONLY;
export interface Only {
    goal: PicksGoal;
    option: string;
}
export declare const notFor: (page: Goal, { goal, option }: Only) => string;
export interface PicksAsk {
    words: string[];
    picks: Record<string, unknown>;
    ad?: AdSource;
    change?: KindChange;
    left?: string;
    only?: Only;
    preset?: string;
}
type Read = ReadWords & {
    cwd: string;
};
export declare function readPicks(args: readonly string[], before: number, read: Read, goal?: PicksGoal): PicksAsk | {
    error: string;
};
export declare function readWords(args: readonly string[], most: number, takes?: Partial<Pick<OptionRules, "takes" | "switches" | "alsoCalled">>): ReadOptions | {
    error: string;
};
export declare function readOpen(args: readonly string[]): {
    id: string | undefined;
    open: {
        step: Step;
        picture?: number;
    };
} | {
    error: string;
};
export {};
