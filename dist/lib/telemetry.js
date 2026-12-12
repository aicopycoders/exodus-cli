import { AsyncLocalStorage } from "node:async_hooks";
import { getTelemetryOptOutReason } from "./telemetry-opt-out.js";
import { getVersion } from "./version.js";
export const CLI_TELEMETRY_OFF_HEADER = "X-Exodus-Cli-Telemetry";
const SAFE_CLI_COMMAND_RE = /^[a-z][a-z0-9-]{0,31}$/;
const pollScopeStorage = new AsyncLocalStorage();
let activeCliCommand = null;
let cachedVersion = null;
let hasBuiltFirstRequest = false;
let cachedOptOut;
function telemetryOptOut() {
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
export function getActiveCliCommand() {
    return activeCliCommand;
}
export function resetCliTelemetryForTest() {
    activeCliCommand = null;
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
    if (!isFirstRequest) {
        headers["X-Exodus-Cli-Poll"] = "1";
    }
    return headers;
}
