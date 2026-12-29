export interface OptionRules {
    takes: readonly string[];
    switches: readonly string[];
    repeats?: readonly string[];
    alsoCalled?: Record<string, string>;
    help: string;
    instead?: string;
}
export interface ReadOptions {
    values: Record<string, string>;
    many: Record<string, string[]>;
    on: Set<string>;
    words: string[];
}
export declare function closest(typed: string, options: readonly string[]): string | null;
export declare function leftEmpty(args: readonly string[], takes: readonly string[]): {
    error: string;
} | null;
export declare function readOptions(args: readonly string[], rules: OptionRules): ReadOptions | {
    error: string;
};
