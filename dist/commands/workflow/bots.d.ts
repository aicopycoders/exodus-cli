import type { CatalogBot, WorkflowCatalog } from "./catalogTypes.js";
import { type WorkflowRunDeps, type FlowResult } from "./deps.js";
export declare function formatBotsList(catalog: WorkflowCatalog, category?: string): string;
export declare function formatBotDetail(bot: CatalogBot): string;
export declare function botsFlow(opts: {
    category?: string;
    slug?: string;
    json: boolean;
}, deps: WorkflowRunDeps): Promise<FlowResult>;
