import path from "node:path";
import { scrubCliText } from "../lib/crash-scrub.js";
import { JOB_ID_RE } from "../lib/api-outcome.js";
export const MAX_NOTE_CHARS = 2_000;
export const MAX_SUMMARY_CHARS = 2_000;
export const MAX_SUMMARY_FILE_BYTES = 8 * 1024;
export const REPORT_KINDS_BY_HAND = ["result-wrong"];
const VALUE_FLAGS = new Set(["job", "summary-file", "report"]);
const BOOLEAN_FLAGS = new Set(["json", "no-log", "no-doctor"]);
export function parseFeedbackArgs(argv) {
    const words = [];
    const values = {};
    const switches = new Set();
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (!arg.startsWith("--")) {
            words.push(arg);
            continue;
        }
        const eq = arg.indexOf("=");
        const name = arg.slice(2, eq === -1 ? undefined : eq);
        if (BOOLEAN_FLAGS.has(name) && eq === -1) {
            switches.add(name);
        }
        else if (VALUE_FLAGS.has(name)) {
            const value = eq === -1 ? argv[++i] : arg.slice(eq + 1);
            if (value === undefined || value === "" || (eq === -1 && value.startsWith("--"))) {
                return { ok: false, error: `--${name} needs a value.` };
            }
            values[name] = value;
        }
        else {
            return { ok: false, error: `Unknown flag --${name}. See exodus feedback --help.` };
        }
    }
    return {
        ok: true,
        args: {
            note: words.join(" ").trim(),
            ...(values.job ? { job: values.job } : {}),
            ...(values["summary-file"] ? { summaryFile: values["summary-file"] } : {}),
            ...(values.report ? { report: values.report } : {}),
            json: switches.has("json"),
            log: !switches.has("no-log"),
            doctor: !switches.has("no-doctor"),
        },
    };
}
export function isEnvFileName(file) {
    return /^\.env(\..*)?$/i.test(file.split(/[\\/]/).pop() ?? "");
}
export function isSummaryScratchFile(realFile, realScratchDirs) {
    return realScratchDirs.some((dir) => {
        const rel = path.relative(dir, realFile);
        return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
    });
}
export function isJobId(value) {
    return JOB_ID_RE.test(value);
}
export function shortJobId(id) {
    return id.length > 8 ? `${id.slice(0, 3)}…${id.slice(-2)}` : id;
}
const PHONE_RE = /(^|[^A-Za-z0-9])(?:\+\d{1,3}[\s.-]?(?:\(\d{2,4}\)|\d{2,4})[\s.-]?\d{3,4}[\s.-]?\d{3,4}|\(\d{3}\)\s?\d{3}[\s.-]\d{4}|\d{3}[.-]\d{3}[.-]\d{4})\b/g;
const SECRET_NAMES = "(?:x-api-key|api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|client[_-]?secret|private[_-]?key|password|passwd|token|secret)";
const SECRET_PAIR_RE = new RegExp(`(["']?\\b${SECRET_NAMES}\\b["']?\\s*[:=]\\s*)(?:"[^"]*"|'[^']*'|[^\\s"',;}]+)`, "gi");
const AUTH_HEADER_RE = /(["']?\bauthorization\b["']?\s*[:=]\s*)(?:(?:bearer|basic|token|key|apikey|digest)\s+)?(?:"[^"]*"|'[^']*'|[^\s"',;}]+)/gi;
const COOKIE_HEADER_RE = /\b((?:set-)?cookie\s*[:=]\s*)[^\r\n}]+/gi;
const URL_USERINFO_RE = /(https?:\/\/)[^\s/@"'<>]+@/gi;
const URL_FRAGMENT_RE = /(https?:\/\/[^\s'"<>#]+)#[^\s'"<>]+/gi;
const MIN_ENV_VALUE_CHARS = 6;
export function scrubFeedbackText(raw, envValues = []) {
    const extraSecrets = envValues.filter((v) => v.length >= MIN_ENV_VALUE_CHARS);
    return scrubCliText(raw.replace(URL_USERINFO_RE, "$1[redacted]@"), { extraSecrets })
        .replace(COOKIE_HEADER_RE, "$1[redacted]")
        .replace(AUTH_HEADER_RE, "$1[redacted]")
        .replace(SECRET_PAIR_RE, "$1[redacted]")
        .replace(URL_FRAGMENT_RE, "$1")
        .replace(PHONE_RE, "$1[redacted-phone]");
}
export function cleanNote(raw, envValues = []) {
    const text = scrubFeedbackText(raw, envValues).trim();
    if (text.length === 0)
        return { ok: false, error: "the note is empty. Write it in quotes: exodus feedback \"<your note>\"" };
    if (text.length > MAX_NOTE_CHARS)
        return { ok: false, error: `the note is longer than ${MAX_NOTE_CHARS.toLocaleString("en-US")} characters` };
    return { ok: true, text };
}
export function cleanSummary(raw, envValues = []) {
    const scrubbed = scrubFeedbackText(raw, envValues).trim();
    return scrubbed.length > MAX_SUMMARY_CHARS
        ? { text: scrubbed.slice(0, MAX_SUMMARY_CHARS), cut: true }
        : { text: scrubbed, cut: false };
}
export function wireLog(entries) {
    return entries.slice(-20).map(({ command, exit, status, code, jobId, at }) => ({
        command,
        exit,
        ...(status !== undefined ? { status } : {}),
        ...(code ? { code } : {}),
        ...(jobId ? { jobId } : {}),
        at,
    }));
}
export function buildNoteBody(parts) {
    return {
        type: "note",
        source: parts.summary ? "skill" : "cli",
        text: parts.text,
        ...(parts.summary ? { summary: parts.summary } : {}),
        ...(parts.jobId ? { jobId: parts.jobId } : {}),
        ...(parts.cliLog && parts.cliLog.length > 0 ? { cliLog: parts.cliLog } : {}),
        ...(parts.doctor && parts.doctor.length > 0 ? { doctor: parts.doctor } : {}),
    };
}
export function heldLine(parts) {
    const held = ["your note"];
    if (parts.summary)
        held.push(parts.summaryCut ? "the summary (cut to 2,000 characters)" : "the summary");
    if (parts.jobId)
        held.push(`job ${shortJobId(parts.jobId)}`);
    const logCount = parts.cliLog?.length ?? 0;
    if (logCount === 1)
        held.push("your last command (name and error code only)");
    if (logCount > 1)
        held.push(`your last ${logCount} commands (names and error codes only)`);
    const checks = parts.doctor?.length ?? 0;
    if (checks > 0)
        held.push(`${checks} doctor ${checks === 1 ? "check" : "checks"}`);
    return `It held: ${held.join(", ")}.`;
}
export function failureReason(res, networkMessage) {
    const trim = (s) => s.replace(/\.\s*$/, "");
    switch (res.reason) {
        case "no_route":
            return "this Exodus server does not take feedback yet";
        case "rate_limited":
            return "you sent many notes in a few minutes. Try again in a few minutes";
        case "timeout":
            return "the Exodus server did not answer in time. Try again";
        case "network":
            return trim(networkMessage);
        default:
            return res.message ? trim(res.message) : `the Exodus server answered ${res.status ?? "with an error"}`;
    }
}
