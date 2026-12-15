type Flags = Record<string, string | boolean>;
export declare const memberHelp = "  exodus primer list --json\n  exodus primer show <id> [--json]   Read the text and updatedAt for an edit\n  exodus primer edit <id> --file \"text.md\" --expected-updated-at <updatedAt> [--json]\n  exodus primer default|archive|restore <id> [--json]\n  exodus primer add --no-follow-up --name <n> --file \"text.md\" [--json]\n    These changes skip automatic refresh. An identical add returns the saved copy.";
export declare function handlesGuide([action, id]: string[], flags: Flags): boolean;
export declare function runGuide([action, rawId, extra]: string[], flags: Flags): Promise<void>;
export {};
