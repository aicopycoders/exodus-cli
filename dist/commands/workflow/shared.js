import { formatApiError } from "../../lib/format.js";
import { missingRouteLine } from "../../lib/route-support.js";
import { LIST_PATH } from "./deps.js";
export function asErrorResult(res, json) {
    return {
        code: 1,
        lines: json
            ? [JSON.stringify({ ok: false, status: res.status, data: res.data })]
            : [formatApiError(res)],
    };
}
export function resolveIdErrorResult(e, json) {
    if (e instanceof WorkflowResolveError) {
        return {
            code: 1,
            lines: json
                ? [JSON.stringify({ ok: false, status: e.status, data: e.data })]
                : [e.message],
        };
    }
    const message = e instanceof Error ? e.message : String(e);
    return {
        code: 1,
        lines: json
            ? [JSON.stringify({ ok: false, status: 0, data: { error: { message } } })]
            : [message],
    };
}
export function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
export function dateOnly(value) {
    if (!value)
        return "-";
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime()))
        return String(value);
    return parsed.toISOString().slice(0, 10);
}
export function table(headers, rows) {
    const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((row) => row[i]?.length ?? 0)));
    const fmt = (row) => row.map((cell, i) => cell.padEnd(widths[i])).join("  ").trimEnd();
    return [fmt(headers), fmt(headers.map((h) => "-".repeat(h.length))), ...rows.map(fmt)].join("\n");
}
function statusIcon(status) {
    if (status === "completed" || status === "done")
        return "✓";
    if (status === "failed")
        return "✗";
    if (status === "skipped")
        return "-";
    return "…";
}
export function truncateText(text, max = 200) {
    const normalized = text.replace(/\s+/g, " ").trim();
    if (normalized.length <= max)
        return normalized;
    return `${normalized.slice(0, max - 3).trimEnd()}...`;
}
export function formatCounts(counts) {
    if (!counts)
        return "";
    return `done=${counts.done}/${counts.total}, failed=${counts.failed}, skipped=${counts.skipped}`;
}
export function outputLines(output) {
    if (output.type === "text")
        return [`    text: ${truncateText(output.text)}`];
    if (output.type === "primer") {
        return [`    primer:${output.primerKind}: ${truncateText(output.text)}`];
    }
    if (output.type === "image") {
        const url = output.imageUrl ?? output.storageId;
        return url ? [`    image: ${url}`] : [];
    }
    return [];
}
export function progressLine(node, parked = false) {
    const err = node.error ? ` — error: ${node.error}` : "";
    if (parked) {
        return `  ⏸ ${node.nodeId} (${node.kind}) awaiting approval`;
    }
    return `  ${statusIcon(node.status)} ${node.nodeId} (${node.kind}) ${node.status}${err}`;
}
class WorkflowResolveError extends Error {
    status;
    data;
    constructor(status, data, message) {
        super(message);
        this.status = status;
        this.data = data;
        this.name = "WorkflowResolveError";
    }
}
export async function resolveWorkflowId(ref, deps) {
    const res = await deps.get(LIST_PATH);
    if (!res.ok)
        throw new WorkflowResolveError(res.status, res.data, formatApiError(res));
    const workflows = res.data.workflows ?? [];
    const byName = workflows.find((w) => w.name.toLowerCase() === ref.toLowerCase());
    if (byName)
        return byName._id;
    const byId = workflows.find((w) => w._id === ref);
    if (byId)
        return byId._id;
    const message = `No workflow named "${ref}" on this brand — run: exodus workflow list`;
    throw new WorkflowResolveError(404, { error: { code: "NOT_FOUND", message } }, message);
}
export function triggerErrorResult(res, verb, json) {
    const missing = missingRouteLine(res, verb);
    if (missing) {
        return {
            code: 1,
            lines: json
                ? [JSON.stringify({ ok: false, status: res.status, error: missing })]
                : [missing],
        };
    }
    return asErrorResult(res, json);
}
