import type { CliLogEntry } from "../lib/cli-log.js";
import type { FeedbackDoctorCheck } from "../lib/feedback-doctor.js";
import type { FeedbackPostResult } from "../lib/feedback-post.js";
export declare const MAX_NOTE_CHARS = 2000;
export declare const MAX_SUMMARY_CHARS = 2000;
export declare const MAX_SUMMARY_FILE_BYTES: number;
export declare const REPORT_KINDS_BY_HAND: readonly ["result-wrong"];
export interface FeedbackArgs {
    note: string;
    job?: string;
    summaryFile?: string;
    report?: string;
    json: boolean;
    log: boolean;
    doctor: boolean;
}
export declare function parseFeedbackArgs(argv: readonly string[]): {
    ok: true;
    args: FeedbackArgs;
} | {
    ok: false;
    error: string;
};
export declare function isEnvFileName(file: string): boolean;
export declare function isSummaryScratchFile(realFile: string, realScratchDirs: readonly string[]): boolean;
export declare function isJobId(value: string): boolean;
export declare function shortJobId(id: string): string;
export declare function scrubFeedbackText(raw: string, envValues?: readonly string[]): string;
export declare function cleanNote(raw: string, envValues?: readonly string[]): {
    ok: true;
    text: string;
} | {
    ok: false;
    error: string;
};
export declare function cleanSummary(raw: string, envValues?: readonly string[]): {
    text: string;
    cut: boolean;
};
export declare function wireLog(entries: readonly CliLogEntry[]): Array<Omit<CliLogEntry, "cliVersion" | "reported">>;
export interface NoteParts {
    text: string;
    summary?: string;
    summaryCut?: boolean;
    jobId?: string;
    cliLog?: ReturnType<typeof wireLog>;
    doctor?: FeedbackDoctorCheck[];
}
export declare function buildNoteBody(parts: NoteParts): Record<string, unknown>;
export declare function heldLine(parts: NoteParts): string;
export declare function failureReason(res: Extract<FeedbackPostResult, {
    ok: false;
}>, networkMessage: string): string;
