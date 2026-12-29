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
type FileReader = () => Promise<ArrayBuffer>;
export declare function checkUpload(source: UploadSource, requested?: string, added?: readonly FolderFile[]): Promise<{
    format: "folder" | "html" | "zip";
    bytes: ArrayBuffer;
    report: {
        removedMetadata?: string[] | undefined;
        page: string;
        files: string[];
        leftOut: string[];
        missing: string[];
        missingImages: string[];
        missingStylesheets: string[];
        missingLinks: string[];
        placeholderImages: string[];
    };
    title: string;
}>;
export declare function checkPackage(entry: string, format: UploadSource['format'], readers: ReadonlyMap<string, FileReader>): Promise<{
    bytes: ArrayBuffer;
    report: {
        removedMetadata?: string[] | undefined;
        page: string;
        files: string[];
        leftOut: string[];
        missing: string[];
        missingImages: string[];
        missingStylesheets: string[];
        missingLinks: string[];
        placeholderImages: string[];
    };
    title: string;
}>;
export declare function uploadPacket(source: UploadSource, requested?: string): Promise<ArrayBuffer>;
export {};
