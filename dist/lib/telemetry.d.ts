export declare const CLI_TELEMETRY_OFF_HEADER = "X-Exodus-Cli-Telemetry";
export declare function setActiveCliCommand(command: string | null): void;
export declare function setCliAgent(agent: string | null): void;
export declare function getActiveCliCommand(): string | null;
export declare function resetCliTelemetryForTest(): void;
export declare function runInCliPollScope<T>(fn: () => Promise<T>): Promise<T>;
export declare function isInCliPollScope(): boolean;
export declare function getCliTelemetryHeaders(poll?: boolean): Record<string, string>;
