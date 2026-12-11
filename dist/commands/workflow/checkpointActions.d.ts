import { type WorkflowRunDeps, type FlowResult } from "./deps.js";
export declare function parseRejectItems(raw: string | undefined): {
    ok: true;
    items: number[];
} | {
    ok: false;
    message: string;
};
export declare function checkpointApproveFlow(runId: string, opts: {
    wait: boolean;
    json: boolean;
    onProgressLine?: (line: string) => void;
    reject?: string;
}, deps: WorkflowRunDeps): Promise<FlowResult>;
export declare function checkpointEditFlow(runId: string, n: number, sources: {
    text?: string;
    file?: string;
    stdin?: string;
}, opts: {
    json: boolean;
}, deps: WorkflowRunDeps): Promise<FlowResult>;
export declare function checkpointRetryFlow(runId: string, opts: {
    wait: boolean;
    json: boolean;
    note?: string;
    onProgressLine?: (line: string) => void;
}, deps: WorkflowRunDeps): Promise<FlowResult>;
export declare function checkpointCancelFlow(runId: string, opts: {
    reason?: string;
    json: boolean;
}, deps: WorkflowRunDeps): Promise<FlowResult>;
