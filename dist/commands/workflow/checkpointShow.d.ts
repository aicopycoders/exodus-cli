import type { ArtifactItemIdentity, WorkflowRun } from "./runTypes.js";
import type { WorkflowRunDeps, FlowResult } from "./deps.js";
interface CheckpointOutput {
    n: number;
    outputIndex: number;
    text: string;
    label?: string;
    humanEdited: boolean;
    item?: ArtifactItemIdentity;
}
export declare function checkpointOutputs(run: WorkflowRun): CheckpointOutput[];
export declare function checkpointRangeError(num: number, count: number, json: boolean): FlowResult;
export declare function checkpointShowFlow(runId: string, opts: {
    json: boolean;
}, deps: WorkflowRunDeps): Promise<FlowResult>;
export {};
