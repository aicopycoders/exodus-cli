import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { getChannel, pkgRef } from "./channel.js";
import { knownDashboardFor, resolveDashboardUrl } from "./client.js";
import { signInRefusal } from "./known-servers.js";
import { realDir } from "./scaffold-paths.js";
import { getCliTelemetryHeaders } from "./telemetry.js";
import { getVersion } from "./version.js";
export const START_PATH = "/api/cli/device/start";
export const POLL_PATH = "/api/cli/device/poll";
export const PENDING_FILE = path.join(".exodus", "pending-login.json");
export const AGENT_WAIT_MS = 90_000;
const REQUEST_TIMEOUT_MS = 30_000;
const DEV_DASHBOARD = "https://dev.xo.copycoders.ai";
export const SERVER_AGENT_IDS = new Set(["claude-code", "codex", "cursor", "antigravity"]);
export function setupDashboardUrl(opts) {
    if (opts.override)
        return resolveDashboardUrl({ override: opts.override });
    if (opts.apiUrl)
        return knownDashboardFor(opts.apiUrl);
    return (opts.channel ?? getChannel()) === "beta" ? DEV_DASHBOARD : resolveDashboardUrl({});
}
const NOT_SENT_CODES = new Set([
    "ECONNREFUSED",
    "ENOTFOUND",
    "EAI_AGAIN",
    "ENETUNREACH",
    "EHOSTUNREACH",
    "UND_ERR_CONNECT_TIMEOUT",
]);
function neverSent(err) {
    const cause = err?.cause;
    return typeof cause?.code === "string" && NOT_SENT_CODES.has(cause.code);
}
const LOST = "The dashboard's answer did not arrive. Setup does not ask twice: a second ask switches off a key the first one " +
    "may have made. Nothing was saved in .env.";
