import { type SwipeDeps } from "./video-swipe-files.js";
export declare const sources: string[];
export declare const guideFlags: string[];
declare const flags: {
    start: string[];
    feedback: string[];
    status: string[];
    price: string[];
    format: string[];
    approve: string[];
    save: string[];
    import: string[];
    tool: string[];
    pull: string[];
    finish: string[];
};
export type Verb = keyof typeof flags;
export declare function isSwipeVerb(word: string | undefined): word is Verb;
export declare function parse(op: Verb, args: readonly string[], deps: SwipeDeps): {
    words: string[];
    has: (key: string) => boolean;
    required: (key: string) => string;
    id: (key: string) => string;
    ids: (key: string) => string[];
    integer: (key: string, min: number, max?: number) => number;
    text: (key: string) => string;
};
export declare function parseInput(op: string, args: readonly string[], deps: SwipeDeps, allowed: readonly string[], count: number | undefined, toggles?: readonly string[], help?: string): {
    words: string[];
    has: (key: string) => boolean;
    required: (key: string) => string;
    id: (key: string) => string;
    ids: (key: string) => string[];
    integer: (key: string, min: number, max?: number) => number;
    text: (key: string) => string;
};
export type Input = ReturnType<typeof parse>;
export {};
