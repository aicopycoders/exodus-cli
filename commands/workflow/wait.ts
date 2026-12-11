/** Workflow CLI wait loop and resume-and-wait helpers. Moved from exodus/commands/workflow.ts. */
import { getDashboardUrl } from "../../lib/client.js";
import { normalizeRunStatus, storedWorkflowStatusForms, isWorkerStoppedPark, TERMINAL_RUN_STATUSES } from "../../lib/runStatus.js";
import { asVideoRun, classifyRun, customerRunPage, resolveStopAtPark, reviewUrl, stopLines, type RunStop } from "../workflow-video-read.js";
import type { WorkflowRunNode, WorkflowPauseReason, WorkflowRun } from "./runTypes.js";
import { type WorkflowRunDeps, type FlowResult, STATUS_PATH } from "./deps.js";
import { isRecord, progressLine } from "./shared.js";
import { gateParkedNodeId, formatPauseNotice } from "./pause.js";
import { saveDeliveries } from "./deliveries.js";
import { formatWorkflowRun } from "./status.js";

/**
 * #893: the shared run-wait loop used by `workflow run --wait` and
 * `workflow triggers … fire --wait`. Polls the status endpoint to a terminal
 * state, streaming per-node progress (and the cost-gate pause line once) via
 * `onProgressLine` in human mode. Returns the terminal render:
 *   - --json: one line, `{ ...jsonBase, result, timedOut }`.
 *   - human:  a timeout pointer, or ["", formatWorkflowRun(run)].
 *
 * #998 `landOnPark`: some waits are DESIGNED to end on a park rather than on a
 * finished run — `checkpoint retry` re-runs the step feeding the checkpoint and
 * the run parks straight back at the same checkpoint with fresh output. For those, that park IS the
 * success, so it must stop the loop (opt-in only: without this option every
 * `awaiting-review` stays non-terminal exactly as before).
 *
 * #1788: one exception applies to EVERY caller — a video run parked at its
 * storyboard gate or final watch ends the wait (see videoParkStop below).
 */
/**
 * The statuses `--wait` treats as the end of the run, spelled in BOTH
 * vocabularies (#994): the canonical four plus their pre-rename stored twins
 * (completed / partial / canceled). poll.ts normalizes anyway; passing the full
 * set keeps the wire contract visible and pins it in the tests — one published
 * CLI binary has to work against a pre-migration backend and a renamed one.
 */
const WAIT_TERMINAL_STATUSES: string[] = TERMINAL_RUN_STATUSES.flatMap((s) =>
  storedWorkflowStatusForms(s),
);

/** A run snapshot parked at awaiting-approval, in either wire vocabulary (#994). */
function isParkedSnapshot(raw: Record<string, unknown>): boolean {
  const status = raw["status"];
  return typeof status === "string" && normalizeRunStatus(status) === "awaiting-approval";
}

type VideoParkStop = Extract<RunStop, { at: "storyboard-gate" | "final-watch" | "picks" | "pilot" }>;

/**
 * #1788: the parks EVERY `--wait` ends on, whichever verb is waiting. A
 * video run parks at its storyboard gate and again at the final watch with no
 * `pauseReason` at all — the builder vocabulary (checkpoint / repair / slots /
 * call) never describes them — and both are decisions only the caller can
 * make: nothing resumes the run until someone approves or flags the
 * storyboard, or uploads a cut. Polling through them meant an agent driving
 * `workflow run --wait` was never told the run had parked and burned to the
 * 60-minute cap. Classified by the same `classifyRun` that `exodus video
 * status` / `video wait` use, so the stop and its next-step lines are one
 * vocabulary on both routes. Stop 2's picks park is the same kind of decision
 * and ends the wait too. Every other park is NOT a stop here: a Checkpoint
 * / repair / slots park prints its banner once and the loop keeps polling so a
 * resolve from another shell or the app carries the run on to its finish, and
 * a "call" park (a parent waiting on its child run) resumes on its own.
 */
