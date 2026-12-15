/**
 * Problem reports (feedback, PR 2): short rows the CLI sends to the Exodus team by itself.
 *
 * Three kinds: `cli-crash` (an uncaught error, sent at once), `command-failed` (the command exits non-zero and its last
 * API request got a 5xx answer or no answer: queued in the command log and sent by the next run) and `result-wrong`
 * (only from `exodus feedback --report`). A 4xx answer makes no report. A report holds the kind, an error code, the
 * command name, a job id and the CLI version: never chat text, a summary, an argument or a message.
 *
 * On by default with the one telemetry switch (`exodus telemetry off`, EXODUS_NO_TELEMETRY, DO_NOT_TRACK,
 * --no-telemetry). Nothing is sent before a `vad_` key exists. Each send has a 2 s cap and never fails a command.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ALLOWED_CLI_ERROR_CODE_SET, ALLOWED_CLI_ERROR_TYPE_SET } from "./crash-scrub.js";
import { resolveCliCrashCredentials } from "./crash-report.js";
import {
  appendCliLog,
  claimWaitingReports,
  findExodusRoot,
  markReported,
  markReportsSent,
  readCliLog,
  type CliLogEntry,
} from "./cli-log.js";
import { ERROR_CODE_RE, JOB_ID_RE, getLastApiOutcome, lastRequestFailedHard, type LastApiOutcome } from "./api-outcome.js";
import { postFeedback, type FeedbackPostResult } from "./feedback-post.js";
import { getReportsNoticeAt, setReportsNoticeAt } from "./state.js";
import { getActiveCliCommand } from "./telemetry.js";
import { getTelemetryOptOutReason } from "./telemetry-opt-out.js";
import { getVersion } from "./version.js";

export const REPORT_TIMEOUT_MS = 2_000;
export const PENDING_REPORTS_PER_RUN = 3;
export const PENDING_REPORT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** Set on the `exodus doctor --json` child that `exodus feedback` starts: it writes no log and sends nothing. */
export const FEEDBACK_CHILD_ENV = "EXODUS_FEEDBACK_CHILD";

export const REPORTS_NOTICE = [
  "Exodus sends short problem reports to its team: the job id, the error code, the command and the CLI version.",
  "Never your chat or your words. Turn off: exodus telemetry off (this folder) or EXODUS_NO_TELEMETRY=1 (everywhere).",
].join("\n");

export type ReportKind = "cli-crash" | "command-failed" | "result-wrong";

export interface ProblemReport {
  kind: ReportKind;
  command: string;
  code?: string;
  jobId?: string;
  source?: "cli" | "skill";
}

export interface ReportContext {
  env?: Record<string, string | undefined>;
  cwd?: string;
  /** The Exodus folder; null outside one. Default: found from `cwd`. */
  root?: string | null;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  version?: string;
  errorLog?: (line: string) => void;
  now?: () => number;
  activeBrand?: string | null;
  /** A shared cap for a batch of sends (see sendPendingReports). */
  signal?: AbortSignal;
  /** Background sends: the cap's timer does not keep the process open by itself. */
  unrefTimer?: boolean;
  /** The key and server to send with (`exodus feedback --report` passes the note's own). Default: resolved here. */
  creds?: { apiUrl: string; apiKey: string };
}

type PostFailure = Extract<FeedbackPostResult, { ok: false }>["reason"];
export type SendReportResult = { sent: true; discarded?: true } | { sent: false; reason: "off" | "no_key" | "child" | PostFailure };

function rootOf(ctx: ReportContext): string | null {
  return ctx.root !== undefined ? ctx.root : findExodusRoot(ctx.cwd);
}

/** Why reports are off, or null when they are on. A setting that cannot be read counts as off. */
export function reportsOffReason(ctx: ReportContext = {}): string | null {
  try {
    const root = rootOf(ctx);
    return getTelemetryOptOutReason({ env: ctx.env, ...(root ? { root } : {}) });
  } catch {
    return "unreadable telemetry setting";
  }
}

/** `TypeError` → `TYPE_ERROR`: the server takes only the closed code shape. */
function toCodeShape(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toUpperCase();
}

/** A crash's code: its Node error code when the catalog knows it, else its error type, else `ERROR`. */
export function crashReportCode(error: unknown): string {
  const rawCode = error && typeof error === "object" ? (error as { code?: unknown }).code : undefined;
  if (typeof rawCode === "string" && ALLOWED_CLI_ERROR_CODE_SET.has(rawCode)) return rawCode;
  const name = error instanceof Error && error.name ? error.name : "Error";
  const code = toCodeShape(ALLOWED_CLI_ERROR_TYPE_SET.has(name) ? name : "Error");
  return ERROR_CODE_RE.test(code) ? code : "ERROR";
}

