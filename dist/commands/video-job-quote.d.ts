export interface Quote {
    kind: string;
    line: string;
    maxCents: number;
    fake: boolean;
    formatSets?: string[];
    warnings?: string[];
    theirAdSeconds?: number;
    plannedSeconds?: number;
    byQuality?: Partial<Record<"480p" | "720p" | "1080p", number>>;
    byTier?: Partial<Record<"light" | "ultra", number>>;
    quoteId: string;
}
export declare const money: (cents: number) => string;
export declare function quoteLines(quote: Quote, again: (flag: string, id: string) => string): string[];
