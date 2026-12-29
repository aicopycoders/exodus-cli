import { type ApiResponse } from "./client.js";
import type { Brand, ImageOrderDeps } from "./image-order-wait.js";
import type { AdSource } from "./swipe-ask.js";
export declare const TEXT_PATH = "/api/v2/swipe/text";
export declare const IMAGE_PATH = "/api/v2/swipe/image";
export declare const ADS_PATH = "/api/v2/swipe/ads";
export declare const UPLOAD_URL_PATH = "/api/v2/swipe/ads/upload-url";
export declare const RUNS_PATH = "/api/v2/swipe/runs";
export interface SwipeAdDeps extends Omit<ImageOrderDeps, "post"> {
    post: (path: string, body: unknown, brand?: Brand) => Promise<ApiResponse<unknown>>;
    upload: (url: string, bytes: Uint8Array, contentType: string) => Promise<string>;
    readBytes: (file: string) => Uint8Array;
}
export declare function defaultSwipeAdDeps(): SwipeAdDeps;
export declare const NO_SWIPE = "This dashboard doesn't have the command-line swipe yet (it needs the COP-467 update). Swipe on the dashboard for now.";
export declare function errorLine(res: ApiResponse<unknown>): string;
export declare function readPicture(file: string, deps: Pick<SwipeAdDeps, "readBytes">): {
    bytes: Uint8Array;
    mime: string;
} | {
    error: string;
};
export declare function resolveAd(source: AdSource, deps: SwipeAdDeps): Promise<{
    swipeAdId: string;
    note?: string;
} | {
    error: string;
}>;
export interface SwipeRunView {
    runId: string;
    kind: "text" | "image";
    status: string;
    isTerminal: boolean;
    total: number | null;
    done: number;
    error: string | null;
    partial: string | null;
    wholeAdId: string | null;
    swipes: {
        level: string;
        n: number;
        piece: string;
        copy: string;
    }[];
    images: SwipePicture[];
    levels?: {
        level: string;
        count: number;
    }[] | null;
    costCents?: number | null;
    neverStarted?: true;
}
export interface SwipePicture {
    url: string;
    label: string | null;
    id?: string;
    level?: string | null;
    n?: number | null;
    angle?: string | null;
    lines?: {
        theirs: string;
        ours: string | null;
    }[];
    costCents?: number | null;
}
