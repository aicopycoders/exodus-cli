/** Workflow CLI status formatting and statusFlow. Moved from exodus/commands/workflow.ts. */
import { isTerminalRunStatus } from "../../lib/runStatus.js";
import { runVerdict } from "../../lib/runVerdict.js";
import { runDisplayName, runHeadingWord, runTypeWord } from "../../lib/runNames.js";
import type { WorkflowRunOutput, WorkflowRunDelivery, WorkflowRun, WorkflowRunProjection } from "./runTypes.js";
import { type WorkflowRunDeps, type FlowResult, STATUS_PATH } from "./deps.js";
import { asErrorResult, dateOnly, table, truncateText, formatCounts, outputLines, progressLine } from "./shared.js";
import { formatRulesLine, boardDrawsThePlaceFirst, pauseAheadLine, gateParkedNodeId, voiceTreatmentLine } from "./pause.js";
import { saveDeliveries } from "./deliveries.js";

// #1249's verdict picker moved to ../lib/runVerdict.ts (#1261) so the run
// DETAIL, the recent-runs LIST and the verb refusals all read it from one
// place — the list used to compute its own word and disagreed with the detail
// about the very same run.

// The server's default page size for the bare `workflow status` run list
// (convex/workflows.ts listRuns clamps `limit ?? 25`). The CLI sends no limit,
// so a page of exactly this many rows means "there is probably more".
const RECENT_RUNS_PAGE = 25;

export function formatRecentRuns(runs: WorkflowRunProjection[]): string {
  if (runs.length === 0) return "No workflow runs found for the active brand.";
  // #1347: the first column is the RUN's name, not its workflow's — a page of
  // copy runs was 25 rows reading "Copy run". The kind moved to its own column
  // because it is a different fact from the name and every row has one.
  const rows = table(
    ["run", "type", "status", "created", "id"],
    // #994: the ruled display word, never the raw stored value. #1249: with the
    // park detail when the projection carries pauseReason — a row the server
    // sends without it degrades to the bare ruled word. #1261: the SAME shared
    // verdict the run detail prints, fed the server's `deliverySummary` so the
    // "Failed — nothing delivered" demotion reaches this screen too.
    runs.map((r) => [
      runDisplayName(r),
      runTypeWord(r),
      runVerdict(r),
      dateOnly(r.createdAt),
      r._id,
    ]),
  );
  const notes: string[] = [];
  // #934: the server caps this list at 25 (convex/workflows.ts listRuns) and the
  // CLI has no --limit, so a full page is very likely a TRUNCATED page. Say so.
  // This screen is now the documented way to answer "did my promote start a
  // run?", and a silent cut turns "older than the newest 25" into "nothing ran"
  // — the exact false negative #933 exists to stop. Its sibling
  // formatWorkflowVersions has always printed a notice; this one never did.
  if (runs.length >= RECENT_RUNS_PAGE) {
    notes.push(
      `Showing the ${RECENT_RUNS_PAGE} newest runs — there may be older ones this list doesn't reach.`,
    );
  }
  // #1231: this table is where someone watching a job burn money actually
  // looks, so the off switch is named HERE and not only in --help. Shown only
  // when something on screen can still be stopped — a footer that never applies
  // is noise, and noise is how a real hint gets skipped.
  if (runs.some((r) => !isTerminalRunStatus(r.status))) {
    notes.push(`Stop one that's still going: exodus workflow cancel <id> --reason "..."`);
  }
  return notes.length > 0 ? `${rows}\n\n${notes.join("\n")}` : rows;
}

