import type { ApiResponse } from "../lib/client.js";
import type { FlowResult, VideoDeps } from "./video.js";
export declare const JOB_PATH = "/api/v2/video/job";
export interface JobView {
    jobId: string;
    name: string;
    mode: string;
    state: string;
    wait: {
        reason: string;
        item?: string;
    } | null;
    blocker: {
        code: string;
        why: string;
    } | null;
    version: number;
    lockedVersion: number | null;
    outOfDate: boolean;
    sheet: {
        product: string;
        layers: Record<string, string | undefined>;
        edit: {
            captions: boolean;
            music: boolean;
            speed: number;
            ending: string;
        };
        script: Array<{
            lineId: string;
            speaker: string;
            text: string;
        }>;
        shots: Array<{
            itemId: string;
            kind: string;
            seconds: number;
        }>;
    } | null;
    next: {
        kind: string;
        line: string;
        maxCents: number;
        fake: boolean;
    } | null;
    presses: Array<{
        pressId: string;
        kind: string;
        line: string;
        maxCents: number;
        usedCents: number;
        fake: boolean;
    }>;
    steps: Array<{
        press: string;
        step: string;
        item: string;
        attempt: number;
        state: string;
        costCents: number | null;
        kept: boolean;
    }>;
    notes: string[];
    film: {
        file: string;
        seconds: number | null;
    } | null;
    pricesFake: boolean;
}
export declare const JOB_VERBS: readonly ["prep", "get", "edit", "shoot", "cancel", "redo", "recut"];
export declare function isJobVerb(word: string | undefined): word is (typeof JOB_VERBS)[number];
interface Parsed {
    positional: string[];
    flags: Map<string, string[]>;
    bools: Set<string>;
}
export declare function parseJobArgs(args: readonly string[]): Parsed | string;
export declare function jobApiError(res: ApiResponse<unknown>): string;
export declare function jobLines(job: JobView, requestId?: string): string[];
export declare function runJobCommand(args: readonly string[], deps: Pick<VideoDeps, "get" | "post" | "readFile">): Promise<void>;
export declare function jobCommand(args: readonly string[], deps: Pick<VideoDeps, "get" | "post" | "readFile">, newId?: () => string): Promise<FlowResult>;
export {};
