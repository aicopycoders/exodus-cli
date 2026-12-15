export declare function guideText(value: string): string;
type Clean = (text: string) => string;
type Entry = {
    entryId?: string;
    kind?: string;
    heading: string;
    body: string;
    steps: string[];
    path: string;
    subcategory?: string;
    timeSensitive?: boolean;
    muxPlaybackId?: string | null;
    callDate?: string | null;
};
type Citation = {
    id: string;
    documentKey: string;
    documentTitle: string;
    date: string;
    section?: string;
    speakers: string[];
    startTimestamp?: string;
    endTimestamp?: string;
    excerpt: string;
    citedText?: string;
};
type Turn = {
    id: string;
    question: string;
    answer?: string;
    status?: string;
    createdAt?: number;
    citations?: Citation[];
};
type Release = {
    version: string;
    markdown: string;
};
export type Reply = {
    entries?: Entry[];
    history?: Turn[];
    hasMore?: boolean;
    releases?: Release[];
    id?: string;
    seen?: boolean;
    path?: string;
};
export declare function guideEntry(entry: Entry, clean: Clean): Entry;
export declare function guideTurn(turn: Turn, clean: Clean): Turn;
export declare function guideRelease(release: Release, clean: Clean): Release;
export {};
