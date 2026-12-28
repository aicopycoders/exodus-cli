export declare const SPOKEN_LABEL: RegExp;
export declare const LONE_LABEL: RegExp;
export declare const CUE_LINE: RegExp;
export declare const SHOUTED_CUE: RegExp;
export declare const NOTES_PART: RegExp;
export declare const CAST: RegExp;
export declare const ABOUT_FILM: RegExp;
export declare const AD_HEADING: RegExp;
export declare function withoutDirections(line: string): {
    line: string;
    dropped: number;
};
export declare function timings(lines: readonly string[]): (line: string) => string | null;
export interface Turn {
    name: string;
    aside: boolean;
    said: string;
}
export declare function turnOf(line: string): Turn | null;
export declare const castNames: (line: string) => string[];
export declare function speakers(turns: readonly Turn[], cast: readonly string[], lineCount: number): Set<string>;
