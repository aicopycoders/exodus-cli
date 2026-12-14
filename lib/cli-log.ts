/**
 * The command log (feedback, PR 2): the last 20 CLI commands of this Exodus folder, in `.exodus/cli-log.json`.
 *
 * An entry holds closed shapes only: the bare command name, the exit code, the last API failure's HTTP status and
 * error code, the job id the CLI itself sent, the time and the CLI version. No argument, flag, path, brief or message
 * text exists in an entry, so no secret can reach it. Outside an Exodus folder (one with `.exodus/`) there is no log.
 */
import fs from "node:fs";
import path from "node:path";
import { ERROR_CODE_RE, JOB_ID_RE } from "./api-outcome.js";

export const CLI_LOG_MAX_ENTRIES = 20;
export const CLI_LOG_MAX_BYTES = 8 * 1024;
export const CLI_LOG_FILE = "cli-log.json";

const COMMAND_RE = /^[a-z][a-z0-9-]{0,31}$/;
const VERSION_RE = /^[0-9A-Za-z.+-]{1,40}$/;

export interface CliLogEntry {
  command: string;
  exit: number;
  status?: number;
  code?: string;
  jobId?: string;
  at: number;
  cliVersion: string;
  /** false: a problem report waits to be sent; true: it was sent. Absent: this run makes no report. */
  reported?: boolean;
}

/**
 * The Exodus folder: the nearest folder (up to 8 up) holding a real `.exodus/` folder, not a symlink. Null outside one.
 * A `.env` alone is not enough, so the log never makes `.exodus/` in a member's own project that has a `.env`.
 */
export function findExodusRoot(startDir: string = process.cwd()): string | null {
  let dir = startDir;
  for (let i = 0; i < 8; i++) {
    if (isRealDir(path.join(dir, ".exodus"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

function isRealDir(dir: string): boolean {
  try {
    return fs.lstatSync(dir).isDirectory();
  } catch {
    return false;
  }
}

export function cliLogPath(root: string): string {
  return path.join(root, ".exodus", CLI_LOG_FILE);
}

function isInt(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

/** The entry with only its closed fields, or null when a required field is missing or has the wrong shape. */
export function cleanCliLogEntry(raw: unknown): CliLogEntry | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.command !== "string" || !COMMAND_RE.test(r.command)) return null;
  if (!isInt(r.exit, 0, 255) || !isInt(r.at, 1, Number.MAX_SAFE_INTEGER)) return null;
  const cliVersion = typeof r.cliVersion === "string" && VERSION_RE.test(r.cliVersion) ? r.cliVersion : "unknown";
  const entry: CliLogEntry = { command: r.command, exit: r.exit, at: r.at, cliVersion };
  if (isInt(r.status, 100, 599)) entry.status = r.status;
  if (typeof r.code === "string" && ERROR_CODE_RE.test(r.code)) entry.code = r.code;
  if (typeof r.jobId === "string" && JOB_ID_RE.test(r.jobId)) entry.jobId = r.jobId;
  if (typeof r.reported === "boolean") entry.reported = r.reported;
  return entry;
}

/** The log, oldest first. A missing file, or one that does not parse, reads as an empty list. */
export function readCliLog(root: string | null = findExodusRoot()): CliLogEntry[] {
  if (!root) return [];
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(cliLogPath(root), "utf8"));
    if (!Array.isArray(parsed)) return [];
    return parsed.map(cleanCliLogEntry).filter((e): e is CliLogEntry => e !== null).slice(-CLI_LOG_MAX_ENTRIES);
  } catch {
    return [];
  }
}

/** Writes the newest entries that fit in 20 lines and 8 KB, through a temp file and a rename. Never throws. */
export function writeCliLog(entries: CliLogEntry[], root: string | null = findExodusRoot()): void {
  if (!root) return;
  try {
    let kept = entries.slice(-CLI_LOG_MAX_ENTRIES);
    let text = JSON.stringify(kept);
    while (kept.length > 0 && Buffer.byteLength(text, "utf8") > CLI_LOG_MAX_BYTES) {
      kept = kept.slice(1);
      text = JSON.stringify(kept);
    }
    const dir = path.join(root, ".exodus");
    fs.mkdirSync(dir, { recursive: true });
    const tmp = path.join(dir, `${CLI_LOG_FILE}.${process.pid}.tmp`);
    fs.writeFileSync(tmp, `${text}\n`, { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tmp, cliLogPath(root));
  } catch {
    // The log is a help, never a reason for a command to fail.
  }
}

/** Adds one entry (cleaned to its closed fields); the oldest drops off past 20. Synchronous, for the exit hook. */
export function appendCliLog(entry: CliLogEntry, root: string | null = findExodusRoot()): void {
  if (!root) return;
  const clean = cleanCliLogEntry(entry);
  if (!clean) return;
  writeCliLog([...readCliLog(root), clean], root);
}

/**
 * Settles the waiting report of the entry written at `at`: `sent` true marks it reported; false (too old, or not
 * to be sent) drops the mark so it is never tried again.
 */
export function markReported(at: number, sent: boolean, root: string | null = findExodusRoot()): void {
  if (!root) return;
  const entries = readCliLog(root);
  let changed = false;
  for (const entry of entries) {
    if (entry.at !== at || entry.reported !== false) continue;
    if (sent) entry.reported = true;
    else delete entry.reported;
    changed = true;
  }
  if (changed) writeCliLog(entries, root);
}

/**
 * Claims the waiting reports of the entries written at `ats`, before they are sent: the waiting mark goes, so each
 * report gets one try only. A run that ends in the middle of the send, or a server that does not answer, can never
 * make the same report go twice. Synchronous, one write.
 */
export function claimWaitingReports(ats: number[], root: string | null = findExodusRoot()): void {
  if (!root || ats.length === 0) return;
  const wanted = new Set(ats);
  const entries = readCliLog(root);
  let changed = false;
  for (const entry of entries) {
    if (!wanted.has(entry.at) || entry.reported !== false) continue;
    delete entry.reported;
    changed = true;
  }
  if (changed) writeCliLog(entries, root);
}

/** Marks the claimed entries written at `ats` as sent (`reported: true`). */
export function markReportsSent(ats: number[], root: string | null = findExodusRoot()): void {
  if (!root || ats.length === 0) return;
  const wanted = new Set(ats);
  const entries = readCliLog(root);
  let changed = false;
  for (const entry of entries) {
    if (!wanted.has(entry.at) || entry.reported !== undefined) continue;
    entry.reported = true;
    changed = true;
  }
  if (changed) writeCliLog(entries, root);
}
