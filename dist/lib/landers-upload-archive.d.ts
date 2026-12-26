export declare const UPLOAD_LIMITS: {
    readonly archiveBytes: number;
    readonly totalBytes: number;
    readonly fileBytes: number;
    readonly htmlBytes: number;
    readonly fileCount: 512;
    readonly pathLength: 240;
    readonly compressionRatio: 200;
    readonly assets: 127;
    readonly previewCssBytes: number;
};
export declare function uploadFileType(format: "html" | "zip" | "folder"): {
    filename: string;
    contentType: string;
};
export declare const UPLOAD_WORDS: {
    readonly malformed: "Invalid ZIP. Choose a standard, unencrypted ZIP archive.";
    readonly uploadSize: `Choose a nonempty HTML file (up to ${number} MiB) or ZIP (up to ${number} MiB).`;
    readonly noHtml: "The package does not contain an HTML page.";
    readonly missingPage: "The selected HTML page is not in the package.";
    readonly choosePage: "Choose which HTML page to open.";
    readonly htmlSize: `The entry HTML must be nonempty and at most ${number} MiB.`;
    readonly archiveSize: `The ZIP is bigger than ${number} MiB.`;
    readonly entryCount: "A ZIP can contain at most 512 entries.";
    readonly conflictingNames: "Conflicting names in a ZIP entry.";
    readonly entryEncoding: "ZIP entry names must be valid UTF-8.";
    readonly specialFiles: "ZIP links and special files are not allowed.";
    readonly overlap: "ZIP entries overlap.";
    readonly assetCount: "Upload up to 127 assets plus one HTML page.";
    readonly unpackedSize: `This package unpacks to more than ${number} MiB.`;
    readonly cssSize: `This draft can preview up to ${number} MiB of CSS per package.`;
    readonly emptyHtml: "The entry HTML is empty.";
    readonly htmlEncoding: "The entry HTML must be valid UTF-8.";
};
export declare const UPLOAD_PATH_DIAGNOSTIC: {
    readonly unsafe: "Unsafe package path: ";
    readonly duplicate: "Duplicate package path: ";
    readonly fileAndFolder: "A ZIP file is also used as a folder: ";
    readonly contents: "Invalid or oversized ZIP contents: ";
    readonly checksum: "ZIP length or checksum mismatch: ";
    readonly expansion: "ZIP expansion limit exceeded: ";
};
export declare class LanderUploadError extends Error {
}
export declare function uploadFailureWords(message: string): string | undefined;
export declare function uploadPath(raw: string): string;
export type UploadPageChoice = {
    path: string;
    size: number;
};
export declare function uploadPageChoices(files: readonly UploadPageChoice[]): UploadPageChoice[];
export type UploadPageLimit = {
    bytes: number;
    words: string;
};
export declare function selectUploadPage(candidates: readonly UploadPageChoice[], requested?: string, limit?: UploadPageLimit): string;
export declare function crc32(bytes: Uint8Array, previous?: number): number;
export type ZipEntry = {
    path: string;
    start: number;
    compressed: number;
    size: number;
    crc: number;
    method: 0 | 8;
    directory: boolean;
};
export declare function inspectUploadZip(bytes: Uint8Array): ZipEntry[];
