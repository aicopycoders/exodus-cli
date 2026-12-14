import fs from "node:fs";
import path from "node:path";
import { ERROR_CODE_RE, JOB_ID_RE } from "./api-outcome.js";
export const CLI_LOG_MAX_ENTRIES = 20;
export const CLI_LOG_MAX_BYTES = 8 * 1024;
export const CLI_LOG_FILE = "cli-log.json";
const COMMAND_RE = /^[a-z][a-z0-9-]{0,31}$/;
const VERSION_RE = /^[0-9A-Za-z.+-]{1,40}$/;
export function findExodusRoot(startDir = process.cwd()) {
    let dir = startDir;
    for (let i = 0; i < 8; i++) {
        if (isRealDir(path.join(dir, ".exodus")))
            return dir;
        const parent = path.dirname(dir);
        if (parent === dir)
            break;
        dir = parent;
    }
    return null;
}
function isRealDir(dir) {
    try {
        return fs.lstatSync(dir).isDirectory();
    }
    catch {
        return false;
    }
}
export function cliLogPath(root) {
    return path.join(root, ".exodus", CLI_LOG_FILE);
}
function isInt(value, min, max) {
    return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}
export function cleanCliLogEntry(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
        return null;
    const r = raw;
    if (typeof r.command !== "string" || !COMMAND_RE.test(r.command))
        return null;
    if (!isInt(r.exit, 0, 255) || !isInt(r.at, 1, Number.MAX_SAFE_INTEGER))
        return null;
    const cliVersion = typeof r.cliVersion === "string" && VERSION_RE.test(r.cliVersion) ? r.cliVersion : "unknown";
    const entry = { command: r.command, exit: r.exit, at: r.at, cliVersion };
    if (isInt(r.status, 100, 599))
        entry.status = r.status;
    if (typeof r.code === "string" && ERROR_CODE_RE.test(r.code))
        entry.code = r.code;
    if (typeof r.jobId === "string" && JOB_ID_RE.test(r.jobId))
        entry.jobId = r.jobId;
    if (typeof r.reported === "boolean")
        entry.reported = r.reported;
    return entry;
}
export function readCliLog(root = findExodusRoot()) {
    if (!root)
        return [];
    try {
        const parsed = JSON.parse(fs.readFileSync(cliLogPath(root), "utf8"));
        if (!Array.isArray(parsed))
            return [];
        return parsed.map(cleanCliLogEntry).filter((e) => e !== null).slice(-CLI_LOG_MAX_ENTRIES);
    }
    catch {
        return [];
    }
}
export function writeCliLog(entries, root = findExodusRoot()) {
    if (!root)
        return;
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
    }
    catch {
    }
}
export function appendCliLog(entry, root = findExodusRoot()) {
    if (!root)
        return;
    const clean = cleanCliLogEntry(entry);
    if (!clean)
        return;
    writeCliLog([...readCliLog(root), clean], root);
}
export function markReported(at, sent, root = findExodusRoot()) {
    if (!root)
        return;
    const entries = readCliLog(root);
    let changed = false;
    for (const entry of entries) {
        if (entry.at !== at || entry.reported !== false)
            continue;
        if (sent)
            entry.reported = true;
        else
            delete entry.reported;
        changed = true;
    }
    if (changed)
        writeCliLog(entries, root);
}
export function claimWaitingReports(ats, root = findExodusRoot()) {
    if (!root || ats.length === 0)
        return;
    const wanted = new Set(ats);
    const entries = readCliLog(root);
    let changed = false;
    for (const entry of entries) {
        if (!wanted.has(entry.at) || entry.reported !== false)
            continue;
        delete entry.reported;
        changed = true;
    }
    if (changed)
        writeCliLog(entries, root);
}
export function markReportsSent(ats, root = findExodusRoot()) {
    if (!root || ats.length === 0)
        return;
    const wanted = new Set(ats);
    const entries = readCliLog(root);
    let changed = false;
    for (const entry of entries) {
        if (!wanted.has(entry.at) || entry.reported !== undefined)
            continue;
        entry.reported = true;
        changed = true;
    }
    if (changed)
        writeCliLog(entries, root);
}
