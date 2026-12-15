import type { ApiResponse } from "../lib/client.js";
export declare const CLOSENESS_LEVELS: readonly ["mirror", "close", "retold", "same-bones", "same-idea", "rewrite"];
export declare const CLOSENESS_FAULT = "For a new swipe use --closeness mirror or --closeness rewrite. In --swipe-file use {\"closeness\":{\"levelId\":\"rewrite\"}}. Existing close, retold, same-bones and same-idea requests still work.";
export declare function closenessFault(value: unknown): string | null;
export declare const BREAKDOWNS_PATH = "/api/v2/video/breakdowns";
export declare const BREAKDOWN_POLL_MS = 10000;
export declare const BREAKDOWN_WAIT_MS: number;
export interface AdLinkDeps {
    get: (path: string) => Promise<ApiResponse<unknown>>;
    post: (path: string, body: unknown) => Promise<ApiResponse<unknown>>;
    sleep: (ms: number) => Promise<void>;
    now: () => number;
    say: (line: string) => void;
    onStop: (line: string | null) => void;
}
export type AdRef = {
    kind: "ref";
    ref: string;
} | {
    kind: "stop";
    lines: string[];
};
export declare const NO_SCHEME = "--ad-link takes their ad's whole link, with https:// at its start.";
export declare const NOT_A_LINK = "--ad-link does not read as a link: give their ad's whole link, with https:// at its start.";
export declare function adLinkOf(value: string): {
    link: string;
} | {
    id: string;
} | {
    bad: string;
};
export declare function adLinkDeps(deps: Pick<AdLinkDeps, "get" | "post"> & Partial<Pick<AdLinkDeps, "sleep" | "now" | "say" | "onStop">>): AdLinkDeps;
export declare function shellWord(word: string): string;
export declare function swipeFileFault(swipe: unknown): string | null;
type BreakdownRow = {
    status: string;
    error: string | null;
    steps: Array<{
        id: string;
        label: string;
        status: string;
    }>;
    spentUsd: number | null;
    reused: boolean;
    costIsEstimate: boolean;
};
export declare function breakdownPriceLine(row: Pick<BreakdownRow, "spentUsd" | "reused" | "costIsEstimate">, made: boolean): string;
export declare function failedBreakdownSpentLine(row: Pick<BreakdownRow, "spentUsd" | "costIsEstimate">, made: boolean): string;
export declare function adLinkRef(link: string, make: boolean, withMake: string, deps: AdLinkDeps, errorLine: (res: ApiResponse<unknown>) => string): Promise<AdRef>;
export {};
