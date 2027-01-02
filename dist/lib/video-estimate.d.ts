export type Prices = Record<string, number | null>;
export type Item = {
    what: string;
    count: number;
    refs?: number;
    drawn?: boolean;
    designLetters?: number;
};
type Input = {
    tool: string;
    subject?: string;
    look?: string;
    styleId?: string;
    refs: string[];
    lines?: string;
    design?: boolean;
    instrumental?: boolean;
    seconds?: number;
};
export declare function orderItem(o: Input): Item;
export declare function estimate(items: Item[], prices: Prices): {
    lines: {
        count: number;
        what: string;
        cents: number | null;
    }[];
    totalCents: number | null;
};
export {};
