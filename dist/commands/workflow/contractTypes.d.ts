export type WorkflowNodeKind = "brief" | "brief-form" | "asset" | "bot" | "primer" | "image" | "image-rig" | "rig" | "storyboard" | "reference" | "scene-frames" | "video" | "voiceover" | "output" | "call" | "show-set" | "show-cast" | "show-voices" | "product-truth" | "transform" | "formatter" | "splitter" | "collector" | "checkpoint" | "prompt" | "picks";
export type WorkflowSlotState = "locked" | "auto" | "ask" | "inferred";
export interface WorkflowSlot {
    id: string;
    label: string;
    state: WorkflowSlotState;
    nodeId: string;
    configKey: string;
    value?: string;
    hint?: string;
}
export interface WorkflowNode {
    id: string;
    kind: WorkflowNodeKind;
    position: {
        x: number;
        y: number;
    };
    config: Record<string, unknown>;
}
export interface WorkflowEdge {
    id: string;
    source: string;
    sourceHandle: string;
    target: string;
    targetHandle: string;
}
export type WorkflowTriggerEvent = "winner-promoted";
export interface ImageRigLineOverride {
    count?: number;
    aspects?: string[];
    adType?: string;
    style?: string;
    memeFormat?: string;
    steering?: string;
    copyPin?: string;
}
export interface ImageRigPlanOverride {
    lines?: unknown[];
    steering?: string;
    defaultAspects?: string[];
    defaultStyle?: string;
    model?: string;
    confirmLargeRun?: boolean;
}
export interface ImageRigNodeOverride {
    plan?: ImageRigPlanOverride;
    lines?: Record<string, ImageRigLineOverride>;
    confirmLargeRun?: boolean;
    model?: string;
}
export type ImageRigOverrides = Record<string, ImageRigNodeOverride>;
export interface VoiceRequest {
    who: string;
    choice: {
        kind: "pin";
        voiceId: string;
        label?: string;
    } | {
        kind: "clear";
    };
}
export type TriggerVoiceMap = Record<string, string | {
    voiceId: string;
    label?: string;
} | null>;
export type WorkflowTrigger = {
    type: "event";
    event: WorkflowTriggerEvent;
    enabled: boolean;
    imageRigOverrides?: ImageRigOverrides;
    voices?: VoiceRequest[];
} | {
    type: "cron";
    cron: string;
    enabled: boolean;
    imageRigOverrides?: ImageRigOverrides;
    voices?: VoiceRequest[];
};
type WithoutVoices<T> = T extends unknown ? Omit<T, "voices"> : never;
export type WorkflowContractTrigger = WithoutVoices<WorkflowTrigger> & {
    voices?: TriggerVoiceMap;
};
export interface WorkflowContractJson {
    contract: "exodus-workflow";
    version: number;
    workflowId?: string;
    updatedAt?: string;
    name: string;
    description?: string;
    slots?: WorkflowSlot[];
    triggers?: WorkflowContractTrigger[];
    nodes: WorkflowNode[];
    edges: WorkflowEdge[];
}
export interface UnresolvedWorkflowRef {
    nodeId: string;
    ref: "persona" | "primer";
    value: string;
    message: string;
}
export interface WorkflowImportResult {
    name: string;
    created: boolean;
    workflowId?: string;
    nodeCount: number;
    edgeCount: number;
    triggers?: WorkflowTrigger[];
    unresolved: UnresolvedWorkflowRef[];
    warnings: string[];
}
export type GraphIssueCode = "bad-shape" | "unknown-kind" | "duplicate-node-id" | "dangling-edge" | "unknown-port" | "type-mismatch" | "duplicate-input" | "duplicate-input-key" | "cycle" | "missing-required-input" | "bad-config" | "bad-slot" | "bad-trigger" | "nested-split" | "fan-overlap" | "lane-ineligible" | "fan-image-budget" | "collector-unpaired" | "splitter-field-conflict" | "competitor-source";
export interface GraphIssue {
    code: GraphIssueCode;
    message: string;
    nodeId?: string;
    edgeId?: string;
    portId?: string;
    remedy?: string;
}
export type WorkflowImportErrorCode = "invalid-graph" | "conflict" | "forbidden" | "not-found";
export interface WorkflowImportError {
    code: WorkflowImportErrorCode;
    message: string;
    issues?: GraphIssue[];
    currentUpdatedAt?: string;
}
export {};
