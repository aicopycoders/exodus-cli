import { type Channel } from "./channel.js";
export { LEGACY_RETIRED_SKILLS, writeSkills, writeSkillsWithReport, type RetiredSkillMove, type WriteSkillsOptions, type WriteSkillsResult, } from "./scaffold-skills.js";
export declare const ENV_SCAFFOLD = "# Exodus config \u2014 paste your dashboard .env block below this line.\n# Get it from your Exodus dashboard -> Settings -> Claude Code -> \"Copy .env block\".\n# ONE key covers every brand you own; switch brands with brand subfolders or\n# `npx @aicopycoders/exodus brand use <slug>`, never by editing this file.\n";
export declare function writeEnvScaffold(root: string, channel?: Channel): {
    created: boolean;
};
export declare function ensureGitignore(root: string): void;
export declare function writeReferences(root: string, srcOverride?: string, channel?: Channel): void;
export interface WriteDocsResult {
    written: string[];
    claudeMdBackup: string | null;
    agentsMdBackup: string | null;
    leftAlone: string[];
}
export declare function writeDocsWithReport(root: string, srcOverride?: string, channel?: Channel, now?: Date): WriteDocsResult;
export declare function writeDocs(root: string, srcOverride?: string, channel?: Channel): string[];
export declare function writeStandards(root: string, srcOverride?: string, channel?: Channel): {
    created: boolean;
};
export declare function ensureBaseDirs(root: string): void;
