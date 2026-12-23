export interface FilmView {
    jobId: string;
    state: "filming" | "cutting" | "first-clip" | "done" | "waiting" | "stopped";
    waits: {
        for: "clip";
        clips: string[];
    } | {
        for: "cut" | "bill";
    } | null;
    without: string[];
    say: string | null;
    clips: {
        id: string;
        seconds: number;
        state: "filmed" | "filming" | "failed" | "todo";
    }[];
    cutIsOld: boolean;
    spent: {
        usedCents: number;
        maxCents: number;
        isMost: boolean;
        fake: boolean;
    };
}
export interface FilmQuote {
    id: string;
    maxCents: number;
    fake: boolean;
}
export interface Buys {
    what: "first-clip" | "all" | "rest" | "again" | "cut";
    clips: string[];
    of: number;
}
export type CommandOf = (verb: string, flags?: readonly (readonly [string, string])[]) => string;
export declare const isFilming: (film: FilmView | undefined) => boolean;
export declare function filmMoney({ spent }: FilmView): string;
export declare function filmLines(film: FilmView, command: CommandOf): string[];
export declare function filmPrice(quote: FilmQuote, buys: Buys, command: CommandOf): string[];
