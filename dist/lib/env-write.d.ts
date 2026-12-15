export declare const KEY_NAMES: readonly ["EXODUS_API_KEY", "VAD_API_KEY"];
export type KeyName = (typeof KEY_NAMES)[number];
export interface FolderKey {
    name: KeyName;
    key: string;
    apiUrl: string | null;
    apiUrlInFile: boolean;
}
export declare function envPathOf(root: string): string;
export declare function readFolderKey(root: string, env?: NodeJS.ProcessEnv): FolderKey | null;
export declare function readFolderApiUrl(root: string, env?: NodeJS.ProcessEnv): string | null;
export declare function lastFour(key: string): string;
export declare function tightenEnv(file: string): void;
export declare function writeKey(root: string, key: string, apiUrl: string, dead: FolderKey | null): void;
export declare function otherKeyLine(root: string): {
    name: KeyName;
    lastFour: string;
} | null;
export declare function ensureGitignoreLine(root: string, line: string): void;
export declare function folderProblem(root: string): string | null;
export declare function sameHost(a: string, b: string): boolean;
