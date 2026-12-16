import { type JobPlanStop } from "./video-job-plan-stop.js";
export interface JobStepRow {
    press: string;
    step: string;
    item: string;
    attempt: number;
    state: string;
    costCents: number | null;
    costUnknown: boolean;
    costIsMost?: boolean;
    kept: boolean;
    heldAt?: number;
    paidAt?: number;
    why?: string;
}
export interface JobView {
    jobId: string;
    name: string;
    mode: string;
    state: string;
    editProgress?: {
        part: string;
        since: number;
        restarts: number;
    };
    wait: {
        reason: string;
        item: string;
        why?: string;
    } | null;
    planStop?: JobPlanStop;
    blocker: {
        code: string;
        why: string;
    } | null;
    version: number;
    lockedVersion: number | null;
    outOfDate: boolean;
    sheet: {
        rows: Array<{
            row: string;
            value: string;
            from: string;
            locked?: boolean;
        }>;
        edit: {
            captions: boolean;
            captionLook?: string;
            captionWords?: number;
            music: boolean;
            speed: number;
            pauses: string;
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
            people: string[];
            place: string | null;
        }>;
        broll: Array<{
            itemId: string;
            seconds: number;
            on: string;
        }>;
        needs: Array<{
            kind: string;
            id: string;
        }>;
        lyrics?: Array<{
            lineId: string;
            said: string;
        }>;
    } | null;
    presses: Array<{
        pressId: string;
        kind: string;
        line: string;
        maxCents: number;
        usedCents: number;
        usedIsMost?: boolean;
        usedUnknown?: boolean;
        knownCents?: number;
        openCents?: number;
        fake: boolean;
    }>;
    steps: JobStepRow[];
    notes: Array<{
        code: string;
        item: string;
        faults?: string[];
        reason?: string;
        failedItem?: string;
    }>;
    film: {
        file: string;
        url?: string | null;
        seconds: number | null;
    } | null;
    can: string[];
    pricesFake: boolean;
}
export interface JobListRow {
    jobId: string;
    name: string;
    mode: string;
    state: string;
    updatedAt: number;
}
export declare function askOfStep(step: Pick<JobStepRow, "step" | "item" | "attempt">): {
    group: string;
    askNumber: number;
} | null;
export declare function stepLabel(step: Pick<JobStepRow, "step" | "item" | "attempt">): string;
export declare function calmRetryLine(step: Pick<JobStepRow, "step" | "item">): string;
export interface RetriedFailure {
    key: string;
    failed: JobStepRow;
    next: JobStepRow;
}
export declare function retriedFailures(steps: readonly JobStepRow[]): RetriedFailure[];
export declare function formatPersonRowValue(value: string): string;
export declare function noPlanLine(state: string): string;
export declare function jobLines(job: JobView, sheetUrl?: string): string[];
export declare function jobListLines(jobs: readonly JobListRow[], dashboardUrl?: string): string[];
