import type { SwipeAdDeps } from "./swipe-door.js";
import type { Which } from "./which-picture.js";
export declare const PICTURES_PATH = "/api/v2/image/pictures";
export declare const PICTURE_UPLOAD_PATH = "/api/v2/image/pictures/upload-url";
export type PictureDeps = SwipeAdDeps;
interface Picture {
    bytes: Uint8Array;
    mime: string;
}
export interface Upload {
    storageId: string;
    receiptId: string;
}
export declare function pictureFile(file: string, on: Pick<PictureDeps, "readBytes">): Picture | {
    error: string;
};
export declare function uploadPicture({ bytes, mime }: Picture, on: PictureDeps): Promise<Upload | {
    error: string;
}>;
export declare function notThere(named: string, on: Pick<PictureDeps, "post" | "sleep">): Promise<{
    error: string;
} | null>;
export declare function firstMissing(pictures: readonly Which[], on: PictureDeps): Promise<{
    error: string;
} | null>;
export declare function libraryPicture(which: Which, on: PictureDeps): Promise<{
    imageId: string;
} | {
    error: string;
}>;
export {};
