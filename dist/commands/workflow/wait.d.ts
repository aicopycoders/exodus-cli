import type { WorkflowPauseReason } from "./runTypes.js";
import { type WorkflowRunDeps, type FlowResult } from "./deps.js";
export declare function waitForRun(runId: string, opts: {
    json: boolean;
    onProgressLine?: (line: string) => void;
    jsonBase: Record<string, unknown>;
    landOnPark?: {
        pauseReason: WorkflowPauseReason;
        headline: string;
    };
    out?: string;
}, deps: WorkflowRunDeps): Promise<FlowResult>;
export declare function resumeAndMaybeWait(runId: string, triggerRunId: string | undefined, headline: string[], opts: {
    wait: boolean;
    json: boolean;
    onProgressLine?: (line: string) => void;
}, deps: WorkflowRunDeps, landOnPark?: {
    pauseReason: WorkflowPauseReason;
    headline: string;
}, extraJson?: Record<string, unknown>): Promise<FlowResult>;
