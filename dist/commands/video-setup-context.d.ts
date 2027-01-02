import type { BrandListItem } from "../lib/brand-list-json.js";
import { type ApiResponse } from "../lib/client.js";
import type { SegmentMap } from "./segment.js";
import type { FlowResult } from "./video-job-deps.js";
import { type ProductRow } from "./video-products.js";
export declare const PERSONAS_PATH = "/api/v2/segments/personas";
export declare const SEGMENTS_PATH = "/api/v2/segments";
export declare const PRIMER_PATH = "/api/primer";
export declare const BRANDS_MINE_PATH = "/api/brands/mine";
export declare const SETUP_CONTEXT_USAGE = "  exodus video setup-context [--json]\n    Active brand, products, saved personas, segment map, and brand primer in one free read.";
export interface SetupPersonaRow {
    name: string;
    code: string;
    type: string;
    description: string;
    sortOrder: number;
    archived: boolean;
}
export interface SetupBrandInfo {
    active: string | null;
    source: "folder" | "pointer" | null;
    pointer: string | null;
    defaultSlug: string | null;
    name: string | null;
}
export interface SetupContextPayload {
    ok: true;
    videoSwipe?: true;
    brand: SetupBrandInfo;
    brands: Array<Partial<Pick<BrandListItem, "id" | "slug" | "name">>>;
    products: ProductRow[];
    personas: SetupPersonaRow[];
    segments: Partial<SegmentMap> | null;
    primer: string | null;
    warnings?: string[];
}
export interface SetupContextDeps {
    get: (path: string) => Promise<ApiResponse<unknown>>;
    getDashboard: (path: string) => Promise<ApiResponse<unknown>>;
    resolveActiveBrand: () => {
        slug: string | null;
        source: "folder" | "pointer" | null;
    };
    getActiveBrand: () => string | null;
}
export declare const defaultSetupContextDeps: SetupContextDeps;
export declare function setupContextCommand(args: readonly string[], deps: SetupContextDeps): Promise<FlowResult>;
export declare function runSetupContextCommand(args: readonly string[], deps: SetupContextDeps): Promise<void>;
