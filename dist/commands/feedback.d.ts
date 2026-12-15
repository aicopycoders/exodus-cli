import { type CliLogEntry } from "../lib/cli-log.js";
import { type FeedbackDoctorCheck } from "../lib/feedback-doctor.js";
import { type FeedbackCredentials } from "../lib/feedback-post.js";
import { type ReportContext } from "../lib/problem-report.js";
export declare const helpText: string;
export interface FeedbackDeps {
    argv: readonly string[];
    log: (line: string) => void;
    errorLog: (line: string) => void;
    credentials: () => {
        ok: true;
        creds: FeedbackCredentials;
    } | {
        ok: false;
        message: string;
    };
    fetchFn?: typeof fetch;
    readLog: () => CliLogEntry[];
    runDoctor: () => Promise<FeedbackDoctorCheck[] | null>;
    readSummary: (path: string) => {
        ok: true;
        text: string;
    } | {
        ok: false;
        error: string;
    };
    removeSummary: (path: string) => void;
    envValues?: () => string[];
    report?: ReportContext;
    timeoutMs?: number;
}
export declare const NOTE_TIMEOUT_MS = 15000;
export declare const HAND_REPORT_TIMEOUT_MS = 10000;
export declare function noteCredentials(): {
    ok: true;
    creds: FeedbackCredentials;
} | {
    ok: false;
    message: string;
};
export declare function runFeedback(deps: FeedbackDeps): Promise<number>;
export declare function run(): Promise<void>;
