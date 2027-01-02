import { type ApiResponse } from "../lib/client.js";
import type { VideoDeps } from "./video-job-deps.js";
export declare const SWIPE_PATH = "/api/v2/video/swipe";
export declare function identifier(value: string, label: string): string;
type Options = {
    has(key: string): boolean;
    required(key: string): string;
    id(key: string): string;
    integer(key: string, min: number, max: number): number;
};
export declare function guideFields(p: Options): {
    guide: {
        version: string;
        run: string;
    };
} | {
    guide?: undefined;
};
export declare function feedbackInput(p: Options): {
    time?: number | undefined;
    score?: number | undefined;
    target?: string | undefined;
};
type Approval = {
    id: string;
    version: number;
};
export type ReviewFields = {
    ideas?: (Approval & {
        kind: "idea";
        name: string;
        text: string;
        refs: string[];
        url?: never;
    })[];
    ideaApproved?: Approval;
    filmApproved?: Approval;
};
export declare function reviewFields({ ideas, ideaApproved, filmApproved }: ReviewFields): {
    filmApproved?: {
        id: string;
        version: number;
    } | undefined;
    ideaApproved?: {
        id: string;
        version: number;
    } | undefined;
    ideas?: {
        kind: "idea";
        name: string;
        text: string;
        refs: string[];
        id: string;
        version: number;
    }[] | undefined;
};
export type DirectedFields = {
    plannedCents?: number | null;
    brief?: string;
    limits?: {
        min: number;
        max: number;
        voices: number;
    };
    feedback?: {
        at: number;
        requestId: string;
        target?: string;
        text: string;
        score?: number;
        time?: number;
        filmVersion?: number;
    }[];
};
export declare function feedbackLabel(n: NonNullable<DirectedFields["feedback"]>[number]): string;
export declare function directedFields({ brief, limits, feedback, plannedCents }: DirectedFields): {
    feedback?: {
        filmVersion?: number | undefined;
        time?: number | undefined;
        score?: number | undefined;
        target?: string | undefined;
        at: number;
        requestId: string;
        text: string;
    }[] | undefined;
    limits?: {
        min: number;
        max: number;
        voices: number;
    } | undefined;
    brief?: string | undefined;
    plannedCents?: number | null | undefined;
};
export type SwipeDeps = Pick<VideoDeps, "post" | "statFile" | "readFileBytes" | "uploadBytes"> & {
    dashboardUrl?: string;
    readGuide?(dir: ".claude" | ".agents"): string;
    readText(file: string): string;
    pull(route: string, out: string): Promise<void>;
};
export declare class SwipeError extends Error {
    readonly code?: "NO_VIDEO" | "SOURCE_PENDING" | "SCRIPT_REQUIRED" | undefined;
    constructor(message: string, code?: "NO_VIDEO" | "SOURCE_PENDING" | "SCRIPT_REQUIRED" | undefined);
}
export declare function checked(res: ApiResponse<unknown>): unknown;
type UploadKind = "ad" | "film" | "clip" | "picture" | "voice" | "source" | "proxy";
export declare function upload(file: string, kind: UploadKind, deps: SwipeDeps): Promise<{
    storageId: string;
    receiptId: string;
    sha256: string;
}>;
export declare const assetPath: (swipeId: string, id: string) => string;
export declare function memberDeps(deps: VideoDeps, brand: string): SwipeDeps;
export declare const modelNames: {
    happywan: string;
    "seedance-2.5": string;
    "seedance-2.6": string;
    "muse-video": string;
};
export declare const models: string[];
export declare const resolutions: readonly ["480p", "720p", "1080p"];
export declare function renderer(p: {
    has(key: string): boolean;
    required(key: string): string;
}): {
    model: string;
    resolution: string | undefined;
};
export declare function checkResolution(model: string, resolution?: string): void;
export declare const providerNotice: string;
export {};
