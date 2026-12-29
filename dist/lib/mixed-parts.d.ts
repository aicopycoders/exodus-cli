import { type KindOrdered, type OrderType } from "./image-order-lines.js";
import type { OrderView } from "./image-order-wait.js";
export type Levels = {
    level: string;
    count: number;
}[];
export interface Slot {
    key: string;
    aspect: string;
    kind: OrderType | "swipe";
    from: number;
    count: number;
}
export interface OrderPart {
    id: string;
    title: string;
    slots: Slot[];
    state?: "sent" | "started" | "taken";
    cents?: number;
    swipe?: {
        adId: string;
        levels: Levels;
        aspect?: string;
        runId?: string;
    };
}
export declare const inList: (kind: Slot["kind"], count: number) => string;
export declare const totalOf: ({ slots }: Pick<OrderPart, "slots">) => number;
export declare const allOf: (parts: readonly OrderPart[]) => number;
export declare function numbered(parts: readonly OrderPart[]): OrderPart[];
export declare function numberParts(baseId: string, scripts: readonly {
    title: string;
}[], kinds: readonly KindOrdered[], swipes: readonly {
    title: string;
    adId: string;
    levels: Levels;
    aspect?: string;
}[], aspects: string[]): OrderPart[];
export declare function whatIs({ title, swipe }: OrderPart, { kind, count }: Pick<Slot, "kind" | "count">, parts: readonly OrderPart[]): string;
export declare const unconfirmedIn: (parts?: readonly OrderPart[]) => string[];
export declare const keyIn: ({ id }: OrderPart, key: string) => string;
export type PartView = OrderView | {
    lost: string;
} | null;
export declare const isLost: (view: PartView) => view is {
    lost: string;
};
export declare const UNCONFIRMED = "unconfirmed";
export declare function asOneOrder(orderId: string, name: string, parts: readonly OrderPart[], views: readonly PartView[]): OrderView;
