import { type UploadPageChoice } from './landers-upload-archive.ts';
import type { UploadSource } from './landers-upload-source.js';
export type SavedFiles = ReadonlyMap<string, () => Promise<Uint8Array>>;
export declare const packedPageTooBig = "This page and its pictures are over 8 MB. Save a smaller copy and try again.";
export declare function savedPageChoices(pages: UploadPageChoice[]): UploadPageChoice[];
export declare function packSavedPage(files: SavedFiles, entry: string): Promise<Uint8Array<ArrayBuffer>>;
export declare function packSwipeSource(source: UploadSource, requested?: string): Promise<File>;
