import { AsyncLocalStorage } from "node:async_hooks";
import { EXODUS_HOSTS } from "./known-servers.js";
import { getTelemetryOptOutReason } from "./telemetry-opt-out.js";
import { getVersion } from "./version.js";
export const CLI_TELEMETRY_OFF_HEADER = "X-Exodus-Cli-Telemetry";
const SAFE_CLI_COMMAND_RE = /^[a-z][a-z0-9-]{0,31}$/;
const pollScopeStorage = new AsyncLocalStorage();
let activeCliCommand = null;
let cliAgent = null;
const SAFE_AGENT_RE = /^[a-z][a-z-]{1,23}$/;
let cachedVersion = null;
let hasBuiltFirstRequest = false;
let cachedOptOut;
export function telemetryOptOut() {
    if (cachedOptOut === undefined) {
        try {
            cachedOptOut = getTelemetryOptOutReason();
        }
        catch {
            cachedOptOut = "unreadable telemetry setting";
        }
    }
    return cachedOptOut;
}
function readCliVersion() {
    if (cachedVersion === null) {
        cachedVersion = getVersion();
    }
    return cachedVersion;
}
export function setActiveCliCommand(command) {
    if (typeof command === "string" && SAFE_CLI_COMMAND_RE.test(command)) {
        activeCliCommand = command;
    }
    else {
        activeCliCommand = null;
    }
}
export function setCliAgent(agent) {
    cliAgent = typeof agent === "string" && SAFE_AGENT_RE.test(agent) ? agent : null;
}
function currentAgent() {
    if (cliAgent)
        return cliAgent;
    const fromEnv = process.env.EXODUS_AGENT?.trim().toLowerCase();
    return fromEnv && SAFE_AGENT_RE.test(fromEnv) ? fromEnv : null;
}
export function getActiveCliCommand() {
    return activeCliCommand;
}
export function resetCliTelemetryForTest() {
    activeCliCommand = null;
    cliAgent = null;
    hasBuiltFirstRequest = false;
    cachedOptOut = undefined;
}
export function runInCliPollScope(fn) {
    return pollScopeStorage.run(true, fn);
}
export function isInCliPollScope() {
    return pollScopeStorage.getStore() === true;
}
export function getCliTelemetryHeaders(poll) {
    const isFirstRequest = !hasBuiltFirstRequest;
    hasBuiltFirstRequest = true;
    void poll;
    if (telemetryOptOut() !== null)
        return { [CLI_TELEMETRY_OFF_HEADER]: "off" };
    const headers = {
        "X-Exodus-Cli-Version": readCliVersion(),
    };
    if (activeCliCommand) {
        headers["X-Exodus-Cli-Command"] = activeCliCommand;
    }
    const agent = currentAgent();
    if (agent)
        headers["X-Exodus-Agent"] = agent;
    if (!isFirstRequest) {
        headers["X-Exodus-Cli-Poll"] = "1";
    }
    return headers;
}
export const videoRun = new AsyncLocalStorage();
export function fetchForCommand(url, init) {
    const run = videoRun.getStore();
    if (!run || !url.startsWith("https://") || !EXODUS_HOSTS.has(new URL(url).host))
        return fetch(url, init);
    init.headers["X-Exodus-Invocation"] = run.invocation;
    if (run.flow)
        init.headers["X-Exodus-Flow"] = run.flow;
    return fetch(url, init);
}