function videoParkStop(raw: Record<string, unknown>): VideoParkStop | undefined {
  if (!isParkedSnapshot(raw)) return undefined;
  const stop = classifyRun(asVideoRun(raw));
  return stop.at === "storyboard-gate" || stop.at === "final-watch" || stop.at === "picks" || stop.at === "pilot" ? stop : undefined;
}

export async function waitForRun(
  runId: string,
  opts: {
    json: boolean;
    onProgressLine?: (line: string) => void;
    jsonBase: Record<string, unknown>;
    /**
     * When set, a run sitting at `awaiting-review` with THIS pauseReason is the
     * successful terminal state: the loop stops there, exits 0, and the human
     * render closes with `headline` + the park's resolve pointer instead of the
     * mid-poll pause banner. Every other status behaves exactly as it does
     * without the option — `queued`/`running` keep polling, and a park for some
     * OTHER reason keeps polling too (it isn't the landing this verb promised).
     */
    landOnPark?: { pauseReason: WorkflowPauseReason; headline: string };
    // #1002: `--out <dir>` — save the terminal run's delivered outputs to files.
    out?: string;
  },
  deps: WorkflowRunDeps,
): Promise<FlowResult> {
  // #931: keyed on the RENDERED state (`${status}:${parked}`), not status alone —
  // see the dedup note in the poll loop below.
  const seen = new Map<string, string>();
  let pausedNotified = false;
  let autoRedoNotified: string | undefined;
  const landOnPark = opts.landOnPark;
  // The park this wait ENDS on: the one `landOnPark` names (#998), or a video
  // storyboard-gate / final-watch park (#1788). Any other park keeps polling.
  const isLandingPark = (raw: Record<string, unknown>): boolean =>
    (landOnPark !== undefined && raw["pauseReason"] === landOnPark.pauseReason) ||
    videoParkStop(raw) !== undefined;
  const pollResult = await deps.poll({
    path: `${STATUS_PATH}?runId=${encodeURIComponent(runId)}`,
    intervalMs: 3_000,
    timeoutMs: 60 * 60 * 1000,
    // A cancelled run is terminal (#539) so a web-cancelled run stops the wait
    // instead of polling to timeout. A run awaiting approval stays NONterminal
    // by default — it resumes after a web approval — but we surface it once
    // (below) so the operator knows to go approve.
    // #994: spell the terminal set in BOTH vocabularies. A published CLI polls
    // pre-rename backends (completed/partial/canceled) and renamed ones
    // (succeeded/succeeded-with-warnings/cancelled) alike; poll.ts already
    // normalizes, and passing them explicitly keeps the wire contract visible.
    // #998/#1788: the awaiting-approval forms join the terminal set and the
    // isDone guard below narrows the stop to the parks this wait lands on —
    // the one `landOnPark` names, and a video gate / final watch. (pollUntilDone
    // requires BOTH the status check and isDone to agree, so the guard must
    // pass every non-park terminal status straight through.)
    terminalStatuses: [
      ...WAIT_TERMINAL_STATUSES,
      ...storedWorkflowStatusForms("awaiting-approval"),
    ],
    isDone: (raw: Record<string, unknown>) => !isParkedSnapshot(raw) || isLandingPark(raw),
    onProgress: (raw) => {
      if (opts.json || !opts.onProgressLine) return;
      const parked = isParkedSnapshot(raw);
      // #998/#1788: when THIS park is the landing, the closing render below
      // announces it — don't also fire the "you've been interrupted" banner
      // mid-poll.
      const isLanding = isLandingPark(raw);
      // #2616: a final watch the automatic word redo is still changing is not a
      // pause to act on. Say what is coming instead of the cost-gate banner.
      const autoRedo = parked ? classifyRun(asVideoRun(raw)) : undefined;
      if (autoRedo?.at === "running" && autoRedo.autoRedoScenes) {
        const line = `  ${stopLines(autoRedo, runId, "", "")[0]}`;
        if (line !== autoRedoNotified) {
          autoRedoNotified = line;
          opts.onProgressLine(line);
        }
      } else if (parked && !pausedNotified && !isLanding) {
        pausedNotified = true;
        // #891: dispatch the pause banner on WHY the run parked. The dashboard
        // URL comes from the injected deps (override → dev.xo → xo, same
        // resolution the dashboard client uses), with a fallback for deps that
        // don't carry it.
        const dashboardUrl = deps.dashboardUrl ?? getDashboardUrl();
        const pauseReason = raw["pauseReason"] as WorkflowPauseReason | undefined;
        const workerStopped = isWorkerStoppedPark({
          status: raw["status"] as string | undefined,
          pauseReason,
          error: raw["error"] as string | undefined,
        });
        for (const line of formatPauseNotice(pauseReason, runId, dashboardUrl, { workerStopped })) {
          opts.onProgressLine(line);
        }
      }
      // #923/#929: while parked at a review stop, the paused node streams as
      // `⏸ awaiting approval` rather than a misleading `✓ done` (matches the final
      // formatWorkflowRun). #931: branch on the park KIND, same as the final
      // render — repair/slots/call parks leave their paused node as-is.
      const parkedNodeId =
        autoRedo?.at === "running"
          ? undefined
          : gateParkedNodeId(
              raw["status"] as string | undefined,
              raw["pauseReason"] as WorkflowPauseReason | undefined,
              raw["pausedNodeId"] as string | undefined,
            );
      const nodes = Array.isArray(raw["nodes"]) ? (raw["nodes"] as WorkflowRunNode[]) : [];
      for (const node of nodes) {
        // #931: dedup on the RENDERED state, not status alone. A parked node can
        // reach `done` while the run is still `running`, then the run flips to
        // awaiting-approval with the node STILL `done` — keying on status alone
        // suppressed the ⏸ transition. Fold the parked flag into the key so the
        // transition to parked always emits.
        const isParked = parkedNodeId !== undefined && node.nodeId === parkedNodeId;
        const renderKey = `${node.status}:${isParked}`;
        if (seen.get(node.nodeId) === renderKey) continue;
        seen.set(node.nodeId, renderKey);
        opts.onProgressLine(progressLine(node, isParked));
      }
    },
  });

  // #1002: `--out <dir>` — the terminal run's delivered outputs land on disk
  // before we render, so both modes can report exactly which files were written.
  const terminalRun =
    !pollResult.timedOut &&
    isRecord(pollResult.data) &&
    typeof pollResult.data["_id"] === "string"
      ? (pollResult.data as unknown as WorkflowRun)
      : undefined;
  const saved =
    opts.out !== undefined && terminalRun
      ? await saveDeliveries(terminalRun, opts.out, deps)
      : undefined;

  // #1788: landed on a video storyboard gate / final watch. `stop` rides the
  // --json line (additive, only on this landing) in the same shape `exodus
  // video status --json` and `video wait --json` already use, so an agent can
  // branch on `stop.at` instead of re-deriving the park from the raw run.
  const parkStop =
    !pollResult.timedOut && isRecord(pollResult.data)
      ? videoParkStop(pollResult.data)
      : undefined;
  // #1704: a final watch reads differently once a cut is attached, and only the
  // ledger knows. Resolved after the poll loop, so the extra read happens once
  // per wait — and by the same function `exodus video status` uses, so neither
  // surface can invent its own rule for what "a cut is attached" means.
  const videoStop = parkStop ? await resolveStopAtPark(parkStop, runId, deps) : undefined;

  if (opts.json) {
    return {
      code: pollResult.ok ? 0 : 1,
      lines: [
        JSON.stringify({
          ...opts.jsonBase,
          result: pollResult.data,
          timedOut: pollResult.timedOut,
          ...(videoStop ? { stop: videoStop } : {}),
          // Additive, and only when --out was passed: the paths that landed.
          ...(saved ? { saved: saved.paths } : {}),
        }),
      ],
    };
  }

  if (pollResult.timedOut) {
    return {
      code: 1,
      lines: [`Timed out waiting. Check later: exodus workflow status --id ${runId}`],
    };
  }

  const lines = [""];
  if (terminalRun) {
    lines.push(formatWorkflowRun(terminalRun));
  } else {
    lines.push(`Polling failed: ${JSON.stringify(pollResult.data)}`);
  }
  if (saved) lines.push("", ...saved.lines);

  // #998: landed on the park this verb was waiting for — say so plainly and
  // point at the verb that resolves it (reusing the pause notice's pointer
  // lines, minus its generic "you've been interrupted" headline).
  if (
    landOnPark &&
    isRecord(pollResult.data) &&
    typeof pollResult.data["status"] === "string" &&
    normalizeRunStatus(pollResult.data["status"]) === "awaiting-approval" &&
    pollResult.data["pauseReason"] === landOnPark.pauseReason
  ) {
    const dashboardUrl = deps.dashboardUrl ?? getDashboardUrl();
    lines.push(
      "",
      landOnPark.headline,
      ...formatPauseNotice(landOnPark.pauseReason, runId, dashboardUrl).slice(1),
    );
  }

  // #1788: landed on a video storyboard gate / final watch — close with the
  // exact "Parked: …" block `exodus video status` prints for that stop, so the
  // next command is named right here instead of the loop polling to timeout.
  if (videoStop) {
    // #1851: the link belongs to this run, so it is composed from the run the
    // poll just read rather than from the dashboard root alone.
    const dashboard = deps.dashboardUrl ?? getDashboardUrl();
    const review = reviewUrl(dashboard, asVideoRun(pollResult.data));
    lines.push("", ...stopLines(videoStop, runId, review, customerRunPage(dashboard, runId)));
  }

  return { code: pollResult.ok ? 0 : 1, lines };
}