export function formatWorkflowRun(run: WorkflowRun): string {
  const lines: string[] = [];
  const counts = formatCounts(run.counts);
  lines.push(`${runHeadingWord(run)} — ${runDisplayName(run)}`);
  lines.push(`runId:        ${run._id}`);
  lines.push(`workflowId:   ${run.workflowId}`);
  if (run.triggerRunId) lines.push(`triggerRunId: ${run.triggerRunId}`);
  // #994: the ruled display word (Succeeded / Succeeded with warnings / …),
  // never the raw stored value in either vocabulary.
  // #935: labelled `status:` — the SAME name the `--json` payload's top-level
  // key uses and the same name the recent-runs table's column header uses, so
  // "the status" means one thing on all three screens. (It was `verdict:` here
  // only, which sent poll loops hunting a `.verdict` JSON field that never
  // existed.) The value is unchanged: still the shared runVerdict() word.
  lines.push(`status:       ${runVerdict(run)}${counts ? ` (${counts})` : ""}`);
  if (run.isTerminal) lines.push("terminal:     yes");
  // #1869: the rulebook this run followed and how it makes its voices. Both
  // silent when the run froze neither.
  const rulesLine = formatRulesLine(run.provenance);
  if (rulesLine) lines.push(rulesLine);
  const treatmentLine = voiceTreatmentLine(run.provenance);
  if (treatmentLine) lines.push(treatmentLine);
  if (run.error) lines.push(`error:        ${run.error}`);
  if (Object.keys(run.inputs ?? {}).length > 0) {
    const inputs = Object.entries(run.inputs).map(([k, v]) => `${k}=${v}`).join(", ");
    lines.push(`inputs:       ${inputs}`);
  }
  // #1079: an --auto-approve launch — say WHICH stops were waved through with
  // nobody looking, so "it finished" never quietly means "it was reviewed".
  if (run.autoApprovals && run.autoApprovals.length > 0) {
    lines.push(
      `auto-approved: ${run.autoApprovals.length} checkpoint stop${
        run.autoApprovals.length === 1 ? "" : "s"
      } (${run.autoApprovals.map((a) => a.nodeId).join(", ")}) — launched with --auto-approve, nobody reviewed these`,
    );
  }

  // #1883: a gated run draws its cheap pictures BEFORE it parks, and nothing
  // used to say the pause was coming — a reader watching a healthy run render
  // for minutes had no way to tell it apart from one running straight through,
  // and cancelled it. The server decides whether the stop is still ahead (it
  // alone can see the graph); this only speaks what it was told.
  if (run.pauseAhead) {
    // Its own paragraph: it is a sentence, and the header above it is a column
    // of `key: value` lines a reader skims rather than reads.
    lines.push("");
    lines.push(pauseAheadLine(run.pauseAhead, { placeFirst: boardDrawsThePlaceFirst(run), endCard: run.endCardAsked === true }));
  }

  // #923/#929: while the run is parked at a REVIEW stop (a checkpoint, or a
  // legacy park), the pausedNodeId is the truth even though its node row already
  // reads `done` — flag it (and its outputs) so nothing reads as
  // finished/approved before the human resolves.
  // #931: branch on the park KIND — repair/slots/call parks are also parked
  // awaiting approval, but their paused node holds nothing to review, so they
  // must NOT be relabeled.
  const parkedNodeId = gateParkedNodeId(
    run.status,
    run.pauseReason,
    run.pausedNodeId,
  );

  if (run.nodes.length > 0) {
    lines.push("");
    lines.push(`Nodes (${run.nodes.length}):`);
    for (const node of run.nodes) {
      lines.push(progressLine(node, parkedNodeId !== undefined && node.nodeId === parkedNodeId));
      for (const output of node.outputs) lines.push(...outputLines(output));
    }
  }

  // #1002 (Exit Contract): the workflow's PROMISED results, answered slot by
  // slot — named, typed, and explicit about what did NOT arrive. Rendered above
  // the flat `Outputs:` bag, which stays exactly as it was for back-compat.
  // Optional on the wire: an older backend omits `deliveries` entirely.
  if (run.deliveries && run.deliveries.length > 0) {
    lines.push("");
    lines.push(`Deliveries (${run.deliveries.length}):`);
    for (const delivery of run.deliveries) {
      lines.push(...deliveryLines(delivery, parkedNodeId));
    }
  }

  if (run.outputs && run.outputs.length > 0) {
    lines.push("");
    lines.push(`Outputs (${run.outputs.length}):`);
    for (const output of run.outputs) {
      lines.push(
        ...runOutputLines(
          output,
          parkedNodeId !== undefined && output.nodeId === parkedNodeId,
        ),
      );
    }
  }

  // #893: continue any chat sessions this run opened.
  if (run.sessions && run.sessions.length > 0) {
    lines.push("");
    lines.push(`Sessions (${run.sessions.length}):`);
    for (const s of run.sessions) {
      lines.push(
        `  session: ${s.sessionId} · "${s.title}" · continue: exodus session chat ${s.sessionId} "..."`,
      );
    }
  }

  return lines.join("\n");
}

/**
 * The one unapproved-content phrase — the Outputs artifact suffix and the
 * Deliveries held header both speak it (#929/#1249), and sharing the literal
 * is what keeps the two sections from ever drifting apart.
 */
const NOT_YET_APPROVED = "awaiting approval, not yet approved";

/**
 * Render one flattened final deliverable — the chaining surface (#508).
 * #929: when the run is parked and this deliverable belongs to the parked node,
 * `awaitingReview` flags it so an agent harvesting outputs from a run that is
 * awaiting approval can't mistake unreviewed output for approved copy.
 */
