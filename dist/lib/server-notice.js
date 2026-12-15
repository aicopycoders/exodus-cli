import fs from "node:fs";
import path from "node:path";
import { describeServer } from "./backend-hint.js";
import { findParentRoot, readStateFile } from "./layout.js";
const LIVE_HOST = "accomplished-tapir-106.convex.site";
let enabled = false;
let readOnly = false;
let said = false;
export function enableServerNotice(options) {
    readOnly = options?.readOnly ?? false;
    enabled = true;
}
export function resetServerNoticeForTest() {
    enabled = false;
    readOnly = false;
    said = false;
}
function hostOf(apiUrl) {
    try {
        return new URL(apiUrl).host;
    }
    catch {
        return apiUrl;
    }
}
export function serverName(apiUrl) {
    const named = describeServer(apiUrl);
    return named === "custom Exodus server" ? `another Exodus server (${hostOf(apiUrl)})` : named;
}
export function serverNoticeLine(apiUrl, lastHost) {
    const host = hostOf(apiUrl);
    const isLive = host === LIVE_HOST || host === LIVE_HOST.replace(/\.site$/, ".cloud");
    if (lastHost && lastHost !== host) {
        return `Note: this folder now talks to ${serverName(apiUrl)}. Last time it was ${serverName(`https://${lastHost}`)}. The server comes from EXODUS_API_URL in your .env.`;
    }
    if (!isLive)
        return `Server: ${serverName(apiUrl)}.`;
    return null;
}
export function noteServer(apiUrl, write = (line) => console.error(line)) {
    if (!enabled || said || !apiUrl)
        return;
    said = true;
    const root = findParentRoot();
    let lastHost;
    try {
        const last = readStateFile(root).lastServerHost;
        lastHost = typeof last === "string" && last ? last : undefined;
    }
    catch {
        lastHost = undefined;
    }
    const line = serverNoticeLine(apiUrl, lastHost);
    if (readOnly) {
        if (line)
            write(lastHost && lastHost !== hostOf(apiUrl)
                ? "This folder now talks to a different Exodus server."
                : "This folder uses a custom or development Exodus server.");
        return;
    }
    if (line)
        write(line);
    const host = hostOf(apiUrl);
    if (host === lastHost)
        return;
    const stateDir = path.join(root, ".exodus");
    if (!fs.existsSync(stateDir))
        return;
    try {
        const statePath = path.join(stateDir, "state.json");
        const current = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, "utf-8")) : {};
        if (current === null || typeof current !== "object" || Array.isArray(current))
            return;
        fs.writeFileSync(statePath, JSON.stringify({ ...current, lastServerHost: host }, null, 2) + "\n", "utf-8");
    }
    catch {
    }
}
