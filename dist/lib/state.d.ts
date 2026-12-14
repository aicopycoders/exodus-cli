import { resetStateWarningsForTest } from "./layout.js";
export { resetStateWarningsForTest };
export declare function findWorkspaceRoot(): string;
export interface StateFileInspection {
    status: "missing" | "ok" | "invalid";
    path: string;
    error?: string;
}
export declare function inspectStateFile(root?: string): StateFileInspection;
export declare function getActiveBrand(): string | null;
export declare function setActiveBrand(slug: string): void;
export declare function clearActiveBrand(): void;
export declare function getLayoutVersion(): number | null;
export declare function setLayoutVersion(version: number): void;
export declare function getScaffoldVersion(root?: string): string | null;
export declare function setScaffoldVersion(version: string, root?: string): void;
export declare function getManagedSkills(root?: string): string[] | null;
export declare function setManagedSkills(skills: string[], root?: string): void;
export declare function getSkillHashes(root?: string): Record<string, string>;
export declare function setSkillHashes(hashes: Record<string, string>, root?: string): void;
export declare function getCrashReportingPath(root?: string): string;
export declare function getCrashReporting(root?: string): boolean | null;
export declare function setCrashReporting(enabled: boolean, root?: string): void;
export declare function getReportsNoticeAt(root?: string): number | null;
export declare function setReportsNoticeAt(at: number, root?: string): void;
