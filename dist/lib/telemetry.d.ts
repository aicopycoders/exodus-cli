import { AsyncLocalStorage } from "node:async_hooks";
export declare const CLI_TELEMETRY_OFF_HEADER = "X-Exodus-Cli-Telemetry";
export declare function telemetryOptOut(): string | null;
export declare function setActiveCliCommand(command: string | null): void;
export declare function setCliAgent(agent: string | null): void;
export declare function getActiveCliCommand(): string | null;
export declare function resetCliTelemetryForTest(): void;
export declare function runInCliPollScope<T>(fn: () => Promise<T>): Promise<T>;
export declare function isInCliPollScope(): boolean;
export declare function getCliTelemetryHeaders(poll?: boolean): Record<string, string>;
export declare const videoRun: AsyncLocalStorage<{
    invocation: string;
    flow?: string;
    sheet: string;
}>;
export declare function fetchForCommand(url: string, init: RequestInit & {
    headers: Record<string, string>;
}): Promise<Response>;
