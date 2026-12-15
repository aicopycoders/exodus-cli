import fs from "node:fs";
import path from "node:path";
import { isPlaceholderApiUrl } from "./backend-hint.js";
import { getApiUrl } from "./client.js";
import { pkgRef } from "./channel.js";
import { findWorkspaceRoot, inspectStateFile } from "./state.js";

export interface DoctorCheckResult {
  ok: boolean;
  warn?: boolean;
  todo?: boolean;
  label: string;
  detail?: string;
  fix?: string;
}

/** Fail clearly when `.exodus/state.json` exists but cannot be parsed as JSON (D-F7). */
export function checkStateFile(root?: string): DoctorCheckResult | null {
  const info = inspectStateFile(root);
  if (info.status !== "invalid") return null;
  return {
    ok: false,
    label: "Workspace state (.exodus/state.json)",
    detail: `not valid JSON (${info.error ?? "parse failed"}) — saved brand and settings are ignored`,
    fix: `fix the JSON in .exodus/state.json, or move it aside and run \`npx ${pkgRef()} init\``,
  };
}

/** Warn (non-blocking) on POSIX when an existing `.env` is readable by group/other (D-SEC-1). */
export function checkEnvPermissions(
  root?: string,
  platform: NodeJS.Platform = process.platform,
): DoctorCheckResult | null {
  if (platform === "win32") return null;
  const envPath = path.join(root ?? findWorkspaceRoot(), ".env");
  if (!fs.existsSync(envPath)) return null;
  let mode: number | undefined;
  try {
    mode = fs.statSync(envPath).mode;
  } catch {
    return null;
  }
  if (typeof mode !== "number") return null;
  const perm = mode & 0o777;
  if ((perm & 0o077) === 0) return null;
  const octal = `0${perm.toString(8).padStart(3, "0")}`;
  return {
    ok: true,
    warn: true,
    label: ".env permissions",
    detail: `mode ${octal} — readable by other local users`,
    fix: `run \`chmod 600 "${envPath}"\` (or \`chmod 600 .env\`)`,
  };
}

/**
 * True when `cwd` is inside the Exodus git repo that contains `pkgRoot` (D-F9).
 * Running from an external member folder returns false so stale-dist checks do
 * not fail member runs.
 */
export function isInsideExodusRepo(cwd: string, pkgRoot: string): boolean {
  const candidates = [pkgRoot, path.dirname(pkgRoot)];
  const repoRoot = candidates.find((dir) => fs.existsSync(path.join(dir, ".git")));
  if (!repoRoot) return false;
  try {
    const realCwd = fs.realpathSync(cwd);
    const realRepo = fs.realpathSync(repoRoot);
    return realCwd === realRepo || realCwd.startsWith(`${realRepo}${path.sep}`);
  } catch {
    const rel = path.relative(repoRoot, cwd);
    return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
  }
}

/** True when EXODUS_API_URL is configured (non-empty and not the placeholder), so network checks can run (C-F1). */
export function hasConfiguredApiUrl(): boolean {
  const url = typeof getApiUrl === "function" ? getApiUrl() : "";
  if (!url || isPlaceholderApiUrl(url)) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/** Print one doctor check line in human-readable format. */
export function printDoctorResult(r: DoctorCheckResult): void {
  const icon = r.todo
    ? "\x1b[36m▸\x1b[0m"
    : r.ok && r.warn
      ? "\x1b[33m⚠️\x1b[0m"
      : r.ok
        ? "\x1b[32m✅\x1b[0m"
        : "\x1b[31m❌\x1b[0m";
  const detail = r.detail ? ` — ${r.detail}` : "";
  console.log(`${icon} ${r.label}${detail}`);
  if ((!r.ok || r.warn || r.todo) && r.fix) {
    console.log(`   → ${r.fix}`);
  }
}

/** Structured JSON output for `exodus doctor --json` (D-F2). */
export function printDoctorJson(results: DoctorCheckResult[]): void {
  const failures = results.filter((r) => !r.ok).length;
  const warnings = results.filter((r) => r.ok && r.warn && !r.todo).length;
  console.log(
    JSON.stringify({
      ok: failures === 0,
      failures,
      warnings,
      checks: results,
    }),
  );
}


/**
 * The client's plain sentence when no request got an answer (status 0: no key, a bad URL, the server out of reach;
 * COP-894), or null for a real HTTP answer. Shown as it is, rather than as "HTTP 0" (COP-894 landing, from Neon).
 */
export function noAnswer(res: { status: number; data?: unknown }): string | null {
  if (res.status !== 0) return null;
  const error = (res.data as { error?: unknown } | undefined)?.error;
  return typeof error === "string" && error.trim() ? error : "No answer from the server.";
}


/** What to fix when no request got an answer (COP-894 landing). */
export const SETUP_FIX = `check your connection, EXODUS_API_URL and EXODUS_API_KEY in .env or run npx ${pkgRef()} setup`;

export interface DoctorNetworkCheckRunner {
  label: string;
  run: () => Promise<DoctorCheckResult | DoctorCheckResult[]>;
}

/**
 * Run doctor's independent network checks concurrently, preserving their
 * declared display order so one slow or failing check never blocks or hides
 * another (COP-901).
 */
export async function runDoctorNetworkChecks(
  runners: readonly DoctorNetworkCheckRunner[],
): Promise<DoctorCheckResult[]> {
  const settled = await Promise.allSettled(runners.map((r) => r.run()));
  const out: DoctorCheckResult[] = [];
  for (let i = 0; i < settled.length; i++) {
    const item = settled[i];
    if (item.status === "fulfilled") {
      if (Array.isArray(item.value)) out.push(...item.value);
      else out.push(item.value);
    } else {
      const err = item.reason;
      out.push({
        ok: false,
        label: runners[i].label,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return out;
}
