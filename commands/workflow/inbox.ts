/** Workflow CLI inbox formatter, flow, and park preflight helpers. Moved from exodus/commands/workflow.ts. */
import { normalizeRunStatus } from "../../lib/runStatus.js";
import { runVerdict } from "../../lib/runVerdict.js";
import type { WorkflowCounts, WorkflowPauseReason, WorkflowRun } from "./runTypes.js";
import { type WorkflowRunDeps, type FlowResult, STATUS_PATH, INBOX_PATH } from "./deps.js";
import { isRecord, table, triggerErrorResult } from "./shared.js";

/** GET /api/v2/workflow/inbox → one actionable-park row per run. */
export interface WorkflowInboxRow {
  _id: string;
  workflowId: string;
  workflowName: string;
  pausedNodeId?: string;
  pausedNodeKind?: string;
  // Present as-is on new parks; absent = a legacy video cost-gate park.
  pauseReason?: "taste" | "repair" | "slots" | "checkpoint";
  counts?: WorkflowCounts;
  createdAt: number | string;
  queuedAt?: number | string;
  hasShow?: boolean;
  invocationMode?: "live" | "background";
  triggeredBy?: { type: "event" | "cron"; event?: string };
  pendingSlotsCount?: number;
}

export interface WorkflowInboxResponse {
  runs: WorkflowInboxRow[];
  /** COP-877: the server stopped reading at its size limit, so some waiting runs may be missing from `runs`. */
  truncated?: boolean;
}

/** Said when the server's read stopped at its size limit (COP-877 landing). */
export const INBOX_TRUNCATED = "Some runs waiting on you may not be listed: the inbox was too large to read in full. Open the dashboard to see them all.";

/**
 * A coarse relative age ("3d" / "5h" / "2m" / "9s"); `now` is injectable so the
 * inbox render is deterministic under test. Mirrors session.ts's formatAge.
 */
export function formatAge(value: number | string | undefined, now = Date.now()): string {
  if (value === undefined || value === null) return "-";
  const t = typeof value === "number" ? value : Date.parse(value);
  if (Number.isNaN(t)) return "-";
  const sec = Math.max(0, Math.floor((now - t) / 1000));
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  return `${Math.floor(hr / 24)}d`;
}

/**
 * The park-kind badge. Ruling (#891): "taste" → `gate` (now a LEGACY park at the
 * retired Gate node, #1012), "repair"/"slots" as-is, and an ABSENT pauseReason →
 * `legacy` (a video cost-gate park). Never badge an absent reason as `gate`.
 * #998: "checkpoint" as-is — the run is holding at a Checkpoint box, resolved by
 * its own verb cluster.
 */
export function parkBadge(pauseReason: string | undefined): string {
  if (pauseReason === "taste") return "gate";
  if (pauseReason === "repair") return "repair";
  if (pauseReason === "slots") return "slots";
  if (pauseReason === "checkpoint") return "checkpoint";
  if (pauseReason === "pilot") return "pilot";
  return "legacy";
}

/** The invocation badge for background/triggered runs; blank for a live run. */
export function invocationBadge(row: WorkflowInboxRow): string {
  if (row.triggeredBy) return `trig:${row.triggeredBy.event ?? row.triggeredBy.type}`;
  if (row.invocationMode === "background") return "bg";
  return "";
}

const NO_INBOX = "Nothing waiting on you — the review inbox is empty.";

export function formatInbox(rows: WorkflowInboxRow[], now = Date.now()): string {
  if (rows.length === 0) return NO_INBOX;
  return table(
    ["run", "workflow", "kind", "node", "via", "age"],
    rows.map((r) => [
      // #928: print the FULL runId — it's the handle every resolve verb needs
      // (gate/repair/answer). shortId's ellipsis left the human view a dead end.
      r._id,
      r.workflowName || "(unnamed)",
      parkBadge(r.pauseReason),
      r.pausedNodeId ?? "-",
      invocationBadge(r) || "-",
      formatAge(r.createdAt, now),
    ]),
  );
}

