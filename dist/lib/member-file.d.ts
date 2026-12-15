export interface MemberFileRules {
    limit?: number;
    root?: string;
    rootName?: string;
}
export declare const tempFolders: {
    list: () => string[];
};
type Reason = "missing" | "unreadable" | "outside" | "broad" | "private";
export declare class MemberFileError extends Error {
    readonly reason: Reason;
    constructor(reason: Reason, message: string);
}
export declare const packageFileRules: (folder: string) => MemberFileRules;
export declare function readMemberBytes(file: string, rules?: MemberFileRules): Buffer<ArrayBuffer>;
export declare function readMemberText(file: string, rules?: MemberFileRules): string;
export declare function memberTextIfFile(value: string, rules?: MemberFileRules): string | undefined;
export declare function memberFileProblem(file: string, rules?: MemberFileRules): MemberFileError | undefined;
export declare function withFileRefusal<T>(work: () => T, onRefused: (sentence: string) => T): T;
export {};
