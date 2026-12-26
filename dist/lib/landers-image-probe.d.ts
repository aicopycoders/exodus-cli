export type ProbedImageFormat = 'webp' | 'png' | 'jpeg' | 'gif';
export type ProbedImageInfo = {
    format: ProbedImageFormat;
    width: number;
    height: number;
};
export declare const DOWNLOAD_IMAGE_MAX_EDGE = 1536;
export declare function expectedImageFormatForPath(filePath: string): ProbedImageFormat | null;
export declare function probeImageBytes(buf: Uint8Array): ProbedImageInfo | null;
