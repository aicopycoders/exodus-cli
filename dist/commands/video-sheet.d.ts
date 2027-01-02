import type { FlowResult, VideoDeps } from "./video-job-deps.js";
import { type Result } from "./video-swipe.js";
import { type Impact } from "./video-sheet-changes.js";
export type Rates = Record<string, number | null>;
export type Sheet = Result & {
    impact?: Impact;
    toolRates?: Rates;
    proposedMaxCents?: number;
    pickedSongId?: string;
    reservations?: {
        id: string;
        maxCents: number;
        at?: number;
        freeRefusal?: boolean;
    }[];
    songPrice?: unknown;
};
export declare const songNotice = "The maximum for a song with lyrics includes speech checks on up to two takes.";
export declare function stable(...values: unknown[]): string;
export declare function answer(json: boolean, facts: object, lines: string[], error?: string): FlowResult;
export declare function connection(deps: VideoDeps, json: boolean): {
    json: boolean;
    media: import("./video-swipe-files.js").SwipeDeps;
    account: () => Promise<string>;
    product: () => Promise<string>;
    get: (path: string) => Promise<unknown>;
    send: (body: {
        op: string;
        swipeId?: string;
        [key: string]: unknown;
    }) => Promise<Sheet>;
    status: (swipeId: string) => Promise<Sheet>;
    now: () => number;
    sleep: (ms: number) => Promise<void>;
};
export type Connection = ReturnType<typeof connection>;
export declare function offer(ctx: Connection, sheet: Sheet, cents: number): Sheet | Promise<Sheet>;
export declare function accept(ctx: Connection, swipeId: string, quoteId: string, orderId?: string): Promise<Sheet>;
export declare function sheetCommand(args: string[], ctx: Connection): Promise<FlowResult>;
