import { type CliLogEntry } from "./cli-log.js";
import { type LastApiOutcome } from "./api-outcome.js";
import { type FeedbackPostResult } from "./feedback-post.js";
export declare const REPORT_TIMEOUT_MS = 2000;
export declare const PENDING_REPORTS_PER_RUN = 3;
export declare const PENDING_REPORT_MAX_AGE_MS: number;
export declare const FEEDBACK_CHILD_ENV = "EXODUS_FEEDBACK_CHILD";
export declare const REPORTS_NOTICE: string;
export type ReportKind = "cli-crash" | "command-failed" | "result-wrong";
export interface ProblemReport {
    kind: ReportKind;
    command: string;
    code?: string;
    jobId?: string;
    source?: "cli" | "skill";
}
export interface ReportContext {
    env?: Record<string, string | undefined>;
    cwd?: string;
    root?: string | null;
    fetchFn?: typeof fetch;
    timeoutMs?: number;
    version?: string;
    errorLog?: (line: string) => void;
    now?: () => number;
    activeBrand?: string | null;
    signal?: AbortSignal;
    unrefTimer?: boolean;
    creds?: {
        apiUrl: string;
        apiKey: string;
    };
}
type PostFailure = Extract<FeedbackPostResult, {
    ok: false;
}>["reason"];
export type SendReportResult = {
    sent: true;
    discarded?: true;
} | {
    sent: false;
    reason: "off" | "no_key" | "child" | PostFailure;
};
export declare function reportsOffReason(ctx?: ReportContext): string | null;
export declare function crashReportCode(error: unknown): string;
export declare function homeNoticePath(env?: Record<string, string | undefined>): string | null;
export declare function sendProblemReport(report: ProblemReport, ctx?: ReportContext): Promise<SendReportResult>;
export declare function sendCrashReport(error: unknown, ctx?: ReportContext): Promise<SendReportResult>;
export declare function commandFailedCode(entry: Pick<CliLogEntry, "status" | "code">): string;
export declare function buildRunEntry(command: string, exit: number, outcome: LastApiOutcome, at: number, cliVersion: string): CliLogEntry;
export declare function recordRunAtExit(exitCode: number | undefined, ctx?: ReportContext): void;
export declare function sendPendingReports(ctx?: ReportContext): Promise<number>;
export declare function resetProblemReportsForTest(): void;
export {};
