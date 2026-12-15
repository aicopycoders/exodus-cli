import { type FoundAgent } from "../lib/agents.js";
import { type SkillBackup, type SkillLeftAlone } from "../lib/scaffold-skills.js";
export declare const helpText: string;
export declare const BACKUP_AGENT_LINE = "Show the member their own lines from that copy and ask which to keep.";
export interface InitOptions {
    agents?: FoundAgent[];
}
export interface InitResult {
    existing: boolean;
    envCreated: boolean;
    skills: string[];
    prunedSkills: string[];
    skippedLinkedSkills: string[];
    retiredNotMoved: string[];
    docs: string[];
    claudeMdBackup: string | null;
    agentsMdBackup: string | null;
    guideFilesLeftAlone: string[];
    standardsCreated: boolean;
    agents: FoundAgent[];
    skillFolders: string[];
    skippedSkillFolders: string[];
    skillBackups: SkillBackup[];
    skillsLeftAlone: SkillLeftAlone[];
}
export declare function scaffoldInit(root: string, options?: InitOptions): InitResult;
export declare function skillReportLines(r: InitResult): string[];
export declare function restartLines(agents: readonly FoundAgent[]): string[];
export declare function syncBrands(root: string): Promise<{
    synced: string[];
} | {
    skipped: "no-key" | "api-error";
}>;
export declare function localRoot(root: string): string;
export declare function run(flags: Record<string, string | boolean>): Promise<void>;
