import type { ApiResponse } from "./client.js";
import { type Home, type OrderFolder, type OrderRecord } from "./image-order-folder.js";
import { type Answer, type ImageOrderDeps, type OrderKind, type OrderView } from "./image-order-wait.js";
import { type PostAndWaitDeps } from "./post-and-wait.js";
export declare const ASK_ABOVE_CENTS = 500;
export declare const withWriting: (cents: number) => string;
export declare const fullPrice: (cents: number) => string;
export declare const numberOr: (value: unknown) => number | null;
export declare const tallied: ({ tally }: Record<string, unknown>) => number | undefined;
export interface PictureOrder {
    kind: OrderKind;
    request?: string;
    out?: string;
    wait: boolean;
    timeoutMs: number;
    name: string;
    total?: number;
    asked: Record<string, unknown>;
    mark: string;
    body?: (requestId: string) => unknown;
    making?: (about: number | null, answer: Record<string, unknown>) => string;
    record?: Partial<Pick<OrderRecord, "parts" | "places" | "requestId" | "wordsOpen">>;
    send?: (deps: SendDeps) => Promise<ApiResponse<unknown>>;
    told?: readonly string[];
    unsaved?: string;
    started?: (folder: OrderFolder) => void;
    again?: (earlier: OrderFolder) => Promise<Answer>;
}
export interface SendDeps extends Pick<PostAndWaitDeps, "post" | "sleep"> {
    keep: (change: Partial<OrderRecord>) => void;
}
export declare function earlierOrder(ask: Pick<PictureOrder, "kind" | "request" | "out" | "mark">, home: Home, deps: Pick<ImageOrderDeps, "cwd">): OrderFolder | undefined;
export declare const notThereNow: (get: ImageOrderDeps["get"], path: string) => Promise<ApiResponse<unknown> | null>;
export declare function placeOrder(order: PictureOrder, before: OrderFolder | undefined, home: Home, json: boolean, on: ImageOrderDeps): Promise<Answer>;
export declare function collect(view: OrderView, saved: OrderFolder[], out: string | undefined, home: Home, timeoutMs: number, json: boolean, on: ImageOrderDeps, kind: OrderKind): Promise<Answer>;
export declare const anotherBrands: (out: string) => string;
export declare const noFolder: (where: string) => string;
export declare const OTHER_ORDER = "other_order";
export declare function otherOrder(requestId: string, { request, kind }: Pick<PictureOrder, "request" | "kind">, json: boolean, getWith?: (orderId: string) => string): Answer;
export declare function needsYes(cents: number, count: number, brandCap?: number | null): string | null;
export declare function nextStep(over: string | null, command?: string): string;
export declare function priceOnly(res: ApiResponse<unknown>, asked: (total: number, brand: string | null) => string, total: number | undefined, json: boolean, older?: string, costs?: (cents: number) => string, command?: string): Answer;
export declare const saidNotes: ({ notes }: Record<string, unknown>) => string[];
export declare const isRefusal: (res: ApiResponse<unknown>) => boolean;
export declare const SAME_AGAIN = "Run the same command again: it picks up the same order and never pays twice.";
