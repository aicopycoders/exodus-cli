export interface ImageSize {
    width: number;
    height: number;
}
export declare function imageSizeFromBytes(bytes: Uint8Array): ImageSize | null;
