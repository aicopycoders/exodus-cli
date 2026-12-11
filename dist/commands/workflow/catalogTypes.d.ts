import type { WorkflowOutputSlotType } from "./runTypes.js";
export type WorkflowPortType = "text" | "primer" | "image" | "rig" | "storyboard" | "frames" | "video" | "audio" | "document" | "show" | "session";
export type WorkflowPrimerKind = "body" | "hook" | "headline" | "summary";
export type WorkflowDurationSpec = {
    kind: "fixed";
    values: number[];
} | {
    kind: "range";
    min: number;
    max: number;
};
export interface CatalogVideoModel {
    id: string;
    label: string;
    durations: WorkflowDurationSpec;
    audioTogglable: boolean;
    aspectRatios: string[];
    resolutions: string[];
}
export type WorkflowParamKind = "select" | "text" | "textarea" | "toggle" | "number" | "multiselect";
export interface CatalogInput {
    id: string;
    label: string;
    accepts: WorkflowPortType[];
    required: boolean;
    multi?: boolean;
    primerKinds?: WorkflowPrimerKind[];
}
export interface CatalogParam {
    key: string;
    label: string;
    kind: WorkflowParamKind;
    options?: string[];
    min?: number;
    max?: number;
    required?: boolean;
    help?: string;
    default?: string;
}
export interface CatalogBot {
    slug: string;
    name: string;
    blurb: string;
    category: string;
    categoryLabel: string;
    inputs: CatalogInput[];
    params: CatalogParam[];
    outputType: string;
}
export interface WorkflowCatalog {
    catalog: "exodus-workflow-catalog";
    version: 1;
    bots: CatalogBot[];
    vocabulary: {
        nodeKinds: string[];
        briefSources: string[];
        primerKinds: string[];
        primerAwarenessLanes: string[];
        imageModels: string[];
        aspectRatios: string[];
        imageQuantityModes: string[];
        videoModels: CatalogVideoModel[];
        categories: Array<{
            id: string;
            label: string;
        }>;
    };
    customBot: {
        slug: "custom";
        configKey: "customSlug";
        inputs: CatalogInput[];
        summaryOnlySlugs: string[];
        notes: string;
    };
    promptBot: {
        slug: "prompt";
        configKey: "promptText";
        inputs: CatalogInput[];
        notes: string;
    };
}
export type WorkflowBriefSource = "text" | "swipe-ad" | "swipe-bundle" | "organic-url" | "ad-url";
export type WorkflowMediaType = "image" | "video" | "audio" | "document";
export type WorkflowEntryFieldType = "text" | "select" | "number" | "toggle" | "multi-select";
export interface WorkflowInputDescriptor {
    fieldName: string;
    nodeId: string;
    label?: string;
    source: WorkflowBriefSource | "asset";
    required: boolean;
    description?: string;
    type?: WorkflowEntryFieldType;
    options?: string[];
    allowOther?: boolean;
    optionsSource?: string;
    bundleSize?: number;
    assetType?: WorkflowMediaType;
}
export interface WorkflowPrerequisiteDescriptor {
    primerKind: WorkflowPrimerKind;
    nodeIds: string[];
}
export interface WorkflowOutputDescriptor {
    type: "text" | "image" | "video" | "audio" | "document" | "frames" | "storyboard";
    label: string;
    nodeId: string;
    botSlug?: string;
    port?: string;
}
export interface WorkflowDeliveryDescriptor {
    key: string;
    label: string;
    type: WorkflowOutputSlotType;
    description?: string;
    order: number;
}
export interface WorkflowDescribeResponse {
    workflowId: string;
    name: string;
    description?: string;
    updatedAt: string;
    inputs: WorkflowInputDescriptor[];
    prerequisites: Array<WorkflowPrerequisiteDescriptor & {
        stored: boolean;
    }>;
    outputs: WorkflowOutputDescriptor[];
    deliveries?: WorkflowDeliveryDescriptor[];
    warnings?: string[];
}
export interface WorkflowTemplateListItem {
    key: string;
    label: string;
    description: string;
    module?: string;
}
export interface WorkflowTemplatesResponse {
    templates: WorkflowTemplateListItem[];
}
export interface WorkflowListItem {
    _id: string;
    name: string;
    description?: string;
    nodeCount: number;
    edgeCount: number;
    createdAt: string;
    updatedAt: string;
    isCrossBrand?: boolean;
    homeBrandName?: string | null;
}
export interface WorkflowListResponse {
    workflows: WorkflowListItem[];
}
export interface WorkflowVersion {
    version: number;
    name: string;
    savedAt: string;
    savedByName?: string;
}
export interface WorkflowVersionsResponse {
    versions: WorkflowVersion[];
}
