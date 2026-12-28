import type { FlagOccurrence } from "../lib/args.js";
declare const SOURCES: readonly ["gambit", "organic", "swipe"];
type Source = (typeof SOURCES)[number];
export declare const BANK_KEYS: {
    readonly gambit: "G";
    readonly organic: "O";
    readonly swipe: "S";
    readonly "ad-library": "A";
    readonly winners: "W";
    readonly comments: "C";
    readonly templates: "TM";
    readonly stories: "ST";
    readonly styles: "SY";
    readonly zeitgeist: "ZG";
    readonly niches: "NI";
    readonly misc: "MI";
    readonly research: "RS";
    readonly matrix: "MX";
    readonly vectors: "VE";
};
declare const LIST_SOURCES: (keyof typeof BANK_KEYS)[];
type ListSource = (typeof LIST_SOURCES)[number];
export declare function parseKeys(raw: string): string[] | null;
export type IdeaAction = {
    kind: "feedback";
    input: {
        list: true;
    } | {
        remove: string;
    } | {
        source: string;
        text: string;
    };
} | {
    kind: "add";
    hook: string;
    description: string;
    source: Source;
    sourceRef?: string;
    notes?: string;
} | {
    kind: "list";
    source?: ListSource;
    since?: string;
    status?: string;
    starred: boolean;
    limit?: number;
} | {
    kind: "note";
    key: string;
    notes: string;
} | {
    kind: "edit";
    key: string;
    description: string;
} | {
    kind: "write";
    keys: string[];
    awarenessLevel: string;
    variantCount?: number;
    stopAtHooks?: boolean;
} | {
    kind: "rm";
    key: string;
    hard: boolean;
} | {
    kind: "gambit";
    dump: string;
} | {
    kind: "organic";
    urls: string[];
    write: boolean;
    awarenessLevel: string;
    variantCount?: number;
    stopAtHooks?: boolean;
} | {
    kind: "swipe";
    limit?: number;
} | {
    kind: "error";
    message: string;
};
export declare function runsWillPauseAtHooks(stopAtHooks: boolean | undefined, savedPref: "manual" | "auto" | null): boolean;
export declare function resolveIdeaAction(positionals: string[], flags: Record<string, string | boolean>, occurrences?: FlagOccurrence[]): IdeaAction;
export {};
