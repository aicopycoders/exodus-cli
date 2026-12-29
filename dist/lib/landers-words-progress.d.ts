type Flags = Record<string, string | boolean>;
export declare const wordsProgressSwitches: {
    'words-write': string[];
    'words-edit': string[];
    'words-approve': string[];
    'words-place': string[];
    'words-confirm': string[];
};
export declare const wordsProgressHelp: string;
export declare function wordsProgressCommand(command: keyof typeof wordsProgressSwitches, flags: Flags, limit?: number, extraPositional?: string): Promise<string>;
export {};
