import { LEGACY_WORKFLOW_RUN_STATUS_VALUES, type RunStatus } from "../../lib/runStatus.js";
import type { RunDeliverySummary } from "../../lib/runVerdict.js";
export type WorkflowRunStatus = RunStatus | (typeof LEGACY_WORKFLOW_RUN_STATUS_VALUES)[number];
export type WorkflowNodeRunStatus = "idle" | "running" | "done" | "failed" | "skipped";
export interface ArtifactItemIdentity {
    index: number;
    total: number;
}
export type WorkflowArtifact = {
    type: "text";
    text: string;
    label?: string;
    port?: string;
    humanEdited?: boolean;
    item?: ArtifactItemIdentity;
} | {
    type: "primer";
    text: string;
    primerKind: string;
    item?: ArtifactItemIdentity;
} | {
    type: "image";
    storageId: string;
    imageUrl?: string;
    item?: ArtifactItemIdentity;
} | {
    type: "session";
    sessionId: string;
    label?: string;
    port?: string;
    item?: ArtifactItemIdentity;
};
export interface WorkflowRunOutput {
    nodeId: string;
    botSlug?: string;
    type: "text" | "image" | "video" | "audio" | "document" | "frames" | "storyboard";
    label: string;
    text?: string;
    imageUrl?: string;
    imageId?: string;
    videoUrl?: string;
    audioUrl?: string;
    durationSec?: number;
    sceneIndex?: number;
    final?: boolean;
    words?: Array<{
        w: string;
        s: number;
        e: number;
    }>;
    frames?: Array<{
        sceneIndex: number;
        imageUrl?: string;
    }>;
    storyboardJson?: string;
    documentUrl?: string;
    filename?: string;
    mimeType?: string;
    humanEdited?: boolean;
    originalText?: string;
    originalImageUrl?: string;
    originalVideoUrl?: string;
}
export type WorkflowOutputSlotType = "text" | "structured" | "asset" | "collection";
export interface WorkflowRunDelivery {
    key: string;
    label: string;
    type: WorkflowOutputSlotType;
    description?: string;
    order: number;
    nodeId: string;
    status: "delivered" | "unfulfilled";
    error?: string;
    artifacts: WorkflowRunOutput[];
}
export interface WorkflowRunNode {
    nodeId: string;
    kind: string;
    botSlug?: string;
    status: WorkflowNodeRunStatus;
    error?: string;
    memberStop?: {
        sentence: string;
        retry: boolean;
    };
    startedAt?: number;
    completedAt?: number;
    outputs: WorkflowArtifact[];
}
export interface WorkflowCounts {
    done: number;
    failed: number;
    skipped: number;
    total: number;
}
export interface WorkflowRunSession {
    sessionId: string;
    nodeId: string;
    title: string;
    botSlug: string;
}
export type WorkflowPauseReason = "taste" | "repair" | "slots" | "call" | "checkpoint" | "pilot";
export interface WorkflowPendingSlot {
    id: string;
    label?: string;
    state?: string;
    nodeId?: string;
    configKey?: string;
    value?: string;
    hint?: string;
}
export interface RunFormatProvenance {
    via: "show" | "rig-node";
    nodeId?: string;
    rigId: string;
    rigName: string;
    rulesFrom?: {
        rigId: string;
        rigName: string;
    };
    specVersion: string | null;
}
export type VoicePath = "sts-revoice" | "lipsync-retarget" | "native-prompt" | "omni-audio-ids" | "gemini-direct" | "voice-first";
export type RunVoiceProvenance = {
    source: "show";
    path: VoicePath;
} | {
    source: "launch";
    path: VoicePath;
    descriptions: {
        speaker: string;
        description: string;
    }[];
} | {
    source: "unreadable";
};
export interface RunProvenance {
    format: RunFormatProvenance | null;
    voice: RunVoiceProvenance | null;
}
export interface WorkflowRun {
    _id: string;
    workflowId: string;
    workflowName: string;
    runTitle?: string;
    title?: string;
    moduleKey?: string;
    status: WorkflowRunStatus;
    error?: string;
    counts?: WorkflowCounts;
    inputs: Record<string, string>;
    triggerRunId?: string;
    createdAt: number;
    startedAt?: number;
    completedAt?: number;
    isTerminal: boolean;
    nodes: WorkflowRunNode[];
    outputs?: WorkflowRunOutput[];
    deliveries?: WorkflowRunDelivery[];
    deliverySummary?: RunDeliverySummary;
    sessions?: WorkflowRunSession[];
    pauseReason?: WorkflowPauseReason;
    pausedNodeId?: string;
    pendingSlots?: WorkflowPendingSlot[];
    autoApprovals?: {
        nodeId: string;
        approvedAt: number;
    }[];
    provenance?: RunProvenance;
    pauseAhead?: {
        nodeId: string;
        after: "frames" | "storyboard" | "picks" | "pilot";
        selfApproves?: true;
        songPart?: true;
        wholeWhen?: string;
    };
    endCardAsked?: true;
}
export type WorkflowRunProjection = Omit<WorkflowRun, "nodes"> & {
    nodes?: never;
};
export interface WorkflowRunStartResponse {
    runId: string;
    triggerRunId: string;
    warnings?: string[];
    launchVoices?: Array<{
        speaker: string;
        voiceId: string;
        label?: string;
    }>;
    format?: RunFormatProvenance;
    voice?: RunVoiceProvenance;
    advisories?: string[];
}
