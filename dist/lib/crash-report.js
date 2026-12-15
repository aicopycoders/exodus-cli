import fs from "node:fs";
import path from "node:path";
import { ALLOWED_CLI_ERROR_CODE_SET, ALLOWED_CLI_ERROR_TYPE_SET, extractSafeCliFrames, extractSafeCliMessageHint, MAX_CLI_FRAMES, } from "./crash-scrub.js";
import { API_KEY_NAMES, API_URL_NAMES, envSetting, fileSource, serverRefusal } from "./known-servers.js";
import { getActiveCliCommand } from "./telemetry.js";
import { getTelemetryOptOutReason } from "./telemetry-opt-out.js";
import { getVersion } from "./version.js";
export const CLI_CRASH_REPORTS_SWITCHED_ON = false;
export const CLI_CRASH_TIMEOUT_MS = 2_000;
export const CLI_CRASH_SENT_NOTICE = "Crash report sent (turn off: exodus telemetry off or EXODUS_NO_TELEMETRY=1).";
const ALLOWED_OS = new Set(["win32", "darwin", "linux"]);
const ALLOWED_ARCH = new Set(["x64", "arm64", "ia32", "arm"]);
export function getCliCrashOptOutReason(opts = {}) {
    return getTelemetryOptOutReason(opts);
}
function parseSimpleEnv(content) {
    const out = {};
    for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#"))
            continue;
        const eq = line.indexOf("=");
        if (eq <= 0)
            continue;
        const k = line.slice(0, eq).trim();
        let v = line.slice(eq + 1).trim();
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
            v = v.slice(1, -1);
        }
        out[k] = v;
    }
    return out;
}
export function resolveCliCrashCredentials(opts = {}) {
    const env = opts.env ?? process.env;
    let { value: apiUrl, source: urlSource } = envSetting(API_URL_NAMES, env);
    let { value: apiKey, source: keySource } = envSetting(API_KEY_NAMES, env);
    if (!apiUrl || !apiKey) {
        let dir = opts.cwd ?? process.cwd();
        for (let i = 0; i < 8; i++) {
            const candidate = path.join(dir, ".env");
            try {
                if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
                    const vars = parseSimpleEnv(fs.readFileSync(candidate, "utf8"));
                    if (!apiUrl) {
                        apiUrl = vars.EXODUS_API_URL ?? vars.CONVEX_SITE_URL ?? "";
                        urlSource = fileSource(candidate);
                    }
                    if (!apiKey) {
                        apiKey = vars.EXODUS_API_KEY ?? vars.VAD_API_KEY ?? "";
                        keySource = fileSource(candidate);
                    }
                    if (apiUrl && apiKey)
                        break;
                }
            }
            catch {
            }
            const parent = path.dirname(dir);
            if (parent === dir)
                break;
            dir = parent;
        }
    }
    const cleanUrl = apiUrl.trim().replace(/\/+$/, "");
    const cleanKey = apiKey.trim();
    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl))
        return null;
    if (!cleanKey.startsWith("vad_"))
        return null;
    if (serverRefusal(cleanUrl, { sameSource: urlSource === keySource, env }) !== null)
        return null;
    return { apiUrl: cleanUrl, apiKey: cleanKey };
}
export function buildCliCrashPayload(error, opts = {}) {
    const rawName = error instanceof Error && error.name ? error.name : "Error";
    const errorType = ALLOWED_CLI_ERROR_TYPE_SET.has(rawName) ? rawName : "Error";
    const rawCode = error && typeof error === "object" ? error.code : undefined;
    const errorCode = typeof rawCode === "string" && ALLOWED_CLI_ERROR_CODE_SET.has(rawCode) ? rawCode : undefined;
    const command = (opts.command ?? getActiveCliCommand() ?? "unknown").trim() || "unknown";
    const env = opts.env ?? process.env;
    const platform = ALLOWED_OS.has(process.platform) ? process.platform : "linux";
    const arch = ALLOWED_ARCH.has(process.arch) ? process.arch : "x64";
    const nodeVersion = /^v\d+\.\d+\.\d+$/.test(process.version) ? process.version : "v20.0.0";
    const isCi = Boolean(env.CI && env.CI !== "0" && env.CI !== "false");
    const frames = error instanceof Error
        ? extractSafeCliFrames(error.stack, MAX_CLI_FRAMES, { env, cwd: opts.cwd, pkgRoot: opts.pkgRoot })
        : [];
    const message = extractSafeCliMessageHint(error, { env, cwd: opts.cwd });
    return {
        errorType,
        ...(errorCode ? { errorCode } : {}),
        command,
        os: platform,
        arch,
        nodeVersion,
        isCi,
        frames,
        ...(message ? { message } : {}),
    };
}
export async function reportCliCrash(error, opts = {}) {
    try {
        if (!(opts.switchedOn ?? CLI_CRASH_REPORTS_SWITCHED_ON))
            return { reported: false, reason: "switched_off" };
        if (getCliCrashOptOutReason(opts) !== null) {
            return { reported: false, reason: "opted_out" };
        }
        const creds = resolveCliCrashCredentials(opts);
        if (!creds)
            return { reported: false, reason: "no_key" };
        const payload = buildCliCrashPayload(error, opts);
        const timeoutMs = opts.timeoutMs ?? CLI_CRASH_TIMEOUT_MS;
        const fetchFn = opts.fetchFn ?? fetch;
        const version = opts.version ?? getVersion();
        const controller = new AbortController();
        let timer;
        const deadline = new Promise((resolve) => {
            timer = setTimeout(() => {
                controller.abort();
                resolve({ reported: false, reason: "timeout" });
            }, timeoutMs);
            timer.unref?.();
        });
        const send = (async () => {
            try {
                const res = await fetchFn(`${creds.apiUrl}/api/v2/cli/crash`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${creds.apiKey}`,
                        "X-Exodus-Cli-Version": version,
                    },
                    body: JSON.stringify(payload),
                    signal: controller.signal,
                });
                if (res.status === 204)
                    return { reported: false, reason: "relay_off" };
                if (res.status === 202) {
                    const data = (await res.json().catch(() => null));
                    if (data?.accepted === true)
                        return { reported: true, reason: "accepted" };
                }
                return { reported: false, reason: "rejected" };
            }
            catch (err) {
                const name = err instanceof Error ? err.name : "";
                return { reported: false, reason: name === "AbortError" || name === "TimeoutError" ? "timeout" : "network_error" };
            }
        })();
        try {
            return await Promise.race([send, deadline]);
        }
        finally {
            if (timer)
                clearTimeout(timer);
        }
    }
    catch {
        return { reported: false, reason: "network_error" };
    }
}
