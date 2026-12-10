import type { FlowResult, VideoDeps } from "./video-job-deps.js";
export declare const PRODUCTS_PATH = "/api/v2/video/job/products";
export declare const PRODUCTS_USAGE = "  exodus video products [--json]\n    This brand's products: each id (for --product), its name, and if it has a pack photo. A film needs one.";
export interface ProductRow {
    productId: string;
    name: string;
    hasPackPhoto: boolean;
}
export declare function productsCommand(args: readonly string[], deps: Pick<VideoDeps, "get">): Promise<FlowResult>;
export declare function runProductsCommand(args: readonly string[], deps: Pick<VideoDeps, "get">): Promise<void>;
