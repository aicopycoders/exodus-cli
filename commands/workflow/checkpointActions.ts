/** Workflow CLI checkpoint approve, edit, retry, and cancel flows. Moved from exodus/commands/workflow.ts. */
import { requireLocalPath } from "../../lib/read-bytes.js";
import { type WorkflowRunDeps, type FlowResult, APPROVE_PATH, CHECKPOINT_RETRY_PATH, CHECKPOINT_EDIT_PATH, CHECKPOINT_RESOLVE_ITEMS_PATH } from "./deps.js";
import { triggerErrorResult } from "./shared.js";
import { resumeAndMaybeWait } from "./wait.js";
import { errLine, okLine, preflightPark } from "./inbox.js";
import { cancelRunFlow } from "./parkActions.js";
import { checkpointOutputs, checkpointRangeError } from "./checkpointShow.js";

/**
 * #1014: parse `--reject 2,5` into the ITEM NUMBERS the member sees ("Item 2 of
 * 7" → 2), 1-based, deduped and ascending. Syntax only — whether an item exists
 * on this checkpoint, and whether rejecting them all is allowed, is the server's
 * ruling (duplicating it here would drift). Returns a friendly message instead
 * of a number list when the flag is unusable.
 */
export function parseRejectItems(
  raw: string | undefined,
): { ok: true; items: number[] } | { ok: false; message: string } {
  const bad = (why: string) => ({
    ok: false as const,
    message: `${why} --reject takes the item numbers you see in "checkpoint show", like --reject 2 or --reject 2,5.`,
  });
  if (raw === undefined || raw.trim() === "") return bad("--reject needs at least one item number.");
  const parts = raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (parts.length === 0) return bad("--reject needs at least one item number.");
  const items: number[] = [];
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return bad(`"${part}" isn't an item number.`);
    const n = Number(part);
    // Items are counted from 1 for the member, exactly like `edit <n>`.
    if (n < 1) return bad("Items are numbered from 1.");
    if (!items.includes(n)) items.push(n);
  }
  return { ok: true, items: items.sort((a, b) => a - b) };
}

export async function checkpointApproveFlow(
  runId: string,
  opts: {
    wait: boolean;
    json: boolean;
    onProgressLine?: (line: string) => void;
    /** #1014: the raw `--reject` flag value, unparsed (e.g. "2,5"). */
    reject?: string;
  },
  deps: WorkflowRunDeps,
): Promise<FlowResult> {
  // Parse BEFORE the network: a typo'd flag should cost nothing and say so.
  let rejectItems: number[] | undefined;
  if (opts.reject !== undefined) {
    const parsed = parseRejectItems(opts.reject);
    if (!parsed.ok) return errLine(parsed.message, opts.json);
    rejectItems = parsed.items;
  }

  const pf = await preflightPark(
    runId,
    "checkpoint",
    "workflow checkpoint approve",
    opts.json,
    deps,
  );
  if (!pf.ok) return pf.result;

  // Without --reject this is the plain approve, byte-for-byte as it always was:
  // a checkpoint park approves through the SAME route every other park uses.
  if (rejectItems === undefined) {
    const res = await deps.post(APPROVE_PATH, { runId });
    if (!res.ok) return triggerErrorResult(res, "workflow checkpoint approve", opts.json);
    const triggerRunId = (res.data as { triggerRunId?: string }).triggerRunId;
    return resumeAndMaybeWait(
      runId,
      triggerRunId,
      ["Checkpoint approved — the run resumes."],
      opts,
      deps,
    );
  }

  // With --reject it is the per-item door. The member counts items from 1; the
  // route speaks the artifact's own 0-based `item.index`, so convert here — the
  // one place the two numberings meet.
  const rejections = rejectItems.map((n) => n - 1);
  const res = await deps.post(CHECKPOINT_RESOLVE_ITEMS_PATH, { runId, rejections });
  if (!res.ok) return triggerErrorResult(res, "workflow checkpoint approve", opts.json);
  const data = (res.data ?? {}) as {
    triggerRunId?: string;
    rejected?: number[];
    remaining?: number;
  };
  // Echo the SERVER's accounting (it deduped and culled), re-based to 1 for the
  // member. Falling back to what we sent keeps the line honest on an old backend.
  const rejected = (data.rejected ?? rejections).map((i) => i + 1).sort((a, b) => a - b);
  const kept = data.remaining ?? 0;
  const total = kept + rejected.length;
  return resumeAndMaybeWait(
    runId,
    data.triggerRunId,
    [`Approved — kept ${kept} of ${total} items (rejected: ${rejected.join(", ")}).`],
    opts,
    deps,
    undefined,
    { rejected, remaining: kept },
  );
}

