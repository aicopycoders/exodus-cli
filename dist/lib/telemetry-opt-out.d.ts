export interface TelemetryOptOutInput {
    noTelemetryFlag?: boolean;
    env?: Record<string, string | undefined>;
    cwd?: string;
    root?: string;
    argv?: readonly string[];
}
export declare function takeNoTelemetryFlag(argv?: string[]): boolean;
export declare function getTelemetryOptOutReason(opts?: TelemetryOptOutInput): string | null;
