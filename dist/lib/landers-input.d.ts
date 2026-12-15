import type { Ask } from './landers-api.js';
export declare function pick<T>(label: string, items: T[], display: (item: T) => string): Promise<T>;
export declare function text(label: string): Promise<string>;
export declare function promptAnswer(ask: Ask | null): Promise<string | undefined>;
export declare function readPictureFile(value: string): Promise<{
    filename: string;
    contentType: string;
    base64: string;
}>;
export declare function answerFor(ask: Ask | null, value: string | undefined): Promise<string | {
    filename: string;
    contentType: string;
    base64: string;
} | undefined>;
