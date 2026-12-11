/** Workflow CLI cancel, repair, and answer flows. Moved from exodus/commands/workflow.ts. */
import type { FlagOccurrence } from "../../lib/args.js";
import { isWorkerStoppedPark } from "../../lib/runStatus.js";
import { type WorkflowRunDeps, type FlowResult, CANCEL_PATH, ANSWER_PATH, REPAIR_RETRY_PATH, REPAIR_SKIP_PATH } from "./deps.js";
import { triggerErrorResult } from "./shared.js";
import { resumeAndMaybeWait } from "./wait.js";
import { errLine, okLine, preflightPark } from "./inbox.js";

// ── Park cluster (#891) ──────────────────────────────────────────────────
// The member's review surface over parked workflow runs: the inbox, the
// checkpoint verbs (show / edit / approve / retry / cancel), the require-all
// repair verbs (retry / skip / kill), and the nested-slot answer verb. Every
// ACTION verb maps a missing-route 404 to the honest #896 line via
// triggerErrorResult (the shared missing-route helper).
// (#1012: the Gate-node decision verbs that lived here — show / pick / edit /
// push / approve / reject — retired with the node kind. `workflow gate` now
// prints a pointer at the checkpoint verbs and exits 1.)

/**
 * #1231 — stop a run that has not finished. THE one cancel implementation;
 * `workflow cancel <runId>` and the older `workflow checkpoint <runId> cancel`
 * are two doors onto it.
 *
 * There is deliberately NO preflight here. The old checkpoint-only door ran
 * `preflightPark(runId, ["checkpoint","taste"])` first, which refused a queued
 * or running run ("… is not parked for a checkpoint approval — it is status:
 * Running.") and never reached the route at all — so the CLI could not stop a
 * run that was actively spending money, even though the server has accepted
 * exactly that since #1217. The server owns the only real precondition ("has
 * this run already finished?"), it states it in a sentence written for a
 * member, and `triggerErrorResult` relays that sentence verbatim. A second,
 * CLI-side opinion about which runs are cancellable could only be wrong.
 *
 * (Cancelling cascades to any queued/running child sub-workflow in the same
 * transaction, and schedules a best-effort stop of the in-flight worker — see
 * convex/workflows.ts cancelWorkflowRun / cancelTriggerRun.)
 */
export async function cancelRunFlow(
  runId: string,
  opts: { reason?: string; json: boolean; verb?: string },
  deps: WorkflowRunDeps,
): Promise<FlowResult> {
  const res = await deps.post(CANCEL_PATH, {
    runId,
    ...(opts.reason !== undefined ? { reason: opts.reason } : {}),
  });
  if (!res.ok) return triggerErrorResult(res, opts.verb ?? "workflow cancel", opts.json);
  // Deliberately does NOT promise the worker died. The run row is cancelled
  // transactionally, and any queued/running child is cancelled with it — those
  // are facts. Stopping the in-flight worker is a separate best-effort hop
  // (convex/workflows.ts cancelTriggerRun): it warns and returns when
  // TRIGGER_API_KEY is unset, when Trigger answers non-2xx, and when the call
  // throws. Claiming the kill would be a guarantee the system doesn't make.
  return okLine(
    `Canceled — run ${runId} is marked cancelled and won't go any further. Any sub-workflow it started is cancelled too, and a stop was sent to the step still running.`,
    { ok: true, runId },
    opts.json,
  );
}

export async function repairFlow(
  runId: string,
  action: "retry" | "skip" | "kill",
  opts: { wait: boolean; json: boolean; onProgressLine?: (line: string) => void },
  deps: WorkflowRunDeps,
): Promise<FlowResult> {
  const verb = `workflow repair ${action}`;
  const pf = await preflightPark(runId, "repair", verb, opts.json, deps);
  if (!pf.ok) return pf.result;
  if (action === "skip" && isWorkerStoppedPark(pf.run)) {
    return errLine(
      `Run ${runId} has nothing to skip — its worker stopped partway. ` +
        `Carry on from where it stopped (finished steps are kept): exodus workflow repair ${runId} retry`,
      opts.json,
    );
  }

  // #5457: a step that said a retry would stop the same way is not run again (it may pay again before it stops). Any
  // failed step counts: the server's retry re-runs every failed step a waiting step still needs, and only it knows which.
  const noRetry = action === "retry" ? pf.run.nodes.find((n) => n.status === "failed" && n.memberStop?.retry === false) : undefined;
  if (noRetry?.memberStop) {
    return errLine(`${noRetry.memberStop.sentence} Run ${runId} was not retried: trying again would stop the same way.`, opts.json);
  }

  if (action === "kill") {
    // Kill cancels with NO reason (a repair kill is not a taste rejection).
    const res = await deps.post(CANCEL_PATH, { runId });
    if (!res.ok) return triggerErrorResult(res, verb, opts.json);
    return okLine(`Repair killed — run ${runId} canceled.`, { ok: true, runId }, opts.json);
  }

  const path = action === "retry" ? REPAIR_RETRY_PATH : REPAIR_SKIP_PATH;
  const res = await deps.post(path, { runId });
  if (!res.ok) return triggerErrorResult(res, verb, opts.json);
  const triggerRunId = (res.data as { triggerRunId?: string }).triggerRunId;
  return resumeAndMaybeWait(
    runId,
    triggerRunId,
    [`Repair ${action} started — the run resumes.`],
    opts,
    deps,
  );
}

/** Collect the repeatable `--slot key=value` flag into a values map. */
export function parseSlotFlags(occurrences: FlagOccurrence[]): Record<string, string> {
  const values: Record<string, string> = {};
  for (const { flag, value } of occurrences) {
    if (flag !== "slot") continue;
    if (!value) throw new Error("--slot requires key=value");
    const eq = value.indexOf("=");
    if (eq <= 0) throw new Error(`--slot must be key=value (got "${value}")`);
    const key = value.slice(0, eq).trim();
    if (!key) throw new Error(`--slot must include a key (got "${value}")`);
    values[key] = value.slice(eq + 1);
  }
  return values;
}

export async function answerFlow(
  runId: string,
  values: Record<string, string>,
  opts: { json: boolean },
  deps: WorkflowRunDeps,
): Promise<FlowResult> {
  const pf = await preflightPark(runId, "slots", "workflow answer", opts.json, deps);
  if (!pf.ok) return pf.result;
  const pending = pf.run.pendingSlots ?? [];

  // No --slot flags → show what this run is waiting on (the slot ids).
  if (Object.keys(values).length === 0) {
    if (opts.json) {
      return { code: 0, lines: [JSON.stringify({ runId, pendingSlots: pending })] };
    }
    const lines = [`Run ${runId} is waiting on ${pending.length} slot answer(s):`];
    for (const s of pending) {
      const label = s.label ? ` — ${s.label}` : "";
      const hint = s.hint ? ` (${s.hint})` : "";
      lines.push(`  ${s.id}${label}${hint}`);
    }
    lines.push("", `Answer: exodus workflow answer ${runId} --slot ${pending[0]?.id ?? "key"}=value`);
    return { code: 0, lines };
  }

  const res = await deps.post(ANSWER_PATH, { runId, values });
  if (!res.ok) return triggerErrorResult(res, "workflow answer", opts.json);
  return okLine(
    `Answered ${Object.keys(values).length} slot(s) for run ${runId} — the child resumes.`,
    { ok: true, runId, values },
    opts.json,
  );
}
