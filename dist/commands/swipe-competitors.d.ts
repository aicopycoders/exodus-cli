export declare function competitorCommand(args: string[]): {
    action: string;
    words: string[];
} | null;
export declare function competitors(action: string, words: string[]): Promise<void>;
