export interface DoctorCheckResult {
    ok: boolean;
    warn?: boolean;
    todo?: boolean;
    label: string;
    detail?: string;
    fix?: string;
}
export declare function checkStateFile(root?: string): DoctorCheckResult | null;
export declare function checkEnvPermissions(root?: string, platform?: NodeJS.Platform): DoctorCheckResult | null;
export declare function isInsideExodusRepo(cwd: string, pkgRoot: string): boolean;
export declare function hasConfiguredApiUrl(): boolean;
export declare function printDoctorResult(r: DoctorCheckResult): void;
export declare function printDoctorJson(results: DoctorCheckResult[]): void;
export declare function noAnswer(res: {
    status: number;
    data?: unknown;
}): string | null;
export declare const SETUP_FIX = "check EXODUS_API_URL and EXODUS_API_KEY in .env (or re-run `exodus init`) and your connection";
export interface DoctorNetworkCheckRunner {
    label: string;
    run: () => Promise<DoctorCheckResult | DoctorCheckResult[]>;
}
export declare function runDoctorNetworkChecks(runners: readonly DoctorNetworkCheckRunner[]): Promise<DoctorCheckResult[]>;
