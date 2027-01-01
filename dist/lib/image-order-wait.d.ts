import type { ApiResponse } from "./client.js";
import type { ReadWords } from "./image-order-args.js";
import { type NotStarted, type OrderFolder, type Place } from "./image-order-folder.js";
import { type PostAndWaitDeps } from "./post-and-wait.js";
export interface Brand {
    workspaceId: string;
    slug: string | null;
}
export interface ImageOrderDeps extends Pick<PostAndWaitDeps, "sleep" | "now">, ReadWords {
    post: (path: string, body: object, brand?: Brand) => Promise<ApiResponse<unknown>>;
    get: (path: string, brand?: Brand) => Promise<ApiResponse<unknown>>;
    whose: () => Promise<Brand | {
        error: string;
    }>;
    download: (url: string) => Promise<Uint8Array>;
    newId: () => string;
    say: (line: string) => void;
    cwd: string;
    problem: () => string | null;
    dashboardUrl: string;
}
export interface Answer {
    code: number;
    lines: string[];
}
export interface OrderRun {
    runId: string | null;
    engine: string;
    aspect?: string | null;
    lineKey?: string | null;
    format?: string | null;
    status: string;
    asked: number;
    done: number;
    error: string | null;
    note: string | null;
    stories?: number;
    what?: string;
    order?: string;
    lost?: true;
}
export interface OrderView {
    orderId: string;
    name: string;
    status: string;
    isTerminal: boolean;
    asked: number;
    done: number;
    notes: string[];
    costCents: number | null;
    runs: OrderRun[];
    images: OrderPicture[];
    parts?: {
        lines: string[];
        json: Record<string, unknown>[];
    };
}
export interface OrderPicture {
    imageId: string;
    label: string | null;
    url: string;
    runId?: string;
    heading?: string;
    place?: number;
    numbers?: Place;
    story?: {
        number: number;
        page: number;
        place: number;
    };
    about?: {
        lines: string[];
        json: Record<string, unknown>;
    };
    versionOf?: {
        imageId: string;
        label: string | null;
        url: string;
    };
}
export interface OrderKind {
    name?: string;
    path: string;
    at: (orderId: string) => string;
    result: (orderId: string) => string;
    byRequestId: boolean;
    idOf: (res: ApiResponse<unknown>) => string | null;
    read: (answer: OrderView) => OrderView;
    save?: (folder: OrderFolder, picture: OrderPicture, bytes: Uint8Array, deps: ImageOrderDeps) => Promise<OrderFolder>;
    work: string;
    older: string;
    second?: string;
    ownPage?: true;
}
export declare const ORDERS = "/api/v2/image/orders";
export declare const orderPath: (orderId: string) => string;
export declare const resultCommand: (orderId: string) => string;
export declare function typed(dir: string, cwd: string): string;
export declare const resultIn: ({ dir }: OrderFolder, orderId: string, kind: OrderKind, cwd: string) => string;
export declare const IMAGE_ORDERS: OrderKind;
export declare const dollars: (cents: number) => string;
export declare const sentence: (text: string) => string;
export declare function failed(json: boolean, said: string, extra?: Record<string, unknown>): Answer;
export declare const heldTo: <T extends Pick<ImageOrderDeps, "post" | "get">>(deps: T, brand: Brand) => T;
export declare const unreadable: (res: ApiResponse<unknown>) => boolean;
export declare const olderDashboard: (res: ApiResponse<unknown>) => boolean;
export declare const isGone: (res: ApiResponse<unknown>) => boolean;
export declare function letGo(res: ApiResponse<unknown>, folder: OrderFolder | undefined, now: number): string;
export declare function refusal(res: ApiResponse<unknown>, older?: string): string;
export declare function follow(orderId: string, start: OrderFolder, timeoutMs: number, json: boolean, deps: ImageOrderDeps, kind?: OrderKind, told?: readonly string[], first?: OrderView): Promise<Answer>;
export declare const notStartedLine: ({ aspect, reason, some, what }: NotStarted) => string;
export declare const CHECK_AGAIN = "Run the same command again: it finishes checking, makes only what is missing, and never pays twice.";
type Line = {
    aspect?: string | null;
    lineKey?: string | null;
};
export declare const sameLine: (a: Line, b: Line) => boolean;
export {};
