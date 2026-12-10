import type { ApiResponse } from "../lib/client.js";
import type { AdLinkDeps } from "./video-job-ad.js";
import type { JobView } from "./video-job-lines.js";
export declare const JOB_WAIT_POLL_MS = 10000;
export declare const JOB_WAIT_MAX_MS: number;
export type WaitDeps = Pick<AdLinkDeps, "get" | "sleep" | "now" | "say" | "onStop">;
export type WaitResult = {
    kind: "done";
    res: ApiResponse<unknown>;
    job: JobView;
} | {
    kind: "error";
    res: ApiResponse<unknown>;
} | {
    kind: "stop";
    job: JobView | null;
    lines: string[];
};
export declare function waitForJob(jobPath: string, jobId: string, deps: WaitDeps, errorLine: (res: ApiResponse<unknown>) => string): Promise<WaitResult>;
