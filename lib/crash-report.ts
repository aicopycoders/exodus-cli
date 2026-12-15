import fs from "node:fs";
import path from "node:path";
import {
  ALLOWED_CLI_ERROR_CODE_SET,
  ALLOWED_CLI_ERROR_TYPE_SET,
  extractSafeCliFrames,
  extractSafeCliMessageHint,
  MAX_CLI_FRAMES,
  type CliCrashFrame,
} from "./crash-scrub.js";
import { API_KEY_NAMES, API_URL_NAMES, envSetting, fileSource, serverRefusal } from "./known-servers.js";
import { getActiveCliCommand } from "./telemetry.js";
import { getTelemetryOptOutReason, type TelemetryOptOutInput } from "./telemetry-opt-out.js";
import { getVersion } from "./version.js";

/**
 * Off in this release: Sentry is not approved, so a crash sends nothing anywhere (no .env read, no request). Turning
 * crash reports on is this one line in a CLI release, plus SENTRY_DSN on the back end.
 */
export const CLI_CRASH_REPORTS_SWITCHED_ON = false;

/** Hard wall-clock cap on crash relay delivery so CLI exit never slows past 2 seconds. */
export const CLI_CRASH_TIMEOUT_MS = 2_000;

export const CLI_CRASH_SENT_NOTICE =
  "Crash report sent (turn off: exodus telemetry off or EXODUS_NO_TELEMETRY=1).";

const ALLOWED_OS = new Set(["win32", "darwin", "linux"]);
const ALLOWED_ARCH = new Set(["x64", "arm64", "ia32", "arm"]);

export interface CliCrashPayload {
  errorType: string;
  errorCode?: string;
  command: string;
  os: "win32" | "darwin" | "linux";
  arch: "x64" | "arm64" | "ia32" | "arm";
  nodeVersion: string;
  isCi: boolean;
  frames: CliCrashFrame[];
  message?: string;
}

export interface ReportCliCrashOptions {
  command?: string | null;
  noTelemetryFlag?: boolean;
  env?: Record<string, string | undefined>;
  cwd?: string;
  root?: string;
  pkgRoot?: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  version?: string;
  /** Tests only: stands in for CLI_CRASH_REPORTS_SWITCHED_ON. */
  switchedOn?: boolean;
}

export interface ReportCliCrashResult {
  reported: boolean;
  reason:
    | "accepted"
    | "switched_off"
    | "opted_out"
    | "no_key"
    | "relay_off"
    | "rejected"
    | "timeout"
    | "network_error";
}

/** Crash reports follow the one CLI telemetry switch (crash reports and usage analytics together). */
export function getCliCrashOptOutReason(opts: TelemetryOptOutInput = {}): string | null {
  return getTelemetryOptOutReason(opts);
}

function parseSimpleEnv(content: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    let v = line.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    out[k] = v;
  }
  return out;
}

/**
 * Resolves the signed-in CLI relay URL and `vad_` key from `.env` (up 8 levels) or env.
 * Returns null unless BOTH an API URL and a `vad_` key exist (unsigned-in = nothing sent).
 */
export function resolveCliCrashCredentials(
  opts: { env?: Record<string, string | undefined>; cwd?: string } = {},
): { apiUrl: string; apiKey: string } | null {
  const env = opts.env ?? process.env;
  // Each value is kept with its source (the environment, or one `.env`), for the server check below.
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
          if (apiUrl && apiKey) break;
        }
      } catch {
        // Unreadable .env — fall back to env vars only.
      }
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }

  const cleanUrl = apiUrl.trim().replace(/\/+$/, "");
  const cleanKey = apiKey.trim();
  if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) return null;
  if (!cleanKey.startsWith("vad_")) return null;
  // A report carries the key: only to a server the key may go to (lib/known-servers.ts). Otherwise nothing is sent.
  if (serverRefusal(cleanUrl, { sameSource: urlSource === keySource, env }) !== null) return null;
  return { apiUrl: cleanUrl, apiKey: cleanKey };
}

export function buildCliCrashPayload(error: unknown, opts: ReportCliCrashOptions = {}): CliCrashPayload {
  const rawName = error instanceof Error && error.name ? error.name : "Error";
  const errorType = ALLOWED_CLI_ERROR_TYPE_SET.has(rawName) ? rawName : "Error";
  const rawCode = error && typeof error === "object" ? (error as { code?: unknown }).code : undefined;
  const errorCode = typeof rawCode === "string" && ALLOWED_CLI_ERROR_CODE_SET.has(rawCode) ? rawCode : undefined;
  const command = (opts.command ?? getActiveCliCommand() ?? "unknown").trim() || "unknown";
  const env = opts.env ?? process.env;
  const platform = ALLOWED_OS.has(process.platform) ? (process.platform as CliCrashPayload["os"]) : "linux";
  const arch = ALLOWED_ARCH.has(process.arch) ? (process.arch as CliCrashPayload["arch"]) : "x64";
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

/**
 * Best-effort crash relay sender. Never throws, never talks to Sentry directly,
 * never sends without a `vad_` key or when opted out, and enforces a 2-second hard cap.
 */
export async function reportCliCrash(
  error: unknown,
  opts: ReportCliCrashOptions = {},
): Promise<ReportCliCrashResult> {
  try {
    if (!(opts.switchedOn ?? CLI_CRASH_REPORTS_SWITCHED_ON)) return { reported: false, reason: "switched_off" };
    if (getCliCrashOptOutReason(opts) !== null) {
      return { reported: false, reason: "opted_out" };
    }
    const creds = resolveCliCrashCredentials(opts);
    if (!creds) return { reported: false, reason: "no_key" };

    const payload = buildCliCrashPayload(error, opts);
    const timeoutMs = opts.timeoutMs ?? CLI_CRASH_TIMEOUT_MS;
    const fetchFn = opts.fetchFn ?? fetch;
    const version = opts.version ?? getVersion();
    const controller = new AbortController();

    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<ReportCliCrashResult>((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve({ reported: false, reason: "timeout" });
      }, timeoutMs);
      timer.unref?.();
    });

    const send = (async (): Promise<ReportCliCrashResult> => {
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
        if (res.status === 204) return { reported: false, reason: "relay_off" };
        if (res.status === 202) {
          const data = (await res.json().catch(() => null)) as { accepted?: unknown } | null;
          if (data?.accepted === true) return { reported: true, reason: "accepted" };
        }
        return { reported: false, reason: "rejected" };
      } catch (err) {
        const name = err instanceof Error ? err.name : "";
        return { reported: false, reason: name === "AbortError" || name === "TimeoutError" ? "timeout" : "network_error" };
      }
    })();

    try {
      return await Promise.race([send, deadline]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    return { reported: false, reason: "network_error" };
  }
}
