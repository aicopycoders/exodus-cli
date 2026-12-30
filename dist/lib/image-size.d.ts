export interface ImageSize {
    width: number;
    height: number;
}
export declare function shownImageSizeFromBytes(bytes: Uint8Array): ImageSize | null;
export declare function imageSizeFromBytes(bytes: Uint8Array): ImageSize | null;
