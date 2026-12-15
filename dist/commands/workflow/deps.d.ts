import { type ApiResponse } from "../../lib/client.js";
import { type PollOptions, type PollResult } from "../../lib/poll.js";
import type { VoiceMap } from "../workflow-video-read.js";
export interface WorkflowRunDeps {
    get: (path: string) => Promise<ApiResponse<unknown>>;
    getText: (path: string) => Promise<ApiResponse<string>>;
    post: (path: string, body: unknown) => Promise<ApiResponse<unknown>>;
    readFile: (path: string) => string;
    readWorkflowFile?: (path: string) => string;
    writeFile: (path: string, text: string) => void;
    poll: (opts: PollOptions) => Promise<PollResult>;
    mkdirp?: (dir: string) => void;
    downloadToFile?: (url: string, path: string) => Promise<void>;
    postDashboard?: (path: string, body: unknown, opts?: {
        timeoutMs?: number;
    }) => Promise<ApiResponse<unknown>>;
    dashboardUrl?: string;
    statFile?: (filePath: string) => {
        size: number;
    } | null;
    readFileBytes?: (filePath: string) => Uint8Array;
    uploadBytes?: (uploadUrl: string, contentType: string, bytes: Uint8Array) => Promise<{
        ok: boolean;
        status: number;
        storageId?: string;
        body?: string;
    }>;
}
export interface FlowResult {
    code: number;
    lines: string[];
}
export interface RunFlowOptions {
    inputs: Record<string, string>;
    fill?: string;
    autoApprove?: boolean;
    imageRigOverrides?: Record<string, unknown>;
    voices?: VoiceMap;
    voiceTreatment?: VoiceTreatmentBody;
    wait: boolean;
    json: boolean;
    out?: string;
    onProgressLine?: (line: string) => void;
    onWarningLine?: (line: string) => void;
}
export declare const LIST_PATH = "/api/v2/workflows";
export declare const RUN_PATH = "/api/v2/workflows/run";
export declare const STATUS_PATH = "/api/v2/workflow";
export declare const EXPORT_PATH = "/api/v2/workflows/export";
export declare const IMPORT_PATH = "/api/v2/workflows/import";
export declare const DESCRIBE_PATH = "/api/v2/workflows/describe";
export declare const ASSET_UPLOAD_URL_PATH = "/api/v2/workflows/asset-upload-url";
export declare const ASSETS_PATH = "/api/v2/workflows/assets";
export declare const CATALOG_PATH = "/api/v2/workflows/catalog";
export declare const TRIGGERS_SET_ENABLED_PATH = "/api/v2/workflows/triggers/set-enabled";
export declare const TRIGGERS_FIRE_PATH = "/api/v2/workflows/triggers/fire";
export declare const TEMPLATES_PATH = "/api/v2/workflows/templates";
export declare const SCHEMA_PATH = "/api/v2/workflows/schema";
export declare const VERSIONS_PATH = "/api/v2/workflows/versions";
export declare const VERSIONS_CAP = 50;
export declare const INBOX_PATH = "/api/v2/workflow/inbox";
export declare const APPROVE_PATH = "/api/v2/workflow/approve";
export declare const CANCEL_PATH = "/api/v2/workflow/cancel";
export declare const ANSWER_PATH = "/api/v2/workflow/answer";
export declare const REPAIR_RETRY_PATH = "/api/v2/workflow/repair/retry";
export declare const REPAIR_SKIP_PATH = "/api/v2/workflow/repair/skip";
export declare const CHECKPOINT_RETRY_PATH = "/api/v2/workflow/checkpoint/retry";
export declare const CHECKPOINT_EDIT_PATH = "/api/v2/workflow/checkpoint/edit";
export declare const CHECKPOINT_RESOLVE_ITEMS_PATH = "/api/v2/workflow/checkpoint/resolve-items";
export declare const RUN_PAGE_PREFIX = "/runs/";
export declare function defaultMkdirp(dir: string): void;
export declare function defaultDownloadToFile(url: string, path: string): Promise<void>;
export declare function readInputFile(file: string): string;
export declare const defaultDeps: WorkflowRunDeps;
export interface VoiceTreatmentBody {
    path: string;
    describe?: Record<string, string>;
}
