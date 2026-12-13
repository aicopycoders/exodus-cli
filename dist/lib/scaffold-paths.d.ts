import fs from "node:fs";
export declare function isSafeSkillName(name: string): boolean;
export declare function isInsideDir(parentReal: string, childReal: string): boolean;
export declare function assertPathWithinRoot(root: string, targetPath: string, label: string): {
    realRoot: string;
    realTarget: string;
};
export declare function retiredSkillsDir(root: string, realRoot: string): string | null;
export declare function uniqueBackupPath(retiredDir: string, skillName: string, dateStamp: string, sep?: string): string;
export declare function safeExistingDir(dest: string, realDest: string, name: string): boolean;
export declare function lstatOrNull(p: string): fs.Stats | null;
export declare function sharedFolder(root: string, realRoot: string, folder: string): string | null;
export declare function realDir(root: string, realRoot: string, parts: readonly string[]): string | null;
export declare function backupsDir(root: string, realRoot: string, sub?: string): string | null;
