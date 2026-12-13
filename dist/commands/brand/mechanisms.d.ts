type Flags = Record<string, string | boolean>;
export declare const MECHANISMS_HELP = "\n  exodus brand mechanisms [list] [--json]\n                                Show the brand's mechanisms (the same list as the web Mechanism tab)\n  exodus brand mechanisms add \"<text>\" [--name \"<short name>\"] [--json]\n                                Save a mechanism; the same one twice is kept once\n  exodus brand mechanisms edit <id> [--text \"<text>\"] [--name \"<name>\"] [--json]\n                                Change one (--name \"\" clears the name; ids come from list)\n  exodus brand mechanisms remove <id> [--json]\n                                Remove one\n  exodus brand mechanisms read-primer [--yes] [--again] [--json]\n                                Read the brand's Default primer for mechanisms, as the web tab does.\n                                One AI call on your own OpenRouter key: without --yes it shows the\n                                price and stops. --again reads a primer that was read already.\n                                It replaces the mechanisms an earlier read saved that nobody edited.";
export interface MechanismRow {
    _id: string;
    text: string;
    label: string | null;
    source: string;
    createdAt: string;
    updatedAt: string;
}
export interface MechanismsDeps {
    sleep: (ms: number) => Promise<void>;
    now: () => number;
}
export declare const READ_WAIT_MS: number;
export declare function mechanismsFailure(res: {
    status: number;
    data: {
        error?: string;
    };
}, fallback: string): string;
export declare function runMechanisms(args: string[], flags: Flags, deps?: MechanismsDeps): Promise<void>;
export {};
