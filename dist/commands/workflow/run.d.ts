import { type WorkflowRunDeps, type FlowResult, type RunFlowOptions } from "./deps.js";
export declare function runFlow(workflowRef: string, opts: RunFlowOptions, deps: WorkflowRunDeps): Promise<FlowResult>;