export function isOwnLink(link, dashboard) {
    try {
        const a = new URL(link);
        const b = new URL(dashboard);
        return a.protocol === b.protocol && a.host === b.host;
    }
    catch {
        return false;
    }
}
export function computerName(raw = os.hostname()) {
    const plain = raw.replace(/\.local$/i, "").replace(/[\p{C}<>]/gu, " ").replace(/\s+/g, " ").trim();
    return Array.from(plain).slice(0, 40).join("").trim() || "this computer";
}
function headers() {
    return { "Content-Type": "application/json", ...getCliTelemetryHeaders() };
}
async function postJson(deps, url, body) {
    const res = await deps.fetch(url, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    let data = {};
    try {
        const parsed = await res.json();
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
            data = parsed;
    }
    catch {
    }
    return { status: res.status, data };
}
export async function startDeviceLogin(deps, dashboard, agent) {
    const refusal = signInRefusal(dashboard);
    if (refusal)
        return { kind: "failed", message: refusal };
    let res;
    try {
        res = await postJson(deps, `${dashboard}${START_PATH}`, {
            agent,
            computer_name: computerName(),
            cli_version: getVersion(),
        });
    }
    catch {
        return { kind: "failed", message: `Could not reach ${dashboard}. Check the connection, then run npx ${pkgRef()} setup again.` };
    }
    if (res.status === 404)
        return { kind: "not_here" };
    const d = res.data;
    if (res.status !== 200 || typeof d.device_code !== "string" || typeof d.user_code !== "string") {
        const said = typeof d.error_description === "string" ? d.error_description : `HTTP ${res.status}`;
        return { kind: "failed", message: `The sign-in could not start (${said}).` };
    }
    const start = {
        device_code: d.device_code,
        user_code: d.user_code,
        verification_uri: String(d.verification_uri ?? ""),
        verification_uri_complete: String(d.verification_uri_complete ?? ""),
        expires_in: Number(d.expires_in) || 600,
        interval: Number(d.interval) || 5,
    };
    if (!isOwnLink(start.verification_uri_complete, dashboard) || !isOwnLink(start.verification_uri, dashboard)) {
        return { kind: "failed", message: `The sign-in link is not on ${dashboard}, so it was not opened. Nothing was made.` };
    }
    return { kind: "started", start };
}
const KEY_RE = /^vad_[A-Za-z0-9._-]+$/;
function plainUrl(v) {
    if (typeof v !== "string" || /[\s\p{C}]/u.test(v))
        return null;
    try {
        const u = new URL(v);
        return u.protocol === "https:" || u.protocol === "http:" ? v.replace(/\/+$/, "") : null;
    }
    catch {
        return null;
    }
}
export async function pollOnce(deps, pending, match) {
    const refusal = signInRefusal(pending.dashboard);
    if (refusal)
        return { kind: "failed", message: refusal };
    let res;
    try {
        res = await postJson(deps, `${pending.dashboard}${POLL_PATH}`, {
            device_code: pending.deviceCode,
            ...(match === undefined ? {} : { match }),
        });
    }
    catch (err) {
        return neverSent(err) ? { kind: "waiting" } : { kind: "lost", message: LOST };
    }
    if (res.status === 404)
        return { kind: "not_here" };
    const d = res.data;
    if (res.status === 200 && typeof d.access_token === "string" && KEY_RE.test(d.access_token)) {
        return { kind: "key", key: d.access_token, apiUrl: plainUrl(d.api_url), label: typeof d.label === "string" ? d.label : null };
    }
    const error = typeof d.error === "string" ? d.error : "";
    const message = typeof d.error_description === "string" ? d.error_description : `HTTP ${res.status}`;
    switch (error) {
        case "authorization_pending":
            return { kind: "waiting" };
        case "slow_down":
            return { kind: "waiting", interval: Number(d.interval) || pending.interval + 5 };
        case "needs_match":
            return { kind: "needs_match", message };
        case "wrong_match":
            return { kind: "wrong_match", triesLeft: typeof d.tries_left === "number" ? d.tries_left : null };
        case "access_denied":
        case "expired_token":
        case "invalid_grant":
            return { kind: "ended", error, message };
        default:
            if (res.status === 429)
                return { kind: "waiting" };
            if (res.status >= 500 || res.status === 200)
                return { kind: "lost", message: LOST };
            return { kind: "failed", message };
    }
}
const ALLOW_GRACE_MS = 5 * 60_000;
export async function pollUntilAnswer(deps, pending, waitMs, match, opts = {}) {
    const end = pending.expiresAt + ALLOW_GRACE_MS;
    const until = Math.min(end, deps.now() + waitMs);
    if (opts.waitFirst)
        await deps.sleep(pending.interval * 1000);
    for (;;) {
        const out = await pollOnce(deps, pending, match);
        if (out.kind !== "waiting")
            return out;
        if (out.interval)
            pending.interval = out.interval;
        if (deps.now() + pending.interval * 1000 > until) {
            return deps.now() + pending.interval * 1000 > end ? { kind: "ended", error: "expired_token", message: "" } : { kind: "timeout" };
        }
        await deps.sleep(pending.interval * 1000);
    }
}
export function pendingPath(root) {
    return path.join(root, PENDING_FILE);
}
export function pendingDir(root) {
    return realDir(root, fs.realpathSync(root), [".exodus"]);
}
export function savePending(root, pending) {
    const dir = pendingDir(root);
    if (!dir)
        throw new Error(".exodus is a link or not a folder");
    const file = path.join(dir, path.basename(PENDING_FILE));
    fs.rmSync(file, { force: true });
    fs.writeFileSync(file, `${JSON.stringify(pending)}\n`, { mode: 0o600, flag: "wx" });
}
function readLogin(root) {
    try {
        const file = pendingPath(root);
        if (!fs.lstatSync(path.dirname(file)).isDirectory() || !fs.lstatSync(file).isFile())
            return null;
        const p = JSON.parse(fs.readFileSync(file, "utf8"));
        if (p.ended === "access_denied" || p.ended === "expired_token" || p.ended === "invalid_grant")
            return p.ended;
        const ok = typeof p.deviceCode === "string" && p.deviceCode.length > 0 &&
            typeof p.dashboard === "string" &&
            typeof p.userCode === "string" &&
            typeof p.link === "string" &&
            Number.isFinite(p.interval) &&
            p.interval >= 1 &&
            Number.isFinite(p.expiresAt);
        return ok ? p : null;
    }
    catch {
        return null;
    }
}
export function readPending(root, dashboard) {
    const saved = readLogin(root);
    return saved && typeof saved !== "string" && publicLogin(saved, dashboard) ? saved : null;
}
export function clearEndedLogin(root) {
    if (typeof readLogin(root) === "string")
        clearPending(root);
}
export function loginStatus(root, now, dashboard, keyWorks = false) {
    const saved = readLogin(root);
    if (!saved)
        return null;
    const setup = `npx ${pkgRef()} setup`;
    if (typeof saved === "string") {
        if (keyWorks)
            return null;
        if (saved === "access_denied")
            return `The sign-in was refused. Run: ${setup}`;
        if (saved === "invalid_grant")
            return `The sign-in ended. Run: ${setup}`;
        return `The sign-in expired. Run: ${setup}`;
    }
    const login = publicLogin(saved, dashboard);
    if (!login)
        return null;
    const seconds = Math.ceil((saved.expiresAt - now) / 1000);
    if (seconds > 600)
        return `Check this computer’s clock, then run: ${setup} --status`;
    if (seconds <= 0) {
        return now < saved.expiresAt + ALLOW_GRACE_MS
            ? `The code expired. If you already pressed Allow, run: ${setup} --wait. Otherwise run: ${setup}`
            : `The sign-in expired. Run: ${setup}`;
    }
    return `Sign-in request (${seconds} second${seconds === 1 ? "" : "s"} left). Open ${login.link} and check the code ${login.code}. ` +
        `Press Allow only if you requested this sign-in. After Allow, run: ${setup} --wait`;
}
function publicLogin(saved, dashboard) {
    if (!dashboard || saved.dashboard !== dashboard || !/^https?:\/\//.test(dashboard))
        return null;
    if (!/^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/i.test(saved.userCode))
        return null;
    if (!isOwnLink(saved.link, dashboard))
        return null;
    const code = saved.userCode.toUpperCase();
    const page = `${new URL(dashboard).origin}/connect?code=`;
    if (saved.link !== page + code && saved.link !== page + saved.userCode)
        return null;
    if (saved.deviceCode.toUpperCase() === code)
        return null;
    return { code, link: page + code };
}
export function clearPending(root) {
    fs.rmSync(pendingPath(root), { force: true });
}
export function openBrowser(link, env = process.env, platform = process.platform) {
    if (env.SSH_CONNECTION || env.SSH_TTY || env.CI)
        return false;
    const cmd = platform === "darwin"
        ? ["open", [link]]
        : platform === "win32"
            ? ["rundll32", ["url.dll,FileProtocolHandler", link]]
            : env.DISPLAY || env.WAYLAND_DISPLAY
                ? ["xdg-open", [link]]
                : null;
    if (!cmd)
        return false;
    try {
        const child = spawn(cmd[0], cmd[1], { detached: true, stdio: "ignore" });
        child.on("error", () => { });
        child.unref();
        return true;
    }
    catch {
        return false;
    }
}
