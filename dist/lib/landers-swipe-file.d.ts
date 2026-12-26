import type { UploadPageLimit } from './landers-upload-archive.js';
export declare const swipePageLimit: UploadPageLimit;
export declare const swipeFileLimits: {
    readonly 'application/pdf': number;
    readonly 'text/html': number;
};
export declare const pdfTooBig = "Choose a PDF up to 25 MB.";
export declare function swipeFileProblem(contentType: string, size: number): string | undefined;
