import type { FlagOccurrence } from './args.js';
type Quote = {
    quoteToken: string;
    templateId: string;
    version: number;
    maxCostMicros: number;
    currency: 'USD';
};
export declare function savedBuild(flags: Record<string, string | boolean>, value: (key: string) => string, micros: (usd: string) => number, occurrences?: FlagOccurrence[]): Promise<import("./landers-api.js").Job | (Quote & {
    error?: string;
})>;
export {};