export async function inboxFlow(json: boolean, deps: WorkflowRunDeps): Promise<FlowResult> {
  const res = await deps.get(INBOX_PATH);
  if (!res.ok) return triggerErrorResult(res, "workflow inbox", json);
  const data = res.data as WorkflowInboxResponse;
  const rows = data.runs ?? [];
  if (json) return { code: 0, lines: [JSON.stringify(rows)] };
  // A cut read is never shown as "nothing waiting" (COP-877 landing).
  if (data.truncated) return { code: 0, lines: [...(rows.length > 0 ? [formatInbox(rows)] : []), INBOX_TRUNCATED] };
  return { code: 0, lines: [formatInbox(rows)] };
}

/** One error FlowResult, structured under --json, bare line in human mode. */
export function errLine(message: string, json: boolean, status?: number): FlowResult {
  return {
    code: 1,
    lines: [
      json
        ? JSON.stringify({ ok: false, ...(status ? { status } : {}), error: message })
        : message,
    ],
  };
}

/** One success FlowResult; --json carries the given structured payload. */
export function okLine(message: string, payload: Record<string, unknown>, json: boolean): FlowResult {
  return { code: 0, lines: [json ? JSON.stringify(payload) : message] };
}

function asWorkflowRun(data: unknown): WorkflowRun | undefined {
  return isRecord(data) && typeof data["_id"] === "string"
    ? (data as unknown as WorkflowRun)
    : undefined;
}

/** Human phrase for a run's ACTUAL park state — used when a preflight fails. */
function describePark(run: WorkflowRun): string {
  // #994: normalize before testing, and name a non-parked state with the ruled
  // display word rather than the raw stored value. #1261: through the SHARED
  // verdict, so a refusal can't call a run "Succeeded with warnings" while its
  // own status screen calls it Failed. (Park detail can't apply on this branch
  // — the run is not awaiting approval.)
  if (normalizeRunStatus(run.status) !== "awaiting-approval") {
    return `status: ${runVerdict(run)}`;
  }
  switch (run.pauseReason) {
    // #1012: a LEGACY park at the retired Gate node — unresumable, cancel only.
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

const PARK_LABEL: Record<WorkflowPauseReason, string> = {
  // #1012: legacy only — the runner never emits "taste" any more.
  taste: "a retired Gate review",
  repair: "a repair",
  slots: "slot answers",
  call: "a child workflow",
  checkpoint: "a checkpoint approval",
  pilot: "the pilot clip's approval",
};

/**
 * Preflight a checkpoint/repair/answer verb: GET the run detail and confirm it is
 * parked for the EXPECTED reason. A mismatch names the run's actual state so the
 * error is self-explaining. The GET hits the pre-existing run route, so a
 * missing-route 404 here means the whole backend is behind — still #896-mapped.
 */
export async function preflightPark(
  runId: string,
  expected: WorkflowPauseReason | readonly WorkflowPauseReason[],
  verb: string,
  json: boolean,
  deps: WorkflowRunDeps,
): Promise<{ ok: true; run: WorkflowRun } | { ok: false; result: FlowResult }> {
  const res = await deps.get(`${STATUS_PATH}?runId=${encodeURIComponent(runId)}`);
  if (!res.ok) return { ok: false, result: triggerErrorResult(res, verb, json) };
  const run = asWorkflowRun(res.data);
  if (!run) {
    return { ok: false, result: errLine(`Could not read run ${runId}.`, json) };
  }
  // A verb normally expects exactly one park reason; cancel also accepts the
  // legacy "taste" park (#1012) — the mismatch message names the primary one.
  const allowed = Array.isArray(expected)
    ? (expected as readonly WorkflowPauseReason[])
    : [expected as WorkflowPauseReason];
  // #994: normalize so the preflight passes against pre- and post-rename backends.
  if (
    normalizeRunStatus(run.status) !== "awaiting-approval" ||
    run.pauseReason === undefined ||
    !allowed.includes(run.pauseReason)
  ) {
    return {
      ok: false,
      result: errLine(
        `Run ${runId} is not parked for ${PARK_LABEL[allowed[0]]} — it is ${describePark(run)}.`,
        json,
      ),
    };
  }
  return { ok: true, run };
}
