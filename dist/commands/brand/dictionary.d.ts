export interface DictionaryRow {
    word: string;
    saidAs: string;
}
export interface DictionaryListResponse {
    brand: string;
    rows: DictionaryRow[];
    error?: string;
}
export interface DictionarySetResponse {
    brand: string;
    row: DictionaryRow;
    was: DictionaryRow | null;
    usedFor?: string[];
    hardWord?: "long" | "product-text";
    error?: string;
}
export declare function dictionaryUsedLine(usedFor: string[] | undefined, hardWord?: "long" | "product-text"): string;
