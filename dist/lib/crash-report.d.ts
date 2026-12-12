import { type CliCrashFrame } from "./crash-scrub.js";
import { type TelemetryOptOutInput } from "./telemetry-opt-out.js";
export declare const CLI_CRASH_REPORTS_SWITCHED_ON = false;
export declare const CLI_CRASH_TIMEOUT_MS = 2000;
export declare const CLI_CRASH_SENT_NOTICE = "Crash report sent (turn off: exodus telemetry off or EXODUS_NO_TELEMETRY=1).";
export interface CliCrashPayload {
    errorType: string;
    errorCode?: string;
    command: string;
    os: "win32" | "darwin" | "linux";
    arch: "x64" | "arm64" | "ia32" | "arm";
    nodeVersion: string;
    isCi: boolean;
    frames: CliCrashFrame[];
    message?: string;
}
export interface ReportCliCrashOptions {
    command?: string | null;
    noTelemetryFlag?: boolean;
    env?: Record<string, string | undefined>;
    cwd?: string;
    root?: string;
    pkgRoot?: string;
    fetchFn?: typeof fetch;
    timeoutMs?: number;
    version?: string;
    switchedOn?: boolean;
}
export interface ReportCliCrashResult {
    reported: boolean;
    reason: "accepted" | "switched_off" | "opted_out" | "no_key" | "relay_off" | "rejected" | "timeout" | "network_error";
}
export declare function getCliCrashOptOutReason(opts?: TelemetryOptOutInput): string | null;
export declare function resolveCliCrashCredentials(opts?: {
    env?: Record<string, string | undefined>;
    cwd?: string;
}): {
    apiUrl: string;
    apiKey: string;
} | null;
export declare function buildCliCrashPayload(error: unknown, opts?: ReportCliCrashOptions): CliCrashPayload;
export declare function reportCliCrash(error: unknown, opts?: ReportCliCrashOptions): Promise<ReportCliCrashResult>;
