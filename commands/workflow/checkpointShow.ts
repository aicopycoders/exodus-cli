/** Workflow CLI checkpoint show formatter and flow. Moved from exodus/commands/workflow.ts. */
import type { ArtifactItemIdentity, WorkflowRunNode, WorkflowRun } from "./runTypes.js";
import type { WorkflowRunDeps, FlowResult } from "./deps.js";
import { truncateText } from "./shared.js";
import { errLine, preflightPark } from "./inbox.js";

// ── Checkpoint verbs (#998) ───────────────────────────────────────────────
//
// A checkpoint park is a run that reached a Checkpoint box — its own node kind
// ("checkpoint", #1069), sitting on a wire between two steps and passing what
// arrives straight through once it is approved. The run parks with pauseReason
// "checkpoint" and waits — indefinitely — for the member to approve what is
// waiting there, hand-edit it first, re-run the step feeding the box, or cancel
// the run. (Graphs authored before #1069 carried a per-node switch instead;
// those auto-convert to a box, and frozen runs that parked on the old switch
// still resolve through these same verbs.)
//
// The one exception is a run launched with `--auto-approve` (#1079): that run
// was deliberately sent off unattended, so the server approves each Checkpoint
// the moment it is reached — artifact untouched, stop recorded as
// auto-approved — and the run never parks for these verbs at all.
//
// It is NOT a Gate node: there are no selection-port candidates and nothing to
// "pick". What the member reviews is the plain text held at the box, so the
// numbering below covers EVERY text artifact the parked node carries.

/**
 * One reviewable output held at the checkpoint, numbered 1-based for the
 * member, each carrying its index into the node's FULL outputs array — which is
 * what /checkpoint/edit's `outputIndex` means. Non-text artifacts (images,
 * session handles, …) are skipped in the NUMBERING but still occupy their real
 * index, so `n` and `outputIndex` diverge exactly as they should.
 */
interface CheckpointOutput {
  n: number;
  outputIndex: number;
  text: string;
  label?: string;
  humanEdited: boolean;
  /**
   * #1014: present when this output came out of a Splitter lane. Grouping the
   * listing by it is PRESENTATION ONLY — `n` keeps counting straight through
   * every text output so `edit <n>` means the same thing it always did.
   */
  item?: ArtifactItemIdentity;
}

export function checkpointOutputs(run: WorkflowRun): CheckpointOutput[] {
  const node = (run.nodes ?? []).find((x) => x.nodeId === run.pausedNodeId);
  if (!node) return [];
  const out: CheckpointOutput[] = [];
  let n = 0;
  (node.outputs ?? []).forEach((a, idx) => {
    // Only a text artifact is editable (the server's editNodeTextArtifact
    // refuses anything else), so only text artifacts get a number.
    if (a.type !== "text") return;
    n += 1;
    out.push({
      n,
      outputIndex: idx,
      text: a.text,
      label: a.label,
      humanEdited: !!a.humanEdited,
      ...(a.item ? { item: a.item } : {}),
    });
  });
  return out;
}

/**
 * #1014: the DISTINCT lane items on a checkpoint's outputs, ascending by index.
 * Empty for an ordinary checkpoint — which is the switch between the flat
 * listing and the item-grouped one, and between plain approve and `--reject`.
 */
function checkpointItemIndexes(outputs: CheckpointOutput[]): number[] {
  const seen = new Set<number>();
  for (const o of outputs) if (o.item) seen.add(o.item.index);
  return [...seen].sort((a, b) => a - b);
}

/** The parked step's node row, for the "which step is this?" header. */
function checkpointNode(run: WorkflowRun): WorkflowRunNode | undefined {
  return (run.nodes ?? []).find((x) => x.nodeId === run.pausedNodeId);
}

/** One numbered output row — the same shape flat or grouped, so `n` never moves. */
function checkpointOutputRow(o: CheckpointOutput, indent: string): string {
  const label = o.label ? ` [${o.label}]` : "";
  const edited = o.humanEdited ? "  (edited)" : "";
  return `${indent}${o.n}.${label} ${truncateText(o.text, 200)}${edited}`;
}

