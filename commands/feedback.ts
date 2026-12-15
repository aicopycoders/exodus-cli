import fs from "node:fs";
import os from "node:os";
import nodePath from "node:path";
import { isLocalPath } from "../lib/read-bytes.js";
import { MISSING_API_KEY_MESSAGE, apiRequestProblem, getApiKey, getApiUrl } from "../lib/client.js";
import { formatNetworkError } from "../lib/client-errors.js";
import { findExodusRoot, readCliLog, type CliLogEntry } from "../lib/cli-log.js";
import { readWorkspaceEnv } from "../lib/load-env.js";
import { runDoctorForFeedback, type FeedbackDoctorCheck } from "../lib/feedback-doctor.js";
import { FEEDBACK_PATH, postFeedback, type FeedbackCredentials } from "../lib/feedback-post.js";
import { reportsOffReason, sendProblemReport, type ReportContext } from "../lib/problem-report.js";
import {
  MAX_SUMMARY_FILE_BYTES,
  REPORT_KINDS_BY_HAND,
  buildNoteBody,
  cleanNote,
  cleanSummary,
  failureReason,
  heldLine,
  isEnvFileName,
  isJobId,
  isSummaryScratchFile,
  parseFeedbackArgs,
  shortJobId,
  wireLog,
  type NoteParts,
} from "./feedback-send.js";

export const helpText = `
exodus feedback — Send a note to the Exodus team

Usage:
  exodus feedback "<your note>" [--job <jobId>] [--summary-file <path>] [--no-log] [--no-doctor] [--json]
  exodus feedback --report result-wrong --job <jobId> [--json]

Options:
  "<your note>"           What happened, or what would make Exodus better. 1 to 2,000 characters.
  --job <jobId>           The job the note is about. The team sees it only if the job is yours.
  --summary-file <path>   A summary you read and approved (at most 8 KB; 2,000 characters are kept).
                          A file in the temp folder or in .exodus/ is deleted after the note is sent.
  --no-log                Leave out your last commands (names and error codes only).
  --no-doctor             Leave out the exodus doctor checks (pass or fail per check, no details).
  --json                  Print { "sent": true, "id": "..." } or { "sent": false, "reason": "..." }.
                          A 204 reply includes "discarded": true. The server kept nothing.
  --report result-wrong   Send a short problem report, not a note: the job id, the command and the CLI version only.

What a note holds: your note, the summary if you give one, the job, your last 20 commands (names, exit and
error codes only, never arguments) and the doctor checks. Keys, emails and home paths are removed first.
The Exodus team reads notes and problem reports in Sentry.
Turning off telemetry stops problem reports. You can still send a note.
`.trim();

export interface FeedbackDeps {
  argv: readonly string[];
  log: (line: string) => void;
  errorLog: (line: string) => void;
  credentials: () => { ok: true; creds: FeedbackCredentials } | { ok: false; message: string };
  fetchFn?: typeof fetch;
  readLog: () => CliLogEntry[];
  runDoctor: () => Promise<FeedbackDoctorCheck[] | null>;
  readSummary: (path: string) => { ok: true; text: string } | { ok: false; error: string };
  removeSummary: (path: string) => void;
  /** The workspace `.env` values, blanked from the note and the summary. */
  envValues?: () => string[];
  report?: ReportContext;
  timeoutMs?: number;
}

export const NOTE_TIMEOUT_MS = 15_000;
export const HAND_REPORT_TIMEOUT_MS = 10_000;

export function noteCredentials(): { ok: true; creds: FeedbackCredentials } | { ok: false; message: string } {
  const apiUrl = getApiUrl();
  const apiKey = getApiKey();
  // The note carries the key: the same check as every client request, the server included (lib/known-servers.ts).
  const cfgErr = apiRequestProblem();
  if (cfgErr) return { ok: false, message: cfgErr };
  if (!apiKey.trim().startsWith("vad_")) return { ok: false, message: MISSING_API_KEY_MESSAGE };
  return { ok: true, creds: { apiUrl: apiUrl.replace(/\/+$/, ""), apiKey: apiKey.trim() } };
}

function readSummaryFile(path: string): { ok: true; text: string } | { ok: false; error: string } {
  try {
    if (fs.statSync(path).size > MAX_SUMMARY_FILE_BYTES) return { ok: false, error: "the summary is too long" };
    return { ok: true, text: fs.readFileSync(path, "utf8") };
  } catch {
    return { ok: false, error: "the summary file cannot be read" };
  }
}

/** Deletes the summary only where the skill writes it (the temp folder or `.exodus/`); never throws. */
function removeSummaryFile(file: string): void {
  try {
    const root = findExodusRoot();
    const scratchDirs = [os.tmpdir(), ...(root ? [nodePath.join(root, ".exodus")] : [])].map((dir) => fs.realpathSync(dir));
    if (isSummaryScratchFile(fs.realpathSync(file), scratchDirs)) fs.rmSync(file, { force: true });
  } catch {
    // The note is sent; a summary we cannot delete never fails the command.
  }
}

