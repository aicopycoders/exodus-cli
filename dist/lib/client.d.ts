import { type ActiveBrand } from "./layout.js";
import { normalizeBrandSlug, setCommandActiveBrand } from "./command-brand.js";
import { MISSING_API_KEY_MESSAGE, SETUP_REQUIRED_MESSAGE } from "./client-errors.js";
export { MISSING_API_KEY_MESSAGE, SETUP_REQUIRED_MESSAGE };
export interface ApiResponse<T> {
    ok: boolean;
    status: number;
    data: T;
    etag?: string;
    notModified?: boolean;
}
export declare function parseEnvFile(content: string): Record<string, string>;
export declare function apiRequestProblem(): string | null;
export declare function getApiUrl(): string;
export declare function getApiKey(): string;
export declare function apiKeySource(): string;
export { normalizeBrandSlug, setCommandActiveBrand };
export declare function reloadConfig(): void;
export declare function resetConfigCacheForTest(): void;
export declare function sendVideoHistory(report: object, activeBrandOverride: string): Promise<void>;
export declare function apiGet<T>(path: string, opts?: {
    skipActiveBrand?: boolean;
    activeBrandOverride?: string;
    expectedWorkspaceId?: string;
    ifNoneMatch?: string;
    poll?: boolean;
    redirect?: "error";
    signal?: AbortSignal;
}): Promise<ApiResponse<T>>;
export declare function apiGetText(path: string, opts?: {
    skipActiveBrand?: boolean;
    activeBrandOverride?: string;
}): Promise<ApiResponse<string>>;
export declare function apiPost<T>(path: string, body: unknown, opts?: {
    ccCommand?: string;
    activeBrandOverride?: string;
    expectedWorkspaceId?: string;
    workflowPicture?: Blob;
    copyImage?: Blob;
    redirect?: "error";
    signal?: AbortSignal;
}): Promise<ApiResponse<T>>;
export declare function resolveDashboardUrl(opts: {
    override?: string;
    apiUrl?: string;
}): string;
export declare function knownDashboardFor(apiUrl: string): string | null;
export declare function getDashboardUrl(): string;
export declare class DashboardSetupError extends Error {
}
export declare function getDashboardAttachment(path: string, selectedBrand?: boolean): Promise<Response>;
export declare class LandersBrandMismatchError extends Error {
    readonly code: "BRAND_MISMATCH";
    readonly localBrand?: string;
    readonly landersBrand: string;
    readonly requestedBrand?: string;
    constructor(message: string, meta: {
        localBrand?: string;
        landersBrand: string;
        requestedBrand?: string;
    });
}
export interface LandersBrandAlignmentInput {
    localActiveBrand?: ActiveBrand;
    keyWorkspaceId?: string | null;
    keyWorkspaceSlug?: string | null;
    keyWorkspaceName?: string | null;
    requestedBrand?: string | null;
}
export type LandersBrandAlignmentResult = {
    ok: true;
} | {
    ok: false;
    reason: string;
    localBrand?: string;
    landersBrand: string;
    requestedBrand?: string;
};
export declare function checkLandersBrandAlignment(input: LandersBrandAlignmentInput): LandersBrandAlignmentResult;
interface LandersContextBrand {
    id: string;
    name?: string;
    slug?: string;
}
interface LandersContextShape {
    workspaceId: string;
    brands?: ReadonlyArray<LandersContextBrand>;
}
export declare function assertLandersBrandMatchesActiveWorkspace(opts: {
    landersContext: LandersContextShape;
    requestedBrand?: string | null;
    localActiveBrand?: ActiveBrand;
    activeBrandOverride?: string;
}): Promise<string>;
export declare function apiGetDashboard<T>(path: string, opts?: {
    timeoutMs?: number;
    activeBrandOverride?: string;
    poll?: boolean;
}): Promise<ApiResponse<T>>;
export declare function apiPostDashboard<T>(path: string, body: unknown, opts?: {
    timeoutMs?: number;
    activeBrandOverride?: string;
    checkoutMultipart?: true;
}): Promise<ApiResponse<T>>;
export declare function apiDeleteDashboard<T>(path: string): Promise<ApiResponse<T>>;
export declare function apiPatchDashboard<T>(path: string, body: unknown): Promise<ApiResponse<T>>;
