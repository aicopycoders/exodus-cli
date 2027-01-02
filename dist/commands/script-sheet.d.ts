type Card = {
    start: number;
    end: number;
    words: string;
};
export type SheetCopy = {
    lines: (Card & {
        speaker: string;
    })[];
    cards: Card[];
    summary: string;
    loss: string;
    paidCents: number;
};
export type SheetRun = {
    runId: string;
    page: string;
} & ({
    working: true;
} | {
    failure: string;
    paidCents: number;
    maybePaidCents: number;
} | (SheetCopy & {
    scriptId: string;
    revision: number;
}));
type Quote = {
    page: string;
    quoteId: string;
    usualCents: number;
    highestCents: number;
};
type Result = {
    code: number;
    lines: string[];
    facts: object;
};
export declare function sheetCopy(copy: SheetCopy): SheetCopy;
export declare function copyLines(copy: SheetCopy): string[];
export declare function sheetQuote(answer: Quote, args: string[]): Result;
export declare function sheetAnswer(answer: SheetRun, wait: boolean, read: (id: string, sheet: string) => Promise<SheetRun | null>): Promise<Result>;
export type SheetResponse = Quote | SheetRun;
export {};
