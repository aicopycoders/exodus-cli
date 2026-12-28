import { type OrderFolder, type SavedPicture } from "./image-order-folder.js";
import type { ImageOrderDeps, OrderPicture } from "./image-order-wait.js";
export declare const versionNumber: ({ version }: SavedPicture) => number;
export declare const picturesOf: (orders: readonly OrderFolder[]) => (SavedPicture & {
    dir: string;
})[];
export declare function saveVersion(start: OrderFolder, picture: OrderPicture, bytes: Uint8Array, on: Pick<ImageOrderDeps, "download" | "cwd">): Promise<OrderFolder>;
