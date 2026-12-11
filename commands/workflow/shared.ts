/** Workflow CLI shared formatting, error, and workflow ID resolution helpers. Moved from exodus/commands/workflow.ts. */
import type { ApiResponse } from "../../lib/client.js";
import { formatApiError } from "../../lib/format.js";
import { missingRouteLine } from "../../lib/route-support.js";
import type { WorkflowListResponse } from "./catalogTypes.js";
import type { WorkflowArtifact, WorkflowRunNode, WorkflowCounts } from "./runTypes.js";
import { type WorkflowRunDeps, type FlowResult, LIST_PATH } from "./deps.js";

export function asErrorResult(res: ApiResponse<unknown>, json: boolean): FlowResult {
  return {
    code: 1,
    lines: json
      ? [JSON.stringify({ ok: false, status: res.status, data: res.data })]
      // #913: the 2.0 verbs render server errors as the clean one-liner their
      // sibling verbs use (message + remedy), never the legacy `## Error` block.
      : [formatApiError(res)],
  };
}

/**
 * #931: resolveWorkflowId's failures (a name/id miss, or a failed workflow-list
 * fetch) must honor --json exactly like every other error path. Previously each
 * flow's catch emitted a bare `e.message` string even under --json, so a parsing
 * agent got an unparseable line. resolveWorkflowId throws {@link WorkflowResolveError}
 * carrying the same `{ status, data }` an ApiResponse would, so here we can emit
 * the identical `{ ok: false, status, data }` envelope asErrorResult produces —
 * or, in human mode, the clean one-liner + remedy.
 */
export function resolveIdErrorResult(e: unknown, json: boolean): FlowResult {
  if (e instanceof WorkflowResolveError) {
    return {
      code: 1,
      lines: json
        ? [JSON.stringify({ ok: false, status: e.status, data: e.data })]
        : [e.message],
    };
  }
  // A non-resolve error still shouldn't leak a bare string under --json.
  const message = e instanceof Error ? e.message : String(e);
  return {
    code: 1,
    lines: json
      ? [JSON.stringify({ ok: false, status: 0, data: { error: { message } } })]
      : [message],
  };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function dateOnly(value: string | number | undefined): string {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toISOString().slice(0, 10);
}

export function table(headers: string[], rows: string[][]): string {
  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map((row) => row[i]?.length ?? 0)),
  );
  const fmt = (row: string[]) =>
    row.map((cell, i) => cell.padEnd(widths[i])).join("  ").trimEnd();
  return [fmt(headers), fmt(headers.map((h) => "-".repeat(h.length))), ...rows.map(fmt)].join("\n");
}

/**
 * Icon for a NODE status (idle/running/done/failed/skipped) — a separate,
 * unrenamed vocabulary from the run statuses #994 governs. Never call this with
 * a run status; run statuses render via runStatusLabel.
 */
function statusIcon(status: string | undefined): string {
  if (status === "completed" || status === "done") return "✓";
  if (status === "failed") return "✗";
  if (status === "skipped") return "-";
  return "…";
}

export function truncateText(text: string, max = 200): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= max) return normalized;
  return `${normalized.slice(0, max - 3).trimEnd()}...`;
}

export function formatCounts(counts: WorkflowCounts | undefined): string {
  if (!counts) return "";
  return `done=${counts.done}/${counts.total}, failed=${counts.failed}, skipped=${counts.skipped}`;
}

export function outputLines(output: WorkflowArtifact): string[] {
  if (output.type === "text") return [`    text: ${truncateText(output.text)}`];
  if (output.type === "primer") {
    return [`    primer:${output.primerKind}: ${truncateText(output.text)}`];
  }
  if (output.type === "image") {
    // #923: a text-only run's session/empty artifacts once rendered a bare
    // `image: undefined` line — omit a port with no value entirely.
    const url = output.imageUrl ?? output.storageId;
    return url ? [`    image: ${url}`] : [];
  }
  // #926: a session handle carries no reviewer-facing text — nothing to print
  // in the node output list (and never a `<port>: undefined` line).
  return [];
}

/**
 * One node status line. #923/#929: while the run is parked (awaiting approval)
 * on THIS node, the node row itself already reads `done` (the step finishes
 * before the human resolves) — but the pausedNodeId is the truth, so
 * render it as `⏸ … awaiting approval` rather than a misleading `✓ … done`.
 * The node's own status word (idle/running/done/failed/skipped) is a separate
 * vocabulary from the run statuses #994 governs and prints as-is.
 */
export function progressLine(node: WorkflowRunNode, parked = false): string {
  const err = node.error ? ` — error: ${node.error}` : "";
  if (parked) {
    return `  ⏸ ${node.nodeId} (${node.kind}) awaiting approval`;
  }
  return `  ${statusIcon(node.status)} ${node.nodeId} (${node.kind}) ${node.status}${err}`;
}

/**
 * #931: thrown by resolveWorkflowId so each flow's catch can render a structured
 * `{ ok: false, status, data }` envelope under --json (via {@link resolveIdErrorResult}),
 * matching every other error path — instead of leaking a bare human string.
 * `message` stays the clean human one-liner + remedy for non-JSON mode.
 */
class WorkflowResolveError extends Error {
  constructor(
    readonly status: number,
    readonly data: unknown,
    message: string,
  ) {
    super(message);
    this.name = "WorkflowResolveError";
  }
}

export async function resolveWorkflowId(ref: string, deps: WorkflowRunDeps): Promise<string> {
  const res = await deps.get(LIST_PATH);
  // The list fetch itself failed — carry the server response through so --json
  // callers get the same `{ status, data }` envelope every server error yields.
  if (!res.ok) throw new WorkflowResolveError(res.status, res.data, formatApiError(res));
  const workflows = (res.data as WorkflowListResponse).workflows ?? [];
  // A NAME (case-insensitive) resolves to its id.
  const byName = workflows.find((w) => w.name.toLowerCase() === ref.toLowerCase());
  if (byName) return byName._id;
  // A raw id the member passed directly is only trusted when it's a workflow
  // actually visible to this brand (present in the list, cross-brand rows
  // included). #919: never fall through to sending an unrecognized name/id as
  // the `id` param — the server rejects it as "id is not a valid workflow id",
  // which reads like a CLI plumbing failure when the member passed a name. Fail
  // client-side with the remedy instead.
  const byId = workflows.find((w) => w._id === ref);
  if (byId) return byId._id;
  // #931: a client-side miss synthesizes a NOT_FOUND envelope (mirroring the
  // server error shape asErrorResult renders) so --json stays parseable.
  const message = `No workflow named "${ref}" on this brand — run: exodus workflow list`;
  throw new WorkflowResolveError(
    404,
    { error: { code: "NOT_FOUND", message } },
    message,
  );
}

/** Compose the error FlowResult for a triggers verb (missing-route aware). */
export function triggerErrorResult(
  res: ApiResponse<unknown>,
  verb: string,
  json: boolean,
): FlowResult {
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
