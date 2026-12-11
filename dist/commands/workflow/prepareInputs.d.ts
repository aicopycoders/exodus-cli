import { type WorkflowRunDeps } from "./deps.js";
export declare const NO_DELIVERIES_WARNING: string;
export declare function noDeliveriesWarning(described: unknown): string | undefined;
export declare function serverWarningsToPrint(serverWarnings: unknown, alreadyPrinted: string[]): string[];
export interface PreparedRunInputs {
    inputs: Record<string, string>;
    warnings: string[];
}
export declare function prepareRunInputs(workflowId: string, raw: Record<string, string>, deps: WorkflowRunDeps, note: (line: string) => void): Promise<PreparedRunInputs>;