/**
 * Human list of the step's outputs (truncated); full text lives in --json.
 *
 * #1014: when the outputs carry lane identity, the SAME numbered rows are
 * grouped under "Item N of M" headings so the member can see which lane each
 * one came from. The numbering is untouched — row 4 is still `edit 4` — because
 * the grouping is a view over one flat, index-addressed list, not a renumbering.
 * Outputs with no item (a shared artifact the node emitted once) are listed last
 * under their own heading rather than being silently folded into item 1.
 */
function formatCheckpointOutputs(outputs: CheckpointOutput[]): string {
  if (outputs.length === 0) return "  (this step produced no text to review)";
  const indexes = checkpointItemIndexes(outputs);
  if (indexes.length === 0) {
    return outputs.map((o) => checkpointOutputRow(o, "  ")).join("\n");
  }
  const lines: string[] = [];
  for (const index of indexes) {
    const rows = outputs.filter((o) => o.item?.index === index);
    // `total` is stamped on the artifact at emit time — read it off the row
    // rather than counting what survived, so a culled batch still reads honestly.
    const total = rows[0]?.item?.total ?? indexes.length;
    lines.push(`  Item ${index + 1} of ${total}`);
    for (const row of rows) lines.push(checkpointOutputRow(row, "    "));
  }
  const shared = outputs.filter((o) => !o.item);
  if (shared.length > 0) {
    lines.push("  Not tied to an item");
    for (const row of shared) lines.push(checkpointOutputRow(row, "    "));
  }
  return lines.join("\n");
}

/** Out-of-range error for a checkpoint output number, naming the real range. */
export function checkpointRangeError(num: number, count: number, json: boolean): FlowResult {
  const range = count > 0 ? ` (valid: 1–${count})` : "";
  return errLine(
    `Output ${num} is out of range — this step has ${count} text output${count === 1 ? "" : "s"}${range}.`,
    json,
  );
}

export async function checkpointShowFlow(
  runId: string,
  opts: { json: boolean },
  deps: WorkflowRunDeps,
): Promise<FlowResult> {
  const pf = await preflightPark(runId, "checkpoint", "workflow checkpoint", opts.json, deps);
  if (!pf.ok) return pf.result;
  const outputs = checkpointOutputs(pf.run);
  const node = checkpointNode(pf.run);
  const itemIndexes = checkpointItemIndexes(outputs);
  if (opts.json) {
    return {
      code: 0,
      lines: [
        JSON.stringify({
          runId,
          pausedNodeId: pf.run.pausedNodeId,
          pausedNodeKind: node?.kind,
          ...(node?.botSlug ? { botSlug: node.botSlug } : {}),
          // #1014: 0-based item indexes present on this step's outputs, so an
          // agent can build `--reject` (1-based) without re-deriving them.
          ...(itemIndexes.length > 0 ? { itemIndexes } : {}),
          outputs: outputs.map((o) => ({
            n: o.n,
            text: o.text,
            ...(o.label ? { label: o.label } : {}),
            humanEdited: o.humanEdited,
            ...(o.item ? { item: o.item } : {}),
          })),
        }),
      ],
    };
  }
  const stepLabel = node
    ? `${node.nodeId} (${node.botSlug ? `${node.kind}: ${node.botSlug}` : node.kind})`
    : (pf.run.pausedNodeId ?? "-");
  const itemsNote =
    itemIndexes.length > 0
      ? [
          `This step ran once per item (${itemIndexes.length} of them). Approve keeps every item;`,
          "reject drops the ones you name and the run carries on with the rest.",
          "",
        ]
      : [];
  const rejectLine =
    itemIndexes.length > 0
      ? [`Reject:  exodus workflow checkpoint ${runId} approve --reject 2 --wait`]
      : [];
  return {
    code: 0,
    lines: [
      `Checkpoint — ${pf.run.workflowName}`,
      `runId:      ${runId}`,
      `step:       ${stepLabel}`,
      "",
      "The run is holding at this checkpoint until you say go.",
      "",
      ...itemsNote,
      `Its output (${outputs.length}):`,
      formatCheckpointOutputs(outputs),
      "",
      `Approve: exodus workflow checkpoint ${runId} approve --wait`,
      ...rejectLine,
      `Edit:    exodus workflow checkpoint ${runId} edit 1 --text "..."`,
      `Redo:    exodus workflow checkpoint ${runId} retry --wait`,
      `Cancel:  exodus workflow cancel ${runId} --reason "..."`,
    ],
  };
}
