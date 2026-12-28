export declare const SCRIPT_RUN_KINDS: readonly ["hooks", "write", "ideas", "outline", "versions"];
export type ScriptRunKind = (typeof SCRIPT_RUN_KINDS)[number];
export declare const outputOf: {
    readonly hooks: "hooks";
    readonly write: "scripts";
    readonly ideas: "ideas";
    readonly outline: "outline";
    readonly versions: "scripts";
};
export declare const needsGenesis: (kind: ScriptRunKind) => boolean;
export declare const takesOffer: (kind: ScriptRunKind) => kind is "write";
export declare const versionChoices: ({
    options: {
        name: string;
        id: string;
    }[];
    id: string;
    name: string;
    fixed?: undefined;
} | {
    options: {
        name: string;
        id: string;
    }[];
    id: string;
    name: string;
    fixed?: undefined;
} | {
    options: {
        name: string;
        id: string;
    }[];
    id: string;
    name: string;
    fixed: boolean;
})[];
export declare function changeName(change: string): string;
