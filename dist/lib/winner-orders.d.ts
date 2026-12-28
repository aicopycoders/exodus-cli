export declare const WINNER_ORDERS: {
    readonly more: {
        readonly from: {
            readonly least: 1;
            readonly most: 45;
        };
        readonly most: 20;
        readonly usual: 4;
    };
    readonly blend: {
        readonly from: {
            readonly least: 2;
            readonly most: 8;
        };
        readonly most: 10;
        readonly usual: 1;
    };
};
export type WinnerOrder = keyof typeof WINNER_ORDERS;
export declare function wrongNumber(kind: WinnerOrder, pictures: number): string | null;
