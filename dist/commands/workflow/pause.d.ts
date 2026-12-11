import type { WorkflowPauseReason, WorkflowRun } from "./runTypes.js";
export declare function formatRulesLine(provenance: unknown): string | undefined;
export declare function boardDrawsThePlaceFirst(run: {
    moduleKey?: string;
    nodes?: ReadonlyArray<{
        kind: string;
        status?: string;
    }>;
}): boolean;
export declare function pauseAheadLine(ahead: NonNullable<WorkflowRun["pauseAhead"]>, opts?: {
    placeFirst?: boolean;
    endCard?: boolean;
}): string;
export declare function gateParkedNodeId(status: string | undefined, pauseReason: WorkflowPauseReason | undefined, pausedNodeId: string | undefined): string | undefined;
export declare function formatPauseNotice(pauseReason: WorkflowPauseReason | undefined, runId: string, dashboardUrl: string, { workerStopped }?: {
    workerStopped?: boolean;
}): string[];
export declare function voiceTreatmentLine(provenance: unknown): string | undefined;
