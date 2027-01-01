import { type ReadWords } from "../lib/image-order-args.js";
import { type OrderType } from "../lib/image-order-lines.js";
import type { ReadOptions } from "../lib/strict-options.js";
export interface KindAsk {
    type: string;
    name: string;
    count: number;
}
export interface KindChange {
    kinds?: KindAsk[];
    format?: string;
    withFormat: (format: string) => KindAsk[] | undefined | {
        error: string;
    };
    add: string[];
    drop: string[];
}
export interface NewAsk {
    picks: Record<string, unknown>;
    change?: KindChange;
    left?: string;
}
export declare const oneOf: (all: readonly string[]) => string;
export declare const LISTED_BY: Record<string, string>;
export declare const unnamed: (type: OrderType) => {
    error: string;
};
export declare function countedName(typed: string): {
    name: string;
    count: number;
};
export declare function readNew(values: Record<string, string>, { many, on }: Pick<ReadOptions, "many" | "on">, read: ReadWords, cwd: string): NewAsk | {
    error: string;
};