export async function checkpointEditFlow(
  runId: string,
  n: number,
  sources: { text?: string; file?: string; stdin?: string },
  opts: { json: boolean },
  deps: WorkflowRunDeps,
): Promise<FlowResult> {
  const provided = [sources.text, sources.file, sources.stdin].filter((x) => x !== undefined);
  if (provided.length === 0) {
    return errLine(
      "Provide the replacement text via one of --text, --file <path>, or piped stdin.",
      opts.json,
    );
  }
  if (provided.length > 1) {
    return errLine(
      "Provide the replacement text via exactly one of --text, --file, or stdin — not several.",
      opts.json,
    );
  }

  let text: string;
  if (sources.text !== undefined) {
    text = sources.text;
  } else if (sources.file !== undefined) {
    try {
      text = deps.readFile(requireLocalPath(sources.file));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return errLine(`Could not read file "${sources.file}": ${msg}`, opts.json);
    }
  } else {
    text = sources.stdin as string;
  }

  const pf = await preflightPark(runId, "checkpoint", "workflow checkpoint edit", opts.json, deps);
  if (!pf.ok) return pf.result;
  const outputs = checkpointOutputs(pf.run);
  const target = outputs.find((o) => o.n === n);
  if (!target) return checkpointRangeError(n, outputs.length, opts.json);

  // The route's outputIndex indexes the node's FULL outputs array (non-text
  // artifacts included), never the numbered text subset.
  const res = await deps.post(CHECKPOINT_EDIT_PATH, {
    runId,
    nodeId: pf.run.pausedNodeId,
    outputIndex: target.outputIndex,
    text,
  });
  if (!res.ok) return triggerErrorResult(res, "workflow checkpoint edit", opts.json);
  return okLine(
    `Edited output ${n} at ${pf.run.pausedNodeId}. Approve to continue: exodus workflow checkpoint ${runId} approve --wait`,
    { ok: true, runId, nodeId: pf.run.pausedNodeId, outputIndex: target.outputIndex },
    opts.json,
  );
}

export async function checkpointRetryFlow(
  runId: string,
  opts: {
    wait: boolean;
    json: boolean;
    // #1144: why the step is being sent back. Model-backed steps follow it on
    // the redo; deterministic ones only record it on the review trail.
    note?: string;
    onProgressLine?: (line: string) => void;
  },
  deps: WorkflowRunDeps,
): Promise<FlowResult> {
  const pf = await preflightPark(runId, "checkpoint", "workflow checkpoint retry", opts.json, deps);
  if (!pf.ok) return pf.result;
  // Throws away what is waiting at the box and runs the step feeding it again
  // (#1069 — a Checkpoint only passes things through, so re-running the box
  // itself would hand back the identical text); the run parks right back here
  // with the fresh output.
  const note = opts.note?.trim();
  const res = await deps.post(CHECKPOINT_RETRY_PATH, {
    runId,
    ...(note ? { note } : {}),
  });
  if (!res.ok) return triggerErrorResult(res, "workflow checkpoint retry", opts.json);
  const triggerRunId = (res.data as { triggerRunId?: string }).triggerRunId;
  // --wait therefore LANDS ON THE FRESH PARK — a successful redo never reaches a
  // finished run, so waiting for one would poll for an hour and then report a
  // false timeout. The retry route only returns once the run has been reset to
  // queued, so the first checkpoint park we see while polling is the new one.
  return resumeAndMaybeWait(
    runId,
    triggerRunId,
    ["Redoing the step that feeds this checkpoint — its old output is discarded."],
    opts,
    deps,
    {
      pauseReason: "checkpoint",
      headline: "  ⏸ The step re-ran — its fresh output is waiting on your approval.",
    },
  );
}

/**
 * The `workflow checkpoint <runId> cancel` door (#998). Kept verbatim so nobody's
 * muscle memory (or script) breaks; it delegates to {@link cancelRunFlow}.
 *
 * #1012 context: this door has always accepted a legacy "taste" park too — a run
 * frozen at a retired Gate box can't be approved anymore, and the pause notice
 * sends members here to cancel it. With the preflight gone (#1231) that is no
 * longer a special case: every non-terminal run is cancellable from either door.
 */
export async function checkpointCancelFlow(
  runId: string,
  opts: { reason?: string; json: boolean },
  deps: WorkflowRunDeps,
): Promise<FlowResult> {
  return cancelRunFlow(
    runId,
    { ...opts, verb: "workflow checkpoint cancel" },
    deps,
  );
}