/**
 * Shared tail for the resume verbs (approve / repair retry|skip): print the new
 * triggerRunId, and if --wait re-enter the existing poll loop with the resumed
 * run. The resume returns a NEW triggerRunId; waitForRun polls the same runId.
 *
 * `landOnPark` (#998, optional) is passed straight through to waitForRun for the
 * one verb whose resume is EXPECTED to re-park — `checkpoint retry`. Every other
 * caller omits it and keeps today's "poll until the run finishes" behavior.
 *
 * `extraJson` (#1014, optional) folds verb-specific receipt fields into the JSON
 * base — the per-item approve reports what it culled. Human output is unaffected.
 */
export async function resumeAndMaybeWait(
  runId: string,
  triggerRunId: string | undefined,
  headline: string[],
  opts: { wait: boolean; json: boolean; onProgressLine?: (line: string) => void },
  deps: WorkflowRunDeps,
  landOnPark?: { pauseReason: WorkflowPauseReason; headline: string },
  extraJson?: Record<string, unknown>,
): Promise<FlowResult> {
  const base = { runId, triggerRunId, ...(extraJson ?? {}) };
  const startLines = [
    ...headline,
    `runId:        ${runId}`,
    `triggerRunId: ${triggerRunId ?? "-"}`,
    `Poll: exodus workflow status --id ${runId}`,
  ];

  if (!opts.wait) {
    if (opts.json) return { code: 0, lines: [JSON.stringify(base)] };
    return { code: 0, lines: startLines };
  }

  if (!opts.json && opts.onProgressLine) {
    for (const line of startLines) opts.onProgressLine(line);
  }
  const waited = await waitForRun(
    runId,
    {
      json: opts.json,
      onProgressLine: opts.onProgressLine,
      jsonBase: base,
      ...(landOnPark ? { landOnPark } : {}),
    },
    deps,
  );
  if (opts.json) return waited;
  const prefix = opts.onProgressLine ? [] : startLines;
  return { code: waited.code, lines: [...prefix, ...waited.lines] };
}
