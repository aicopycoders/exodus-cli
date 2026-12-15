import { type Channel } from "./channel.js";
export declare const START_PATH = "/api/cli/device/start";
export declare const POLL_PATH = "/api/cli/device/poll";
export declare const PENDING_FILE: string;
export declare const AGENT_WAIT_MS = 90000;
export declare const SERVER_AGENT_IDS: ReadonlySet<string>;
export interface DeviceStart {
    device_code: string;
    user_code: string;
    verification_uri: string;
    verification_uri_complete: string;
    expires_in: number;
    interval: number;
}
export interface PendingLogin {
    deviceCode: string;
    userCode: string;
    link: string;
    dashboard: string;
    interval: number;
    expiresAt: number;
    newKey?: boolean;
}
export type PollOutcome = {
    kind: "key";
    key: string;
    apiUrl: string | null;
    label: string | null;
} | {
    kind: "waiting";
} | {
    kind: "needs_match";
    message: string;
} | {
    kind: "wrong_match";
    triesLeft: number | null;
} | {
    kind: "ended";
    error: string;
    message: string;
} | {
    kind: "not_here";
} | {
    kind: "lost";
    message: string;
} | {
    kind: "failed";
    message: string;
};
export interface DeviceDeps {
    fetch: typeof fetch;
    sleep: (ms: number) => Promise<void>;
    now: () => number;
}
export declare function setupDashboardUrl(opts: {
    override?: string;
    apiUrl?: string | null;
    channel?: Channel;
}): string | null;
export declare function isOwnLink(link: string, dashboard: string): boolean;
export declare function computerName(raw?: string): string;
export type StartOutcome = {
    kind: "started";
    start: DeviceStart;
} | {
    kind: "not_here";
} | {
    kind: "failed";
    message: string;
};
export declare function startDeviceLogin(deps: DeviceDeps, dashboard: string, agent: string): Promise<StartOutcome>;
export declare function pollOnce(deps: DeviceDeps, pending: PendingLogin, match?: number): Promise<PollOutcome & {
    interval?: number;
}>;
export declare function pollUntilAnswer(deps: DeviceDeps, pending: PendingLogin, waitMs: number, match?: number, opts?: {
    waitFirst?: boolean;
}): Promise<PollOutcome | {
    kind: "timeout";
}>;
export declare function pendingPath(root: string): string;
export declare function pendingDir(root: string): string | null;
export declare function savePending(root: string, pending: PendingLogin | {
    ended: string;
}): void;
export declare function readPending(root: string, dashboard: string | null): PendingLogin | null;
export declare function clearEndedLogin(root: string): void;
export declare function loginStatus(root: string, now: number, dashboard: string | null, keyWorks?: boolean): string | null;
export declare function clearPending(root: string): void;
export declare function openBrowser(link: string, env?: NodeJS.ProcessEnv, platform?: NodeJS.Platform): boolean;
