import fs from "node:fs";
import path from "node:path";
import { findParentRoot, readStateFile, resetStateWarningsForTest } from "./layout.js";

export { resetStateWarningsForTest };

/**
 * Local CLI state. Holds the active brand slug (the "pointer" half of the
 * folder + pointer brand-routing model — see lib/layout.ts) so one account
 * key can target any brand the user owns via the X-Active-Brand header,
 * plus the layoutVersion marker that flags a multi-brand (v2) install
 * and the scaffoldVersion stamp that records which CLI last wrote the
 * scaffold.
 *
 * Lives in the same install folder as .env so it travels with the
 * customer install. Format: a tiny JSON file at `.exodus/state.json`
 * relative to wherever the .env was found (the same upward-search
 * client.ts does for .env).
 */

interface State {
  activeBrand?: string;
  layoutVersion?: number;
  /**
   * CLI version that last wrote `.claude/skills/` + the workspace docs
   * (issue #588). Doctor compares it to the running package version to catch
   * a workspace whose skills predate the installed CLI — a stale scaffold is
   * invisible otherwise, so a newly-bundled skill never shows up and every
   * doctor check still reports green. Written by scaffoldInit, never by hand.
   */
  scaffoldVersion?: string;
  /**
   * Names of skill folders under `.claude/skills/` that Exodus itself wrote
   * during the last `init` / `update`. Used to prune skills Exodus later
   * deletes or merges without ever touching skills the member created.
   */
  managedSkills?: string[];
  /**
   * The hash (lib/skill-hash.ts) of each skill folder Exodus wrote in the last `init` / `update`, by its path from
   * the workspace root (`.claude/skills/exodus`, `.agents/skills/exodus`). A folder that still has this hash is
   * Exodus's to replace; one that differs was changed by the member and is copied to `.exodus/backups/` first.
   */
  skillHashes?: Record<string, string>;
  /** Per-workspace crash reporting switch toggled by `exodus telemetry on|off`. */
  crashReporting?: boolean;
  /** N6: the server host of this folder's last call, so a changed EXODUS_API_URL is said (lib/server-notice.ts). */
  lastServerHost?: string;
  /** When the one-time problem-report note was printed in this folder (ms since epoch). */
  reportsNoticeAt?: number;
}

/**
 * Locates the install root. Kept as the legacy entry point — delegates to
 * layout.findParentRoot so every caller shares one definition.
 */
export function findWorkspaceRoot(): string {
  return findParentRoot();
}

// `root` is optional everywhere below: the interactive commands search upward
// for the install root, but scaffoldInit (and `init --root <dir>`) target an
// explicit folder that is NOT the cwd's parent chain — so those callers pass
// the root they are writing.
function findStateDir(root?: string): string {
  return path.join(root ?? findWorkspaceRoot(), ".exodus");
}

function statePath(root?: string): string {
  return path.join(findStateDir(root), "state.json");
}

export interface StateFileInspection {
  status: "missing" | "ok" | "invalid";
  path: string;
  error?: string;
}

/** Check `.exodus/state.json` without modifying or deleting it (D-F7). */
export function inspectStateFile(root?: string): StateFileInspection {
  const p = statePath(root);
  if (!fs.existsSync(p)) return { status: "missing", path: p };
  try {
    const raw = fs.readFileSync(p, "utf-8");
    const parsed: unknown = JSON.parse(raw);
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      return { status: "ok", path: p };
    }
    return { status: "invalid", path: p, error: "expected a JSON object" };
  } catch (err) {
    return {
      status: "invalid",
      path: p,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function readState(root?: string): State {
  return readStateFile(root ?? findWorkspaceRoot());
}

function writeState(next: State, root?: string): void {
  const dir = findStateDir(root);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(statePath(root), JSON.stringify(next, null, 2) + "\n", "utf-8");
}

export function getActiveBrand(): string | null {
  return readState().activeBrand ?? null;
}

export function setActiveBrand(slug: string): void {
  const s = readState();
  s.activeBrand = slug;
  writeState(s);
}

export function clearActiveBrand(): void {
  const s = readState();
  delete s.activeBrand;
  writeState(s);
}

export function getLayoutVersion(): number | null {
  return readState().layoutVersion ?? null;
}

export function setLayoutVersion(version: number): void {
  const s = readState();
  s.layoutVersion = version;
  writeState(s);
}

export function getScaffoldVersion(root?: string): string | null {
  return readState(root).scaffoldVersion ?? null;
}

export function setScaffoldVersion(version: string, root?: string): void {
  // Read-modify-write, not an overwrite: an existing install already carries
  // activeBrand/layoutVersion here and a re-init must not drop them.
  const s = readState(root);
  s.scaffoldVersion = version;
  writeState(s, root);
}

export function getManagedSkills(root?: string): string[] | null {
  const raw = readState(root).managedSkills;
  if (!Array.isArray(raw)) return null;
  return raw.filter((entry): entry is string => typeof entry === "string" && entry.length > 0);
}

export function setManagedSkills(skills: string[], root?: string): void {
  const s = readState(root);
  s.managedSkills = [...new Set(skills)].sort();
  writeState(s, root);
}

export function getSkillHashes(root?: string): Record<string, string> {
  const raw = readState(root).skillHashes;
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "string" && value.length > 0) out[key] = value;
  }
  return out;
}

export function setSkillHashes(hashes: Record<string, string>, root?: string): void {
  const s = readState(root);
  s.skillHashes = Object.fromEntries(Object.entries(hashes).sort(([a], [b]) => a.localeCompare(b)));
  writeState(s, root);
}

export function getCrashReportingPath(root?: string): string {
  return statePath(root);
}

export function getCrashReporting(root?: string): boolean | null {
  const val = readState(root).crashReporting;
  return typeof val === "boolean" ? val : null;
}

export function setCrashReporting(enabled: boolean, root?: string): void {
  const s = readState(root);
  s.crashReporting = enabled;
  writeState(s, root);
}

export function getReportsNoticeAt(root?: string): number | null {
  const val = readState(root).reportsNoticeAt;
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

export function setReportsNoticeAt(at: number, root?: string): void {
  const s = readState(root);
  s.reportsNoticeAt = at;
  writeState(s, root);
}
