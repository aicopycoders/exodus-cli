import type { WorkflowTemplateListItem } from "./catalogTypes.js";
import { type WorkflowRunDeps, type FlowResult } from "./deps.js";
export declare function formatTemplatesList(templates: WorkflowTemplateListItem[]): string;
export declare function formatSchema(payload: Record<string, unknown>): string;
export declare function templatesListFlow(json: boolean, deps: WorkflowRunDeps): Promise<FlowResult>;
export declare function templatesExportFlow(key: string, opts: {
    out?: string;
    json?: boolean;
}, deps: WorkflowRunDeps): Promise<FlowResult>;
export declare function schemaFlow(opts: {
    json: boolean;
    kind?: string;
    face?: string;
}, deps: WorkflowRunDeps): Promise<FlowResult>;
