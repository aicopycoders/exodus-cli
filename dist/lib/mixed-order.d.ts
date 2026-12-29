import type { ApiResponse } from "./client.js";
import type { OrderRecord } from "./image-order-folder.js";
import { type OrderKind } from "./image-order-wait.js";
import { type OrderPart } from "./mixed-parts.js";
import { type SendDeps } from "./place-order.js";
import { type SwipeAdDeps } from "./swipe-door.js";
import type { AdSource } from "./swipe-ask.js";
export type PartBody = (part: OrderPart, how: {
    preview?: true;
}) => Record<string, unknown>;
export declare const MIXED: OrderKind;
export declare function readingParts<T extends SwipeAdDeps>(on: T, orderId: string, name: string, partsNow: () => readonly OrderPart[]): T;
export interface Quoted {
    parts: OrderPart[];
    cents: number;
    total: number;
    notes: string[];
    brandCap?: number;
}
export declare function quoteParts(parts: readonly OrderPart[], body: PartBody, on: SwipeAdDeps, ads: ReadonlyMap<string, AdSource>, priceOnly: boolean): Promise<Quoted | {
    error: string;
}>;
export declare function sendParts(orderId: string, asked: readonly OrderPart[], body: PartBody, { post, get, sleep, keep }: SendDeps & Pick<SwipeAdDeps, "get">, before?: Partial<OrderRecord>): Promise<ApiResponse<unknown>>;