/** Runs the command; returns the exit code. */
export async function runFeedback(deps: FeedbackDeps): Promise<number> {
  const parsed = parseFeedbackArgs(deps.argv);
  const json = parsed.ok && parsed.args.json;
  const fail = (reason: string, exitCode = 1): number => {
    if (json) deps.log(JSON.stringify({ sent: false, reason }));
    else deps.errorLog(`Not sent: ${reason}.`);
    return exitCode;
  };
  if (!parsed.ok) return fail(parsed.error.replace(/\.$/, ""));
  const args = parsed.args;
  if (args.job !== undefined && !isJobId(args.job)) return fail(`--job "${shortJobId(args.job)}" is not a job id`);

  if (args.report !== undefined) return sendHandReport(args.report, args.job, json, deps, fail);

  const envValues = deps.envValues?.() ?? [];
  const note = cleanNote(args.note, envValues);
  if (!note.ok) return fail(note.error);
  const creds = deps.credentials();
  if (!creds.ok) return fail(creds.message.replace(/\.$/, ""));

  const parts: NoteParts = { text: note.text, ...(args.job ? { jobId: args.job } : {}) };
  if (args.summaryFile) {
    if (isEnvFileName(args.summaryFile)) return fail("a .env file cannot be a summary");
    if (!isLocalPath(args.summaryFile)) return fail("the summary file cannot be read");
    const summary = deps.readSummary(args.summaryFile);
    if (!summary.ok) return fail(summary.error);
    const clean = cleanSummary(summary.text, envValues);
    if (clean.text) {
      parts.summary = clean.text;
      parts.summaryCut = clean.cut;
    }
  }
  if (args.log) parts.cliLog = wireLog(deps.readLog());
  if (args.doctor) parts.doctor = (await deps.runDoctor()) ?? undefined;

  const res = await postFeedback(creds.creds, buildNoteBody(parts), {
    fetchFn: deps.fetchFn,
    timeoutMs: deps.timeoutMs ?? NOTE_TIMEOUT_MS,
  });
  if (!res.ok) return fail(failureReason(res, formatNetworkError(`${creds.creds.apiUrl}${FEEDBACK_PATH}`)));

  if (res.status === 204) {
    if (json) deps.log(JSON.stringify({ sent: true, discarded: true }));
    else deps.errorLog("Not sent: The server did not keep this note.");
    return 0;
  }
  if (args.summaryFile) deps.removeSummary(args.summaryFile);
  if (json) {
    deps.log(JSON.stringify({ sent: true, ...(res.id ? { id: res.id } : {}) }));
  } else {
    deps.log("Sent to the Exodus team. Thank you.");
    deps.log(heldLine(parts));
  }
  return 0;
}

async function sendHandReport(
  kind: string,
  job: string | undefined,
  json: boolean,
  deps: FeedbackDeps,
  fail: (reason: string, exitCode?: number) => number,
): Promise<number> {
  if (!(REPORT_KINDS_BY_HAND as readonly string[]).includes(kind)) {
    return fail(`--report takes ${REPORT_KINDS_BY_HAND.join(", ")}`);
  }
  if (!job) return fail(`--report ${kind} needs --job <jobId>`);
  const ctx = deps.report ?? {};
  const off = reportsOffReason(ctx);
  if (off) return fail(`problem reports are off (${off})`, 0);
  const creds = deps.credentials();
  if (!creds.ok) return fail(creds.message.replace(/\.$/, ""));
  const res = await sendProblemReport(
    { kind: "result-wrong", command: "video", jobId: job, source: "skill" },
    { ...ctx, creds: creds.creds, fetchFn: deps.fetchFn ?? ctx.fetchFn, timeoutMs: deps.timeoutMs ?? HAND_REPORT_TIMEOUT_MS },
  );
  if (!res.sent) {
    const reason = res.reason === "no_route"
      ? "this Exodus server does not take feedback yet"
      : res.reason === "off" ? "problem reports are off"
        : res.reason === "timeout" ? "the Exodus server did not answer in time. Try again"
          : res.reason === "rate_limited" ? "too many reports in a few minutes. Try again in a few minutes"
            : "the Exodus server did not take the report";
    return fail(reason, res.reason === "off" ? 0 : 1);
  }
  if (json) deps.log(JSON.stringify(res));
  else if (res.discarded) deps.errorLog("Not sent: The server did not keep this report.");
  else deps.log("Sent to the Exodus team.");
  return 0;
}

export async function run(): Promise<void> {
  const code = await runFeedback({
    argv: process.argv.slice(3),
    log: (line) => console.log(line),
    errorLog: (line) => console.error(line),
    credentials: noteCredentials,
    readLog: () => readCliLog(),
    runDoctor: () => runDoctorForFeedback(),
    readSummary: readSummaryFile,
    removeSummary: removeSummaryFile,
    envValues: () => readWorkspaceEnv().map(([, value]) => value),
  });
  if (code !== 0) process.exitCode = code;
}
