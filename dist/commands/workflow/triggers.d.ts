import type { VoiceMap } from "../workflow-video-read.js";
import type { WorkflowTrigger, WorkflowContractTrigger } from "./contractTypes.js";
import { type WorkflowRunDeps, type FlowResult } from "./deps.js";
type AnyTrigger = WorkflowTrigger | WorkflowContractTrigger;
export declare function triggerExpect(t: AnyTrigger): {
    type: string;
    event?: string;
    cron?: string;
};
export declare function formatTriggers(triggers: AnyTrigger[]): string;
export declare function triggersListFlow(workflowRef: string, opts: {
    json: boolean;
}, deps: WorkflowRunDeps): Promise<FlowResult>;
export declare function triggersSetEnabledFlow(workflowRef: string, n: number, enabled: boolean, opts: {
    json: boolean;
}, deps: WorkflowRunDeps): Promise<FlowResult>;
export declare function triggersFireFlow(workflowRef: string, opts: {
    n?: number;
    text?: string;
    imageRigOverrides?: Record<string, unknown>;
    voices?: VoiceMap;
    wait: boolean;
    json: boolean;
    onProgressLine?: (line: string) => void;
}, deps: WorkflowRunDeps): Promise<FlowResult>;
export {};
