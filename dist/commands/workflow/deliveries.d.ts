import type { WorkflowRun } from "./runTypes.js";
import { type WorkflowRunDeps } from "./deps.js";
export interface DeliverySaveResult {
    lines: string[];
    paths: string[];
}
export declare function workflowFilenameSlug(name: string): string;
export declare function saveDeliveries(run: WorkflowRun, dir: string, deps: WorkflowRunDeps): Promise<DeliverySaveResult>;
