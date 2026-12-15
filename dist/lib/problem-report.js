import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ALLOWED_CLI_ERROR_CODE_SET, ALLOWED_CLI_ERROR_TYPE_SET } from "./crash-scrub.js";
import { resolveCliCrashCredentials } from "./crash-report.js";
import { appendCliLog, claimWaitingReports, findExodusRoot, markReported, markReportsSent, readCliLog, } from "./cli-log.js";
import { ERROR_CODE_RE, JOB_ID_RE, getLastApiOutcome, lastRequestFailedHard } from "./api-outcome.js";
import { postFeedback } from "./feedback-post.js";
import { getReportsNoticeAt, setReportsNoticeAt } from "./state.js";
import { getActiveCliCommand } from "./telemetry.js";
import { getTelemetryOptOutReason } from "./telemetry-opt-out.js";
import { getVersion } from "./version.js";
export const REPORT_TIMEOUT_MS = 2_000;
export const PENDING_REPORTS_PER_RUN = 3;
export const PENDING_REPORT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const FEEDBACK_CHILD_ENV = "EXODUS_FEEDBACK_CHILD";
export const REPORTS_NOTICE = [
    "Exodus sends short problem reports to its team: the job id, the error code, the command and the CLI version.",
    "Never your chat or your words. Turn off: exodus telemetry off (this folder) or EXODUS_NO_TELEMETRY=1 (everywhere).",
].join("\n");
function rootOf(ctx) {
    return ctx.root !== undefined ? ctx.root : findExodusRoot(ctx.cwd);
}
export function reportsOffReason(ctx = {}) {
    try {
        const root = rootOf(ctx);
        return getTelemetryOptOutReason({ env: ctx.env, ...(root ? { root } : {}) });
    }
    catch {
        return "unreadable telemetry setting";
    }
}
function toCodeShape(name) {
    return name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toUpperCase();
}
export function crashReportCode(error) {
    const rawCode = error && typeof error === "object" ? error.code : undefined;
    if (typeof rawCode === "string" && ALLOWED_CLI_ERROR_CODE_SET.has(rawCode))
        return rawCode;
    const name = error instanceof Error && error.name ? error.name : "Error";
    const code = toCodeShape(ALLOWED_CLI_ERROR_TYPE_SET.has(name) ? name : "Error");
    return ERROR_CODE_RE.test(code) ? code : "ERROR";
}
function safeCommand(command) {
    return command && /^[a-z][a-z0-9-]{0,31}$/.test(command) ? command : "unknown";
}
export function homeNoticePath(env = process.env) {
    const base = env.XDG_CONFIG_HOME || (env.HOME ? path.join(env.HOME, ".config") : null) || safeHomeConfig();
    return base ? path.join(base, "exodus", "reports-notice.json") : null;
}
function safeHomeConfig() {
    try {
        return path.join(os.homedir(), ".config");
    }
    catch {
        return null;
    }
}
function homeNoticeSeen(file) {
    try {
        const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
        return !!parsed && typeof parsed.reportsNoticeAt === "number";
    }
    catch {
        return false;
    }
}
function saveHomeNotice(file, at) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify({ reportsNoticeAt: at })}\n`, { encoding: "utf8", mode: 0o600 });
}
function noticeOnce(ctx) {
    const root = rootOf(ctx);
    const at = (ctx.now ?? Date.now)();
    try {
        if (root) {
            if (getReportsNoticeAt(root) !== null)
                return;
            (ctx.errorLog ?? console.error)(REPORTS_NOTICE);
            setReportsNoticeAt(at, root);
            return;
        }
        const file = homeNoticePath(ctx.env ?? process.env);
        if (file && homeNoticeSeen(file))
            return;
        (ctx.errorLog ?? console.error)(REPORTS_NOTICE);
        if (file)
            saveHomeNotice(file, at);
    }
    catch {
    }
}
export async function sendProblemReport(report, ctx = {}) {
    try {
        const env = ctx.env ?? process.env;
        if (env[FEEDBACK_CHILD_ENV] === "1")
            return { sent: false, reason: "child" };
        if (reportsOffReason(ctx) !== null)
            return { sent: false, reason: "off" };
        const creds = ctx.creds ?? resolveCliCrashCredentials({ env, cwd: ctx.cwd });
        if (!creds)
            return { sent: false, reason: "no_key" };
        noticeOnce(ctx);
        const body = {
            type: "report",
            source: report.source ?? "cli",
            kind: report.kind,
            command: safeCommand(report.command),
        };
        if (report.code && ERROR_CODE_RE.test(report.code))
            body.code = report.code;
        if (report.jobId && JOB_ID_RE.test(report.jobId))
            body.jobId = report.jobId;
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
        if (!res.ok)
            return { sent: false, reason: res.reason };
        return res.status === 204 ? { sent: true, discarded: true } : { sent: true };
    }
    catch {
        return { sent: false, reason: "network" };
    }
}
let crashReported = false;
export async function sendCrashReport(error, ctx = {}) {
    crashReported = true;
    const outcome = getLastApiOutcome();
    return sendProblemReport({
        kind: "cli-crash",
        command: safeCommand(getActiveCliCommand()),
        code: crashReportCode(error),
        ...(outcome.jobId ? { jobId: outcome.jobId } : {}),
    }, ctx);
}
export function commandFailedCode(entry) {
    if (entry.code)
        return entry.code;
    return entry.status ? `HTTP_${entry.status}` : "NETWORK";
}
export function buildRunEntry(command, exit, outcome, at, cliVersion) {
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
export function recordRunAtExit(exitCode, ctx = {}) {
    try {
        const env = ctx.env ?? process.env;
        if (env[FEEDBACK_CHILD_ENV] === "1")
            return;
        const command = getActiveCliCommand();
        if (!command || command === "feedback")
            return;
        const root = rootOf(ctx);
        if (!root)
            return;
        const outcome = getLastApiOutcome();
        const entry = buildRunEntry(command, exitCode ?? 0, outcome, (ctx.now ?? Date.now)(), ctx.version ?? getVersion());
        const queue = entry.exit !== 0
            && !crashReported
            && lastRequestFailedHard(outcome)
            && reportsOffReason({ ...ctx, root }) === null
            && resolveCliCrashCredentials({ env, cwd: ctx.cwd }) !== null;
        appendCliLog(queue ? { ...entry, reported: false } : entry, root);
    }
    catch {
    }
}
export async function sendPendingReports(ctx = {}) {
    try {
        const env = ctx.env ?? process.env;
        if (env[FEEDBACK_CHILD_ENV] === "1")
            return 0;
        const root = rootOf(ctx);
        if (!root)
            return 0;
        const waiting = readCliLog(root).filter((e) => e.reported === false);
        if (waiting.length === 0)
            return 0;
        const now = (ctx.now ?? Date.now)();
        const fresh = [];
        for (const entry of waiting) {
            if (now - entry.at > PENDING_REPORT_MAX_AGE_MS)
                markReported(entry.at, false, root);
            else
                fresh.push(entry);
        }
        const batch = fresh.reverse().slice(0, PENDING_REPORTS_PER_RUN);
        if (batch.length === 0)
            return 0;
        claimWaitingReports(batch.map((e) => e.at), root);
        const cap = new AbortController();
        const timeoutMs = ctx.timeoutMs ?? REPORT_TIMEOUT_MS;
        const timer = setTimeout(() => cap.abort(), timeoutMs);
        timer.unref?.();
        try {
            const results = await Promise.all(batch.map((entry) => sendProblemReport({
                kind: "command-failed",
                command: entry.command,
                code: commandFailedCode(entry),
                ...(entry.jobId ? { jobId: entry.jobId } : {}),
            }, {
                ...ctx,
                root,
                timeoutMs,
                signal: cap.signal,
                unrefTimer: true,
                version: entry.cliVersion === "unknown" ? ctx.version : entry.cliVersion,
            }).then((res) => ({ at: entry.at, sent: res.sent }))));
            const sentAts = results.filter((r) => r.sent).map((r) => r.at);
            markReportsSent(sentAts, root);
            return sentAts.length;
        }
        finally {
            clearTimeout(timer);
        }
    }
    catch {
        return 0;
    }
}
export function resetProblemReportsForTest() {
    crashReported = false;
}
