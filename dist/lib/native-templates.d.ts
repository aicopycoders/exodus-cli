import type { ApiResponse } from "./client.js";
import { type KindOrdered } from "./image-order-lines.js";
import { type ImageOrderDeps } from "./image-order-wait.js";
export declare const IMAGE_CHOICES = "/api/v2/image/options";
export declare const beforeNatives: ({ status, data }: ApiResponse<unknown>) => boolean;
export declare function cantDraw({ kinds, phone }: {
    kinds: readonly KindOrdered[];
    phone?: string;
}, on: Pick<ImageOrderDeps, "get">): Promise<string | null>;
