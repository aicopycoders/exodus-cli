import type { ApiResponse } from "../lib/client.js";
import type { VideoDeps } from "./video-job-deps.js";
import { type Parsed } from "./video-job-edit.js";
import type { MegaSwipeDeps } from "./video-mega-swipe.js";
type Reply = ApiResponse<unknown>;
type SwipeBrand = {
    activeBrandOverride: string;
    expectedWorkspaceId: string;
};
export type SwipeWait = ReturnType<typeof swipeWait>;
export type StepInput = {
    step?: string;
    version?: number;
    note?: string;
    more?: {
        person: string;
        look: string;
    };
};
export type SwipeScope = {
    brand?: SwipeBrand;
    pinBrand?: () => Promise<Reply | undefined>;
};
type Deps = Pick<VideoDeps, "get" | "post" | "now" | "sleep"> & SwipeScope;
type Target = {
    swipeId?: string;
    requestId?: string;
    check?: string;
    at?: string;
    fresh?: boolean;
    step?: string;
};
type CheckResult = Reply | "absent" | null;
type LateChecks = {
    deadline: number;
    negatives: number;
    cutOff?: boolean;
};
export declare function inSwipeBrand(deps: MegaSwipeDeps, local: string, p: Parsed): MegaSwipeDeps;
export declare function stepCheck(input: StepInput): string;
export declare function swipeWait(deps: Deps, target: Target): {
    read: (path: string, mode?: "status" | "poll" | "check", late?: LateChecks) => Promise<Reply | null>;
    start: (path: string, body: object) => Promise<CheckResult>;
    check: () => Promise<CheckResult>;
    poll: <T extends {
        view: {
            swipeId: string;
        };
    }>(first: T, path: string, active: (answer: T) => boolean) => Promise<T | {
        fault: Reply;
    }>;
    command: (known?: string, wait?: boolean) => string;
    notStarted: () => {
        lines: string[];
        facts: {
            error: string;
            command: string;
        };
    };
};
export declare function unconfirmed(command: string): {
    lines: string[];
    facts: {
        working: boolean;
        command: string;
    };
};
export {};
