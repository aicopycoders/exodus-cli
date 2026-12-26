import { type UploadPageChoice, type UploadPageLimit, type ZipEntry } from "./landers-upload-archive.ts";
export type FolderFile = {
    path: string;
    file: File;
};
export type UploadSource = {
    name: string;
    filename: string;
    size: number;
    fileCount: number;
    pages: UploadPageChoice[];
} & ({
    format: "html";
    file: File;
} | {
    format: "zip";
    bytes: ArrayBuffer;
    entries: ZipEntry[];
} | {
    format: "folder";
    entries: FolderFile[];
});
export declare function prepareUploadSource(files: readonly File[], folder: boolean, limit?: UploadPageLimit): Promise<UploadSource>;
export declare function uploadFolderLimits(): (path: string, size: number) => void;
export declare function prepareUploadFolder(files: readonly FolderFile[], limit?: UploadPageLimit): UploadSource;
export declare function uploadPacket(source: UploadSource): Promise<ArrayBuffer>;
