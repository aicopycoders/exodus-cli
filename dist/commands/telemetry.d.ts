export declare const helpText: string;
export interface TelemetryCommandOptions {
    root?: string;
    env?: Record<string, string | undefined>;
    log?: (line: string) => void;
    errorLog?: (line: string) => void;
    switchedOn?: boolean;
}
export declare function runTelemetry(subcommand: string | undefined, opts?: TelemetryCommandOptions): boolean;
export declare function run(): Promise<void>;
