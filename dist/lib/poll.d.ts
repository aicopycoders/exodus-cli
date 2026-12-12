export interface PollOptions {
    path: string;
    intervalMs?: number;
    timeoutMs?: number;
    terminalStatuses?: string[];
    onProgress?: (data: Record<string, unknown>) => void;
    isDone?: (data: Record<string, unknown>) => boolean;
    sleep?: (ms: number) => Promise<void>;
    now?: () => number;
}
export interface CheckFirstLoopOptions<T> {
    timeoutMs: number;
    stepMs: number | ((checksDone: number, elapsedMs: number) => number);
    check: (attempt: number) => Promise<{
        done: true;
        value: T;
    } | {
        done: false;
    }>;
    sleep?: (ms: number) => Promise<void>;
    now?: () => number;
}
export type CheckFirstLoopResult<T> = {
    timedOut: false;
    value: T;
    checks: number;
} | {
    timedOut: true;
    checks: number;
};
export interface PollResult {
    ok: boolean;
    data: Record<string, unknown>;
    timedOut: boolean;
}
export declare function pollCheckFirst<T>(opts: CheckFirstLoopOptions<T>): Promise<CheckFirstLoopResult<T>>;
export declare function pollUntilDone(opts: PollOptions): Promise<PollResult>;
