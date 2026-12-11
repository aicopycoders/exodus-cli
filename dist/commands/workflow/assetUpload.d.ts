import type { WorkflowMediaType } from "./catalogTypes.js";
import { type WorkflowRunDeps } from "./deps.js";
export declare const ASSET_UPLOAD_POLICY: Record<WorkflowMediaType, {
    mimeByExtension: Record<string, string>;
    maxBytes: number;
    accepts: string;
}>;
export declare function sizeLabel(bytes: number): string;
export declare function acceptedLabel(assetType: WorkflowMediaType | undefined): string;
export declare function looksLikePath(value: string): boolean;
export interface PlannedAssetUpload {
    field: string;
    filePath: string;
    name: string;
    size: number;
    mime: string;
    family: WorkflowMediaType;
}
export declare function planAssetUpload(field: string, filePath: string, size: number, assetType: WorkflowMediaType | undefined, deps: WorkflowRunDeps): PlannedAssetUpload;
export declare function pushAssetFile(plan: PlannedAssetUpload, deps: WorkflowRunDeps): Promise<{
    assetId: string;
    mediaType: WorkflowMediaType;
}>;
export declare function looksLikeFileArgument(value: string, deps: WorkflowRunDeps): boolean;
