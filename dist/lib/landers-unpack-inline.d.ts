export declare const INLINE_IMAGE_UNPACK_MIN_BYTES = 4096;
export interface UnpackInlineResult {
    html: string;
    changed: boolean;
    assets: Map<string, Uint8Array>;
    strippedRuntimeScripts: number;
    unpackedImages: number;
    unpackedFonts: number;
    unpackedStylesheets: number;
}
export interface StagedUnpackDir {
    dir: string;
    cleanup: () => Promise<void>;
}
export declare function unpackInlineHtml(html: string, entryPath?: string): UnpackInlineResult;
export declare function writeStagedUnpack(entryPath: string, unpacked: UnpackInlineResult, prefix?: string): Promise<StagedUnpackDir>;
