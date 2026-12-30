export declare const ORDER_TYPES: readonly ["native", "copy-derived", "template", "meme", "visual-format"];
export type OrderType = (typeof ORDER_TYPES)[number];
export declare const orderType: (typed: string) => OrderType | undefined;
export declare const counted: (type: OrderType, total: number) => string;
export declare const OLDER: Record<OrderType, string>;
export interface KindOrdered {
    type: OrderType;
    count?: number;
    formats: string[];
    style?: string;
}
export interface Ordered extends KindOrdered {
    aspects: string[];
}
export declare const isPlainNative: ({ type, formats }: KindOrdered) => boolean;
export interface OrderLine {
    key: string;
    engine: "reptile" | "copy-derived" | "template" | "meme";
    adType?: string;
    memeFormat?: string;
    nativeKind?: string;
    count?: number;
    aspects: string[];
    style?: string;
}
export declare function linesOf({ type, count, aspects, formats, style }: Ordered): OrderLine[];
