import type { ApiResponse } from "./client.js";
export interface PostAndWaitDeps {
    post: (path: string, body: unknown) => Promise<ApiResponse<unknown>>;
    get: (path: string) => Promise<ApiResponse<unknown>>;
    sleep: (ms: number) => Promise<void>;
    now: () => number;
}
export declare const isRecord: (v: unknown) => v is Record<string, unknown>;
type Answer = ApiResponse<unknown> | null;
export declare const serverFault: (res: Answer) => boolean;
export declare const cutOrFault: (res: Answer) => boolean;
export declare const viewIn: <T extends {
    isTerminal: boolean;
}>(res: Answer) => T | null;
export declare function postOnce(deps: Pick<PostAndWaitDeps, "post" | "sleep">, path: string, body: unknown, again?: (res: Answer) => boolean): Promise<ApiResponse<unknown>>;
export type Waited<T> = {
    view: T;
} | {
    stopped: "no-answer" | "timeout";
} | {
    refused: ApiResponse<unknown>;
};
export declare function waitUntilDone<T extends {
    isTerminal: boolean;
}>(deps: Pick<PostAndWaitDeps, "get" | "sleep" | "now">, path: string, until: number, onView: (view: T) => void | Promise<void>, missed?: (res: Answer) => boolean): Promise<Waited<T>>;
export {};
