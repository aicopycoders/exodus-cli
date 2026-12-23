export declare const MAX_VIDEO_FILE_BYTES: number;
export declare const VIDEO_MIME_BY_EXT: Readonly<Record<string, string>>;
export declare const isRecord: (value: unknown) => value is Record<string, unknown>;
export declare function safeNonEmpty(value: unknown): string | null;
