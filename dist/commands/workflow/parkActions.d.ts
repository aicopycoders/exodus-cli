import type { FlagOccurrence } from "../../lib/args.js";
import { type WorkflowRunDeps, type FlowResult } from "./deps.js";
export declare function cancelRunFlow(runId: string, opts: {
    reason?: string;
    json: boolean;
    verb?: string;
}, deps: WorkflowRunDeps): Promise<FlowResult>;
export declare function repairFlow(runId: string, action: "retry" | "skip" | "kill", opts: {
    wait: boolean;
    json: boolean;
    onProgressLine?: (line: string) => void;
}, deps: WorkflowRunDeps): Promise<FlowResult>;
export declare function parseSlotFlags(occurrences: FlagOccurrence[]): Record<string, string>;
export declare function answerFlow(runId: string, values: Record<string, string>, opts: {
    json: boolean;
}, deps: WorkflowRunDeps): Promise<FlowResult>;
