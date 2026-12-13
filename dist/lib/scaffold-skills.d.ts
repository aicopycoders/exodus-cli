import { type Channel } from "./channel.js";
export declare const LEGACY_RETIRED_SKILLS: readonly string[];
export declare function stampTree(dir: string, channel: Channel): void;
export declare const CLAUDE_SKILLS = ".claude/skills";
export declare const AGENTS_SKILLS = ".agents/skills";
export declare const GROK_SKILLS = ".grok/skills";
export interface WriteSkillsOptions {
    allowLegacyPrune?: boolean;
    now?: Date;
    copySkill?: (srcPath: string, targetPath: string) => void;
    moveSkill?: (fromPath: string, toPath: string) => void;
    extraFolders?: readonly string[];
}
export interface RetiredSkillMove {
    name: string;
    backupPath: string;
}
export interface SkillBackup {
    name: string;
    folder: string;
    backupPath: string;
}
export interface SkillLeftAlone {
    name: string;
    folder: string;
    reason: "other" | "no-backup";
}
export interface WriteSkillsResult {
    written: string[];
    pruned: string[];
    retiredMoves: RetiredSkillMove[];
    skippedLinks: string[];
    notMoved: string[];
    folders: string[];
    skippedFolders: string[];
    backups: SkillBackup[];
    leftAlone: SkillLeftAlone[];
    retiredOtherMoves: RetiredSkillMove[];
}
export declare function writeSkillsWithReport(root: string, srcOverride?: string, channel?: Channel, options?: WriteSkillsOptions): WriteSkillsResult;
export declare function writeSkills(root: string, srcOverride?: string, channel?: Channel): string[];
