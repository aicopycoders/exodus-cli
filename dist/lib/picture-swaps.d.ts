export declare const SWAPPABLE: readonly ["dog", "text", "product", "person"];
export type Swappable = (typeof SWAPPABLE)[number];
export declare const SWAP_MAX = 500;
export declare const MAX_SWAPS = 10;
export interface SwapAsk {
    what: Swappable;
    to?: string;
    pictured?: boolean;
}
export declare const OLD_AND_NEW = "\"old words => new words\"";
export declare function swapProblem(swaps: readonly SwapAsk[]): string | null;
