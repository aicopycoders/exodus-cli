export declare const CLI_LOG_MAX_ENTRIES = 20;
export declare const CLI_LOG_MAX_BYTES: number;
export declare const CLI_LOG_FILE = "cli-log.json";
export interface CliLogEntry {
    command: string;
    exit: number;
    status?: number;
    code?: string;
    jobId?: string;
    at: number;
    cliVersion: string;
    reported?: boolean;
}
export declare function findExodusRoot(startDir?: string): string | null;
export declare function cliLogPath(root: string): string;
export declare function cleanCliLogEntry(raw: unknown): CliLogEntry | null;
export declare function readCliLog(root?: string | null): CliLogEntry[];
export declare function writeCliLog(entries: CliLogEntry[], root?: string | null): void;
export declare function appendCliLog(entry: CliLogEntry, root?: string | null): void;
export declare function markReported(at: number, sent: boolean, root?: string | null): void;
export declare function claimWaitingReports(ats: number[], root?: string | null): void;
export declare function markReportsSent(ats: number[], root?: string | null): void;
