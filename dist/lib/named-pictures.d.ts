import { type Home, type OrderRecord } from "./image-order-folder.js";
import { type ImageSize } from "./image-size.js";
import { type PictureDeps, type Upload } from "./library-picture.js";
import type { AddedKind } from "./picture-change.js";
import type { AddedPicture } from "./picture-ask.js";
import { type Which } from "./which-picture.js";
export interface Named {
    sources: Which[];
    added: {
        which: Which;
        as?: AddedKind;
    }[];
    size?: ImageSize;
    drawn?: {
        bytes: Uint8Array;
        mime: string;
    };
    mark: string;
}
export declare function namePictures({ pictures, added, drawn }: {
    pictures: string[];
    added: AddedPicture[];
    drawn?: string;
}, home: Home, on: PictureDeps, without?: string): Named | {
    error: string;
};
export declare const NOT_SENT = "not-sent-yet";
export interface Sent {
    imageIds?: string[];
    added: {
        imageId: string;
        as?: AddedKind;
    }[];
    size?: ImageSize;
    drawn?: Upload;
}
export declare function forPrice({ sources, added, size, drawn }: Named): Sent;
export declare function sendPictures({ sources, added, drawn }: Named, on: PictureDeps): Promise<Sent & {
    imageIds: string[];
} | {
    error: string;
}>;
export declare function sentBefore({ asked: { imageId, imageIds, added, mark, sketch } }: OrderRecord): Partial<Sent>;
export declare const folderOf: (imageId: string | undefined, home: Home, cwd: string) => string | undefined;
