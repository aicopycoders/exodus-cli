import type { FlagOccurrence } from "./args.js";
export declare const LEVELS: readonly ["L1", "L2", "L3", "L4", "L5"];
export declare const PIECES: readonly ["transcript", "body", "headline", "hook"];
export declare const AWARENESS: readonly ["unaware", "problem-aware", "solution-aware", "product-aware", "most-aware"];
export declare const TEXT_MAX = 1000;
export type SwipeKind = "text" | "image" | "whole";
type Piece = (typeof PIECES)[number];
interface ReadText {
    readText: (file: string) => string;
}
export interface FlowResult {
    code: number;
    lines: string[];
    usage?: true;
}
export type AdSource = {
    kind: "id";
    swipeAdId: string;
} | {
    kind: "top";
    topAd: string;
} | {
    kind: "paste";
    fields: Record<string, string>;
    image?: string;
};
export interface TextAsk {
    field?: Piece | "all";
    fields?: Piece[];
    persona?: string;
    mechanism?: string;
    awareness?: string;
    direction?: string;
    includeBrandContext?: false;
}
export interface ImageAsk {
    persona?: string;
    mechanism?: string;
    person?: string;
    style?: string;
    direction?: string;
    aspectRatio?: string;
    referenceImageIds?: string[];
    model?: string;
    includeBrandContext?: false;
}
export interface OrderAsk {
    out?: string;
    name?: string;
    request?: string;
    price: boolean;
    yes: boolean;
}
export interface SwipePlan {
    kind: SwipeKind;
    source: AdSource;
    levels: {
        level: string;
        count: number;
    }[];
    text?: TextAsk;
    image?: ImageAsk;
    order: OrderAsk;
    wait: boolean;
    json: boolean;
    timeoutMs: number;
}
export declare const VALUE_FLAGS: Set<string>;
export declare const ALSO_CALLED: Record<string, string>;
export declare function spelledOut(flags: Flags): Flags | string;
export declare const usage: (line: string) => FlowResult;
export declare function parseLevels(raw: string): {
    level: string;
    count: number;
}[] | string;
export declare const NEEDS_BRAND_INFO = "--mechanism needs your brand info, which --no-brand-info turns off. Leave one of them out.";
export declare const isLink: (ad: string) => boolean;
export declare const ONE_AD = "Name one ad: an id, --top-ad, or a pasted ad, not more than one.";
export declare const adsNamed: (ids: readonly string[], typed: readonly FlagOccurrence[]) => string[];
export declare function planSource(named: string[], flags: Record<string, string | boolean>, deps: ReadText): AdSource | {
    error: string;
};
type Flags = Record<string, string | boolean>;
export declare function planImage(kind: "image" | "whole", flags: Flags, deps: ReadText): ImageAsk | {
    error: string;
};
export declare function orderOfSeveral(ads: readonly string[], flags: Flags, typed: readonly FlagOccurrence[]): string[] | FlowResult;
export declare function planSwipe(kind: SwipeKind, ids: string[], flags: Flags, deps: ReadText, typed?: readonly FlagOccurrence[]): SwipePlan | FlowResult;
export declare function waitOf(flags: Flags): number | {
    error: string;
};
export {};
