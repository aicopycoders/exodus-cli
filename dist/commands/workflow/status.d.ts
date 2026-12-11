import type { WorkflowRun, WorkflowRunProjection } from "./runTypes.js";
import { type WorkflowRunDeps, type FlowResult } from "./deps.js";
export declare function formatRecentRuns(runs: WorkflowRunProjection[]): string;
export declare function formatWorkflowRun(run: WorkflowRun): string;
export declare function statusFlow(opts: {
    id?: string;
    json: boolean;
    out?: string;
}, deps: WorkflowRunDeps): Promise<FlowResult>;