function runOutputLines(output: WorkflowRunOutput, awaitingReview = false): string[] {
  const slug = output.botSlug ? ` (${output.botSlug})` : "";
  const review = awaitingReview ? ` — ${NOT_YET_APPROVED}` : "";
  if (output.type === "image") {
    return [`  ${output.label} [image]${slug}: ${output.imageUrl ?? output.imageId ?? "(no url)"}${review}`];
  }
  // #539 media deliverables — one line each; the JSON output carries full detail.
  if (output.type === "video") {
    const tag = output.final === true ? "final video" : "video";
    return [`  ${output.label} [${tag}]${slug}: ${output.videoUrl ?? "(no url)"}${review}`];
  }
  if (output.type === "audio") {
    return [`  ${output.label} [audio]${slug}: ${output.audioUrl ?? "(no url)"}${review}`];
  }
  if (output.type === "document") {
    const name = output.filename ? ` ${output.filename}` : "";
    return [
      `  ${output.label} [document]${slug}:${name} ${output.documentUrl ?? "(no url)"}${review}`,
    ];
  }
  if (output.type === "frames") {
    const n = output.frames?.length ?? 0;
    return [`  ${output.label} [frames]${slug}: ${n} scene${n === 1 ? "" : "s"}${review}`];
  }
  if (output.type === "storyboard") {
    return [`  ${output.label} [storyboard]${slug}: use --json for the scene plan${review}`];
  }
  const raw = output.text ?? "";
  const normalized = raw.replace(/\s+/g, " ").trim();
  const body = truncateText(raw, 400);
  const note =
    normalized.length > 400 ? "\n    (truncated — use --json for the full text)" : "";
  return [`  ${output.label} [text]${slug}${review}:`, `    ${body}${note}`];
}

/**
 * #1002: render ONE delivery slot — the header line names the slot the way the
 * workflow's author named it (`label (key) · type · status`), and the artifacts
 * that filled it follow indented beneath, reusing the same one-line-per-artifact
 * rendering the flat Outputs block uses. An unfulfilled slot has no artifacts,
 * so its header carries the producer's error instead — that missing-result
 * report is the whole point of the contract.
 */
function deliveryLines(
  delivery: WorkflowRunDelivery,
  parkedNodeId?: string,
): string[] {
  // #1249: the backend counts a settled checkpoint row as a done producer, so
  // a slot fed through an UNAPPROVED checkpoint arrives marked "delivered"
  // while the Output node is still idle. The parked node is the truth (#923):
  // when the slot's artifacts come off that node's wire, render the hold —
  // this section and the Outputs section must never disagree about the same
  // delivery. A slot fed by some OTHER, already-resolved producer on the same
  // parked run stays "delivered".
  const heldArtifact = (a: WorkflowRunOutput) =>
    parkedNodeId !== undefined && a.nodeId === parkedNodeId;
  const held = delivery.status === "delivered" && delivery.artifacts.some(heldArtifact);
  const status = held
    ? `held — ${NOT_YET_APPROVED}`
    : delivery.status === "unfulfilled" && delivery.error
      ? `unfulfilled — ${delivery.error}`
      : delivery.status;
  const lines = [`  ${delivery.label} (${delivery.key}) · ${delivery.type} · ${status}`];
  for (const artifact of delivery.artifacts) {
    // runOutputLines already indents by 2; nest one level under the slot header.
    // A held slot's artifacts carry the same #929 flag the Outputs block shows.
    for (const line of runOutputLines(artifact, heldArtifact(artifact))) {
      lines.push(`  ${line}`);
    }
  }
  return lines;
}

export async function statusFlow(
  // #1002: --out <dir> saves the run's delivered outputs to files. It needs a
  // specific run, so it only pairs with --id.
  opts: { id?: string; json: boolean; out?: string },
  deps: WorkflowRunDeps,
): Promise<FlowResult> {
  if (opts.out !== undefined && !opts.id) {
    return {
      code: 1,
      lines: [
        "--out saves ONE run's outputs, so it needs the run: exodus workflow status --id <runId> --out <dir>",
      ],
    };
  }

  const path = opts.id ? `${STATUS_PATH}?runId=${encodeURIComponent(opts.id)}` : STATUS_PATH;
  const res = await deps.get(path);
  if (!res.ok) return asErrorResult(res, opts.json);

  const saved =
    opts.out !== undefined && opts.id
      ? await saveDeliveries(res.data as WorkflowRun, opts.out, deps)
      : undefined;

  if (opts.json) {
    // Additive, and only when --out was passed: the paths that landed.
    const payload = saved ? { ...(res.data as object), saved: saved.paths } : res.data;
    return { code: 0, lines: [JSON.stringify(payload)] };
  }

  if (opts.id) {
    const lines = [formatWorkflowRun(res.data as WorkflowRun)];
    if (saved) lines.push("", ...saved.lines);
    return { code: 0, lines };
  }
  const runs = ((res.data as { runs?: WorkflowRunProjection[] }).runs ?? []);
  return { code: 0, lines: [formatRecentRuns(runs)] };
}
