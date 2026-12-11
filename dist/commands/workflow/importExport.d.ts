import { type Channel } from "../../lib/channel.js";
import type { WorkflowImportResult } from "./contractTypes.js";
import type { WorkflowVersion } from "./catalogTypes.js";
import { type WorkflowRunDeps, type FlowResult } from "./deps.js";
export declare function formatWorkflowVersions(versions: WorkflowVersion[]): string;
export declare function formatImportSummary(result: WorkflowImportResult, mode?: {
    dryRun?: boolean;
    update?: boolean;
    validate?: boolean;
}): string;
export declare function exportFlow(workflowRef: string, opts: {
    out?: string;
    json?: boolean;
    version?: number;
}, deps: WorkflowRunDeps): Promise<FlowResult>;
export declare function parseVersionFlag(flags: Record<string, string | boolean>): number | undefined;
export declare function versionsFlow(workflowRef: string, opts: {
    json: boolean;
}, deps: WorkflowRunDeps, channel?: Channel): Promise<FlowResult>;
export declare function importFlow(file: string, opts: {
    dryRun: boolean;
    json: boolean;
    update?: string;
}, deps: WorkflowRunDeps): Promise<FlowResult>;
export declare function validateFlow(file: string, opts: {
    json: boolean;
    update?: string;
}, deps: WorkflowRunDeps): Promise<FlowResult>;
