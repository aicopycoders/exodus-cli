import { type OrderType } from "./image-order-lines.js";
import { type ReadOptions } from "./strict-options.js";
export interface KindAsk {
    type: OrderType;
    count?: number;
    formats: string[];
    realistic: boolean;
}
export interface OrderChoices {
    direction?: string;
    aspects: string[];
    style?: string;
    person?: string;
    persona?: string;
    mechanism?: string;
    model?: string;
    name?: string;
    out?: string;
    phone?: string;
    request?: string;
    wait: boolean;
    timeoutMs: number;
    price: boolean;
    yes: boolean;
}
export interface ScriptWords {
    copy: string;
    file?: string;
    left?: string;
}
export interface ImageAsk extends KindAsk, OrderChoices, Partial<ScriptWords> {
}
export interface ReadWords {
    readText: (file: string) => string;
    readStdin: () => string;
}
export declare const swipeOnly: ({ values, on }: Pick<ReadOptions, "values" | "on">) => string | null;
export declare const NO_COPY: Record<OrderType, string>;
export declare function waiting(values: Record<string, string>, on: Set<string>): {
    wait: boolean;
    timeoutMs: number;
    out?: string;
} | {
    error: string;
};
export declare const listOf: (typed?: string) => string[];
export declare function wordsOf(flag: "script" | "ad" | "input", value: string, read: ReadWords): ScriptWords | {
    error: string;
};
type Typed = Pick<ReadOptions, "values" | "on">;
export declare const ONLY_AN_IDEA = "Pictures are made from finished copy. You only have an idea, so write the copy first: exodus genesis run --brief \"<your idea>\". Then run image on what it wrote.";
export declare function readOrder(args: readonly string[]): ReadOptions | {
    error: string;
};
export declare function scriptOf({ values }: Pick<Typed, "values">, read: ReadWords): ScriptWords | undefined | {
    error: string;
};
export declare const typeOf: ({ type, script }: Record<string, string>, said?: ScriptWords) => OrderType;
export declare function kindOf(type: OrderType, { values, on }: Typed): KindAsk | {
    error: string;
};
export declare function choicesOf({ values, on }: Typed, read: ReadWords): OrderChoices | {
    error: string;
};
export declare const isWritten: (type: OrderType) => type is "native" | "copy-derived";
export declare const NO_PHOTO = "--phone is for native and copy-derived pictures, and this order has none. Leave it out, or pick a camera look with --style.";
export declare const NO_DIRECTION: string;
export declare function readAsk(args: readonly string[], read: ReadWords): ImageAsk | {
    error: string;
};
export declare function readResultAsk(args: readonly string[]): {
    orderId?: string;
    wait: boolean;
    timeoutMs: number;
    out?: string;
} | {
    error: string;
};
export {};
