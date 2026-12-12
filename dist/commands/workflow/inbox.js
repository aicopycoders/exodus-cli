import { normalizeRunStatus } from "../../lib/runStatus.js";
import { runVerdict } from "../../lib/runVerdict.js";
import { STATUS_PATH, INBOX_PATH } from "./deps.js";
import { isRecord, table, triggerErrorResult } from "./shared.js";
export const INBOX_TRUNCATED = "Some runs waiting on you may not be listed: the inbox was too large to read in full. Open the dashboard to see them all.";
export function formatAge(value, now = Date.now()) {
    if (value === undefined || value === null)
        return "-";
    const t = typeof value === "number" ? value : Date.parse(value);
    if (Number.isNaN(t))
        return "-";
    const sec = Math.max(0, Math.floor((now - t) / 1000));
    if (sec < 60)
        return `${sec}s`;
    const min = Math.floor(sec / 60);
    if (min < 60)
        return `${min}m`;
    const hr = Math.floor(min / 60);
    if (hr < 24)
        return `${hr}h`;
    return `${Math.floor(hr / 24)}d`;
}
export function parkBadge(pauseReason) {
    if (pauseReason === "taste")
        return "gate";
    if (pauseReason === "repair")
        return "repair";
    if (pauseReason === "slots")
        return "slots";
    if (pauseReason === "checkpoint")
        return "checkpoint";
    if (pauseReason === "pilot")
        return "pilot";
    return "legacy";
}
export function invocationBadge(row) {
    if (row.triggeredBy)
        return `trig:${row.triggeredBy.event ?? row.triggeredBy.type}`;
    if (row.invocationMode === "background")
        return "bg";
    return "";
}
const NO_INBOX = "Nothing waiting on you — the review inbox is empty.";
export function formatInbox(rows, now = Date.now()) {
    if (rows.length === 0)
        return NO_INBOX;
    return table(["run", "workflow", "kind", "node", "via", "age"], rows.map((r) => [
        r._id,
        r.workflowName || "(unnamed)",
        parkBadge(r.pauseReason),
        r.pausedNodeId ?? "-",
        invocationBadge(r) || "-",
        formatAge(r.createdAt, now),
    ]));
}
export async function inboxFlow(json, deps) {
    const res = await deps.get(INBOX_PATH);
    if (!res.ok)
        return triggerErrorResult(res, "workflow inbox", json);
    const data = res.data;
    const rows = data.runs ?? [];
    if (json)
        return { code: 0, lines: [JSON.stringify(rows)] };
    if (data.truncated)
        return { code: 0, lines: [...(rows.length > 0 ? [formatInbox(rows)] : []), INBOX_TRUNCATED] };
    return { code: 0, lines: [formatInbox(rows)] };
}
export function errLine(message, json, status) {
    return {
        code: 1,
        lines: [
            json
                ? JSON.stringify({ ok: false, ...(status ? { status } : {}), error: message })
                : message,
        ],
    };
}
export function okLine(message, payload, json) {
    return { code: 0, lines: [json ? JSON.stringify(payload) : message] };
}
function asWorkflowRun(data) {
    return isRecord(data) && typeof data["_id"] === "string"
        ? data
        : undefined;
}
function describePark(run) {
    if (normalizeRunStatus(run.status) !== "awaiting-approval") {
        return `status: ${runVerdict(run)}`;
    }
    switch (run.pauseReason) {
        case "taste":
            return "parked at a Gate box, which retired in 2.0 (cancel and re-run)";
        case "repair":
            return "parked for repair";
        case "slots":
            return "parked for slot answers";
        case "call":
            return "parked on a child workflow";
        case "checkpoint":
            return `parked at a checkpoint (use: exodus workflow checkpoint ${run._id})`;
        case "pilot":
            return `parked after its pilot clip (use: exodus video status ${run._id})`;
        default:
            return "parked at the cost gate (legacy)";
    }
}
const PARK_LABEL = {
    taste: "a retired Gate review",
    repair: "a repair",
    slots: "slot answers",
    call: "a child workflow",
    checkpoint: "a checkpoint approval",
    pilot: "the pilot clip's approval",
};
export async function preflightPark(runId, expected, verb, json, deps) {
    const res = await deps.get(`${STATUS_PATH}?runId=${encodeURIComponent(runId)}`);
    if (!res.ok)
        return { ok: false, result: triggerErrorResult(res, verb, json) };
    const run = asWorkflowRun(res.data);
    if (!run) {
        return { ok: false, result: errLine(`Could not read run ${runId}.`, json) };
    }
    const allowed = Array.isArray(expected)
        ? expected
        : [expected];
    if (normalizeRunStatus(run.status) !== "awaiting-approval" ||
        run.pauseReason === undefined ||
        !allowed.includes(run.pauseReason)) {
        return {
            ok: false,
            result: errLine(`Run ${runId} is not parked for ${PARK_LABEL[allowed[0]]} — it is ${describePark(run)}.`, json),
        };
    }
    return { ok: true, run };
}