function safeCommand(command: string | null | undefined): string {
  return command && /^[a-z][a-z0-9-]{0,31}$/.test(command) ? command : "unknown";
}

/**
 * Where the one-time note is saved outside an Exodus folder: the CLI's own config folder in the home folder
 * (`$XDG_CONFIG_HOME/exodus`, else `~/.config/exodus`), never the member's folder.
 */
export function homeNoticePath(env: Record<string, string | undefined> = process.env): string | null {
  const base = env.XDG_CONFIG_HOME || (env.HOME ? path.join(env.HOME, ".config") : null) || safeHomeConfig();
  return base ? path.join(base, "exodus", "reports-notice.json") : null;
}

function safeHomeConfig(): string | null {
  try {
    return path.join(os.homedir(), ".config");
  } catch {
    return null;
  }
}

function homeNoticeSeen(file: string): boolean {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
    return !!parsed && typeof (parsed as { reportsNoticeAt?: unknown }).reportsNoticeAt === "number";
  } catch {
    return false;
  }
}

function saveHomeNotice(file: string, at: number): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({ reportsNoticeAt: at })}\n`, { encoding: "utf8", mode: 0o600 });
}

/** Prints the one-time note before the first report of a folder (or, outside one, of this user), and saves it. */
function noticeOnce(ctx: ReportContext): void {
  const root = rootOf(ctx);
  const at = (ctx.now ?? Date.now)();
  try {
    if (root) {
      if (getReportsNoticeAt(root) !== null) return;
      (ctx.errorLog ?? console.error)(REPORTS_NOTICE);
      setReportsNoticeAt(at, root);
      return;
    }
    const file = homeNoticePath(ctx.env ?? process.env);
    if (file && homeNoticeSeen(file)) return;
    (ctx.errorLog ?? console.error)(REPORTS_NOTICE);
    if (file) saveHomeNotice(file, at);
  } catch {
    // A folder we cannot write to still gets the report; the note may show again.
  }
}

/** Sends one report. Never throws; never sends when reports are off or before a `vad_` key exists. */
export async function sendProblemReport(report: ProblemReport, ctx: ReportContext = {}): Promise<SendReportResult> {
  try {
    const env = ctx.env ?? process.env;
    if (env[FEEDBACK_CHILD_ENV] === "1") return { sent: false, reason: "child" };
    if (reportsOffReason(ctx) !== null) return { sent: false, reason: "off" };
    const creds = ctx.creds ?? resolveCliCrashCredentials({ env, cwd: ctx.cwd });
    if (!creds) return { sent: false, reason: "no_key" };
    noticeOnce(ctx);
    const body: Record<string, unknown> = {
      type: "report",
      source: report.source ?? "cli",
      kind: report.kind,
      command: safeCommand(report.command),
    };
    if (report.code && ERROR_CODE_RE.test(report.code)) body.code = report.code;
    if (report.jobId && JOB_ID_RE.test(report.jobId)) body.jobId = report.jobId;
    const root = rootOf(ctx);
    const res = await postFeedback(creds, body, {
      ...(root ? { root } : {}),
      env,
      fetchFn: ctx.fetchFn,
      timeoutMs: ctx.timeoutMs ?? REPORT_TIMEOUT_MS,
      version: ctx.version,
      ...(ctx.signal ? { signal: ctx.signal } : {}),
      ...(ctx.unrefTimer ? { unrefTimer: true } : {}),
      ...(ctx.activeBrand !== undefined ? { activeBrand: ctx.activeBrand } : {}),
    });
    if (!res.ok) return { sent: false, reason: res.reason };
    // A 204 ends retries just like a receipt, but the server kept nothing.
    return res.status === 204 ? { sent: true, discarded: true } : { sent: true };
  } catch {
    return { sent: false, reason: "network" };
  }
}

let crashReported = false;

/** Sends a `cli-crash` report for an uncaught error, at once. */
export async function sendCrashReport(error: unknown, ctx: ReportContext = {}): Promise<SendReportResult> {
  crashReported = true;
  const outcome = getLastApiOutcome();
  return sendProblemReport(
    {
      kind: "cli-crash",
      command: safeCommand(getActiveCliCommand()),
      code: crashReportCode(error),
      ...(outcome.jobId ? { jobId: outcome.jobId } : {}),
    },
    ctx,
  );
}

/** The `command-failed` code of a log entry: the API's code, else `HTTP_<status>`, else `NETWORK`. */
export function commandFailedCode(entry: Pick<CliLogEntry, "status" | "code">): string {
  if (entry.code) return entry.code;
  return entry.status ? `HTTP_${entry.status}` : "NETWORK";
}

/** The log entry for this run, from the client's recorder. */
export function buildRunEntry(command: string, exit: number, outcome: LastApiOutcome, at: number, cliVersion: string): CliLogEntry {
  const failure = outcome.lastFailure;
  return {
    command,
    exit: Number.isInteger(exit) && exit >= 0 && exit <= 255 ? exit : 1,
    ...(failure?.status !== undefined ? { status: failure.status } : {}),
    ...(failure?.code ? { code: failure.code } : {}),
    ...(outcome.jobId ? { jobId: outcome.jobId } : {}),
    at,
    cliVersion,
  };
}

/**
 * The exit hook (synchronous): writes this run into the command log, and marks it `reported: false` when it is a
 * `command-failed` report to send next run. No log for `exodus feedback` itself, help, the version or the doctor child.
 */
export function recordRunAtExit(exitCode: number | undefined, ctx: ReportContext = {}): void {
  try {
    const env = ctx.env ?? process.env;
    if (env[FEEDBACK_CHILD_ENV] === "1") return;
    const command = getActiveCliCommand();
    if (!command || command === "feedback") return;
    const root = rootOf(ctx);
    if (!root) return;
    const outcome = getLastApiOutcome();
    const entry = buildRunEntry(command, exitCode ?? 0, outcome, (ctx.now ?? Date.now)(), ctx.version ?? getVersion());
    const queue = entry.exit !== 0
      && !crashReported
      && lastRequestFailedHard(outcome)
      && reportsOffReason({ ...ctx, root }) === null
      && resolveCliCrashCredentials({ env, cwd: ctx.cwd }) !== null;
    appendCliLog(queue ? { ...entry, reported: false } : entry, root);
  } catch {
    // The log never changes how a command ends.
  }
}

/**
 * Sends up to 3 waiting `command-failed` reports from the log, newest first, in parallel under one cap for the whole
 * batch (2 s), with timers that never keep the process open by themselves. Each report gets one try: its waiting
 * mark goes before the send (synchronously), so a slow or dead server costs one short wait, once, and a run that ends
 * in the middle of a send never makes the same report go twice. Entries older than 24 hours are dropped, not sent.
 */
export async function sendPendingReports(ctx: ReportContext = {}): Promise<number> {
  try {
    const env = ctx.env ?? process.env;
    if (env[FEEDBACK_CHILD_ENV] === "1") return 0;
    const root = rootOf(ctx);
    if (!root) return 0;
    const waiting = readCliLog(root).filter((e) => e.reported === false);
    if (waiting.length === 0) return 0;
    const now = (ctx.now ?? Date.now)();
    const fresh: CliLogEntry[] = [];
    for (const entry of waiting) {
      if (now - entry.at > PENDING_REPORT_MAX_AGE_MS) markReported(entry.at, false, root);
      else fresh.push(entry);
    }
    const batch = fresh.reverse().slice(0, PENDING_REPORTS_PER_RUN);
    if (batch.length === 0) return 0;
    claimWaitingReports(batch.map((e) => e.at), root);
    const cap = new AbortController();
    const timeoutMs = ctx.timeoutMs ?? REPORT_TIMEOUT_MS;
    const timer = setTimeout(() => cap.abort(), timeoutMs);
    timer.unref?.();
    try {
      const results = await Promise.all(
        batch.map((entry) =>
          sendProblemReport(
            {
              kind: "command-failed",
              command: entry.command,
              code: commandFailedCode(entry),
              ...(entry.jobId ? { jobId: entry.jobId } : {}),
            },
            {
              ...ctx,
              root,
              timeoutMs,
              signal: cap.signal,
              unrefTimer: true,
              version: entry.cliVersion === "unknown" ? ctx.version : entry.cliVersion,
            },
          ).then((res) => ({ at: entry.at, sent: res.sent })),
        ),
      );
      const sentAts = results.filter((r) => r.sent).map((r) => r.at);
      markReportsSent(sentAts, root);
      return sentAts.length;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return 0;
  }
}

/** Tests only. */
export function resetProblemReportsForTest(): void {
  crashReported = false;
}
