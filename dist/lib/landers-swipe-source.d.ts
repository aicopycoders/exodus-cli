export type SavedSwipe = {
    source: string;
    entry?: string;
};
export declare function savedSwipeFlags(flags: Record<string, string | boolean>): SavedSwipe | undefined;
export declare function savedSwipeFile({ source, entry }: SavedSwipe): Promise<{
    bytes: Uint8Array<ArrayBuffer>;
    metadata: {
        size: number;
        contentType: string;
        sha256: string;
    };
}>;
