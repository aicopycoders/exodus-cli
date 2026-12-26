type Flags = Record<string, string | boolean>;
export declare const wordsProgressSwitches: {
    'words-write': string[];
    'words-edit': string[];
    'words-approve': string[];
    'words-place': string[];
    'words-confirm': string[];
};
export declare const wordsProgressHelp = "  exodus landers words-write --view MANUSCRIPT --request-key UUID --out QUOTE [--json]\n  exodus landers words-edit --view MANUSCRIPT --change CHANGE.json --request-key UUID --out QUOTE [--json]\n  exodus landers words-approve --view MANUSCRIPT --request-key UUID --yes [--json]\n  exodus landers words-place --view APPROVED_MANUSCRIPT --request-key UUID --out QUOTE [--image-model auto|flare|nano-banana-pro|seedream] [--json]\n  exodus landers words-confirm --quote QUOTE --yes --max-spend USD [--json]\nSave words-open --json to a file and review its document before approving. Approval never starts placement.\nWriting, changing and placement quote the Dashboard job ceiling; confirm only the original saved quote to start or recover its job.";
export declare function wordsProgressCommand(command: keyof typeof wordsProgressSwitches, flags: Flags, limit?: number, extraPositional?: string): Promise<string>;
export {};
