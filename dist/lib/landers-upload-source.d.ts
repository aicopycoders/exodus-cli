import { type UploadPageChoice, type ZipEntry } from "./landers-upload-archive.js";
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
export declare function prepareUploadSource(files: readonly File[], folder: boolean): Promise<UploadSource>;
export declare function prepareUploadFolder(files: readonly FolderFile[]): UploadSource;
export declare function uploadPacket(source: UploadSource): Promise<ArrayBuffer>;
