import type { WorkflowCounts, WorkflowPauseReason, WorkflowRun } from "./runTypes.js";
import { type WorkflowRunDeps, type FlowResult } from "./deps.js";
export interface WorkflowInboxRow {
    _id: string;
    workflowId: string;
    workflowName: string;
    pausedNodeId?: string;
    pausedNodeKind?: string;
    pauseReason?: "taste" | "repair" | "slots" | "checkpoint";
    counts?: WorkflowCounts;
    createdAt: number | string;
    queuedAt?: number | string;
    hasShow?: boolean;
    invocationMode?: "live" | "background";
    triggeredBy?: {
        type: "event" | "cron";
        event?: string;
    };
    pendingSlotsCount?: number;
}
export interface WorkflowInboxResponse {
    runs: WorkflowInboxRow[];
    truncated?: boolean;
}
export declare const INBOX_TRUNCATED = "Some runs waiting on you may not be listed: the inbox was too large to read in full. Open the dashboard to see them all.";
export declare function formatAge(value: number | string | undefined, now?: number): string;
export declare function parkBadge(pauseReason: string | undefined): string;
export declare function invocationBadge(row: WorkflowInboxRow): string;
export declare function formatInbox(rows: WorkflowInboxRow[], now?: number): string;
export declare function inboxFlow(json: boolean, deps: WorkflowRunDeps): Promise<FlowResult>;
export declare function errLine(message: string, json: boolean, status?: number): FlowResult;
export declare function okLine(message: string, payload: Record<string, unknown>, json: boolean): FlowResult;
export declare function preflightPark(runId: string, expected: WorkflowPauseReason | readonly WorkflowPauseReason[], verb: string, json: boolean, deps: WorkflowRunDeps): Promise<{
    ok: true;
    run: WorkflowRun;
} | {
    ok: false;
    result: FlowResult;
}>;
