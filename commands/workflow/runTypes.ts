/** Workflow run, artifact, output, delivery, node, pause, and provenance types. Moved from exodus/commands/workflow.ts. */
import { LEGACY_WORKFLOW_RUN_STATUS_VALUES, type RunStatus } from "../../lib/runStatus.js";
import type { RunDeliverySummary } from "../../lib/runVerdict.js";

// A workflow run's status, in EITHER vocabulary. #994 renamed the stored
// values (awaiting-review→awaiting-approval, completed→succeeded,
// partial→succeeded-with-warnings, canceled→cancelled), but a published CLI
// meets both old and new backends, so both forms stay assignable — and EVERY
// comparison in this file goes through normalizeRunStatus rather than testing a
// literal. #539's two extra states survive the rename: "awaiting-approval"
// (parked, waiting on a human — NONterminal) and "cancelled" (terminal).
export type WorkflowRunStatus =
  | RunStatus
  | (typeof LEGACY_WORKFLOW_RUN_STATUS_VALUES)[number];

export type WorkflowNodeRunStatus = "idle" | "running" | "done" | "failed" | "skipped";

/**
 * #1014: an artifact's LANE IDENTITY — which item of a Splitter's fan-out it
 * belongs to. `index` is 0-based; `total` is the item count stamped when the
 * item was emitted, so "Item 3 of 7" needs no second lookup. Absent on every
 * artifact from an ordinary (un-fanned) node — that absence is exactly how the
 * runner knows to execute a node once instead of once per item.
 */
export interface ArtifactItemIdentity {
  index: number;
  total: number;
}

export type WorkflowArtifact =
  // #891: a retired Gate node's selection-port candidates were text
  // artifacts carrying `port: "selection"`; `humanEdited` flips once a reviewer
  // hand-edits one. Both optional so non-gate text artifacts stay shape-compatible.
  | {
      type: "text";
      text: string;
      label?: string;
      port?: string;
      humanEdited?: boolean;
      item?: ArtifactItemIdentity;
    }
  | { type: "primer"; text: string; primerKind: string; item?: ArtifactItemIdentity }
  | { type: "image"; storageId: string; imageUrl?: string; item?: ArtifactItemIdentity }
  // #855 (MS-1) / #926: a session handle recorded on a session-mode Bot's
  // outputs (port "session"). Read-only since #1012 retired the two node kinds
  // that consumed session wires — it deep-links the chat surface (mirror of
  // convex graph.ts).
  | {
      type: "session";
      sessionId: string;
      label?: string;
      port?: string;
      item?: ArtifactItemIdentity;
    };

/**
 * A FINAL deliverable (#508): a producing node's artifact wired into the Output
 * collector, flattened to the top level of the run so an agent can chain a run's
 * results without re-deriving the graph. Text carries the full chaining surface.
 */
export interface WorkflowRunOutput {
  nodeId: string;
  botSlug?: string;
  type: "text" | "image" | "video" | "audio" | "document" | "frames" | "storyboard";
  label: string;
  text?: string;
  imageUrl?: string;
  imageId?: string;
  // #539 video pipeline deliverables — kept in lockstep with the canonical
  // convex/workflows.ts WorkflowRunOutputEntry (see the assignability guards in
  // exodus/commands/__tests__/workflow.test.ts).
  videoUrl?: string;
  audioUrl?: string;
  durationSec?: number;
  sceneIndex?: number;
  // True on the stitched final ad video (#550) — distinguishes it from clips.
  final?: boolean;
  // #1747: the word timings the artifact itself carries (a clip's own dialogue
  // or a narration track's), seconds from the start of that media.
  words?: Array<{ w: string; s: number; e: number }>;
  frames?: Array<{ sceneIndex: number; imageUrl?: string }>;
  storyboardJson?: string;
  // An uploaded document passed straight through from an Asset Input node.
  documentUrl?: string;
  filename?: string;
  mimeType?: string;
  // #1078: what the MACHINE made, when a member changed this artifact at a
  // review stop. Present only on a hand-changed deliverable, so an untouched
  // run's payload is byte-identical to what it always shipped.
  humanEdited?: boolean;
  originalText?: string;
  originalImageUrl?: string;
  originalVideoUrl?: string;
}

/**
 * #1002: the delivery type of one Output slot — what KIND of result it promises.
 * Mirror of convex/lib/workflow/graph.ts OutputSlotType.
 */
export type WorkflowOutputSlotType = "text" | "structured" | "asset" | "collection";

/**
 * #1002 (Exit Contract): ONE promised result of a run — an Output node's named,
 * typed delivery slot, plus whether it actually arrived.
 *
 * `outputs` above is a flat bag of everything that reached any Output collector;
 * this is the workflow's exit CONTRACT answered slot by slot, so the CLI can say
 * what is missing (`unfulfilled`, with the producing node's error) and not just
 * what showed up. Kept in lockstep with the canonical convex/workflows.ts
 * WorkflowRunDelivery (see the assignability guards in
 * exodus/commands/__tests__/workflow.test.ts).
 */
export interface WorkflowRunDelivery {
  key: string;
  label: string;
  type: WorkflowOutputSlotType;
  description?: string;
  order: number;
  /** The Output node that owns this slot (not the producing node). */
  nodeId: string;
  status: "delivered" | "unfulfilled";
  error?: string;
  artifacts: WorkflowRunOutput[];
}

export interface WorkflowRunNode {
  nodeId: string;
  kind: string;
  /** The Genesis bot a Bot node ran (server-provided); absent on other kinds. */
  botSlug?: string;
  status: WorkflowNodeRunStatus;
  error?: string;
  /** COP-295: a failed step's member sentence, and whether a retry of that step can go another way (server-provided). */
  memberStop?: { sentence: string; retry: boolean };
  startedAt?: number;
  completedAt?: number;
  outputs: WorkflowArtifact[];
}

export interface WorkflowCounts {
  done: number;
  failed: number;
  skipped: number;
  total: number;
}

/**
 * #893: a chat session spun up by a session-mode Bot during this run. The
 * status surface lists these so an operator/agent can continue the conversation
 * with `exodus session chat`. Optional — older backends omit the field.
 */
export interface WorkflowRunSession {
  sessionId: string;
  nodeId: string;
  title: string;
  botSlug: string;
}

/**
 * #891: WHY a run parked. "taste" = a LEGACY park at the retired Gate node
 * (#1012 — nothing emits it now, but frozen runs carry it and the CLI still has
 * to say something honest about them); "repair" = a require-all collector stalled
 * on a dead input; "slots" = a nested child awaiting the member's slot answers;
 * "call" = a parent parked on a child (never actionable, filtered out of the
 * inbox). Absent on legacy video cost-gate parks.
 * #998 adds "checkpoint": the run has reached a Checkpoint box and is holding
 * there for the member's approve / edit / retry / cancel — the `workflow
 * checkpoint` cluster. (#1069 turned the pause-for-approval into that dedicated
 * box, sitting on a wire between two steps; it used to be a per-node switch.
 * The reason word on the wire never changed, so both park shapes — a frozen run
 * from before the change, and a new one — resolve through the same verbs.)
 */
export type WorkflowPauseReason =
  | "taste"
  | "repair"
  | "slots"
  | "call"
  | "checkpoint"
  // Stop 4: a video run made its pilot clip and waits before the other clips.
  | "pilot";

/**
 * #891: a slot a "slots"-parked run awaits — mirror of convex
 * workflows.ts PendingSlot. Only `id` is load-bearing for the CLI answer verb.
 */
export interface WorkflowPendingSlot {
  id: string;
  label?: string;
  state?: string;
  nodeId?: string;
  configKey?: string;
  value?: string;
  hint?: string;
}

/**
 * #1869 — whose saved format rules a run followed. The server's member-safe
 * projection (convex/lib/workflow/runProvenance.ts), mirrored here because the
 * CLI builds standalone; the mirror is pinned to the original by a compile-time
 * assignment in exodus/__tests__/workflow.test.ts.
 *
 * Every field is optional to READ: a backend older than #1869 sends no
 * provenance at all, and the CLI then prints nothing about the rules.
 */
export interface RunFormatProvenance {
  via: "show" | "rig-node";
  nodeId?: string;
  rigId: string;
  rigName: string;
  rulesFrom?: { rigId: string; rigName: string };
  specVersion: string | null;
}

/**
 * #1869 — how a run makes its voices, and who decided. A Show decided at setup;
 * a Show-less launch decided when it started. `unreadable` means the stamp on
 * the run is damaged, which is printed rather than hidden: such a run renders
 * nothing and the member should hear why.
 */
export type VoicePath =
  | "sts-revoice"
  | "lipsync-retarget"
  | "native-prompt"
  | "omni-audio-ids"
  | "gemini-direct"
  | "voice-first";

export type RunVoiceProvenance =
  | { source: "show"; path: VoicePath }
  | {
      source: "launch";
      path: VoicePath;
      descriptions: { speaker: string; description: string }[];
    }
  | { source: "unreadable" };

export interface RunProvenance {
  format: RunFormatProvenance | null;
  voice: RunVoiceProvenance | null;
}

export interface WorkflowRun {
  _id: string;
  workflowId: string;
  workflowName: string;
  /**
   * #1347: the run's OWN name, and the module face that launched it. All
   * three already ride `projectRun`, conditionally — the CLI simply never
   * declared them. Every run of the hidden "+ New → Copy" face shares one
   * `workflowName`, so without them this screen lists them all under the same
   * word. Optional for deploy skew as much as for absence: an older backend
   * sends none of them, and the naming rules fall back to `workflowName`.
   */
  runTitle?: string;
  title?: string;
  moduleKey?: string;
  status: WorkflowRunStatus;
  error?: string;
  counts?: WorkflowCounts;
  inputs: Record<string, string>;
  triggerRunId?: string;
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
  isTerminal: boolean;
  nodes: WorkflowRunNode[];
  /** Flattened final deliverables (#508) — present on the run-detail response. */
  outputs?: WorkflowRunOutput[];
  /**
   * #1002: the run's named, typed delivery slots. Optional — an older backend
   * omits the field entirely, so every render must tolerate its absence.
   */
  deliveries?: WorkflowRunDelivery[];
  /**
   * #1261: the COUNTED twin of `deliveries` — how many of the run's promised
   * slots arrived. The recent-runs LIST gets this instead of the full contract
   * (a list must never ship every run's artifacts), and it is exactly what the
   * shared verdict needs, so the list and the detail reach the same word.
   * Absent on the run detail (which carries `deliveries` itself) and on any
   * backend older than #1261 — absent means "can't say", never "nothing".
   */
  deliverySummary?: RunDeliverySummary;
  /** #893: chat sessions this run opened (session-mode bots). */
  sessions?: WorkflowRunSession[];
  // #891: the park surface. Present on a parked run-detail; the
  // checkpoint/repair/answer verbs preflight against these.
  pauseReason?: WorkflowPauseReason;
  pausedNodeId?: string;
  pendingSlots?: WorkflowPendingSlot[];
  /**
   * #1079: the checkpoint stops a `--auto-approve` launch released with nobody
   * looking, in release order. Optional — absent on every ordinary run and on
   * older backends that predate the flag.
   */
  autoApprovals?: { nodeId: string; approvedAt: number }[];
  /**
   * #1869: whose saved format rules this run followed. Absent when it followed
   * none, and on every backend older than #1869.
   */
  provenance?: RunProvenance;
  /**
   * #1883: the approval stop this run is still headed for. The server owns the
   * whole predicate, so absence is the wire shape of a run that is already
   * parked there, one that was approved, a terminal run, a run nothing will
   * stop (#1893 d: neither the author's gate switch nor the direction fence),
   * a board whose worker recorded no fence verdict, and every backend older
   * than #1883. A promise is therefore worth acting on and silence is not
   * worth reading anything into. `after` says what has been rendered by the
   * time it parks: "frames" means the cheap pictures came first, "storyboard"
   * means nothing was drawn yet. `selfApproves` (#2587): a paste-a-script run
   * checks its own storyboard at that stop and goes on by itself when every
   * check passes, so it only truly pauses when one fails. Absent on runs that
   * wait for a click, and on every backend older than #2587.
   */
  pauseAhead?: { nodeId: string; after: "frames" | "storyboard" | "picks" | "pilot"; selfApproves?: true; songPart?: true; wholeWhen?: string };
  /** COP-393: the run's lock asks for an end card (convex videoRunView.ts endCardForCli). Absent otherwise, and from older servers. */
  endCardAsked?: true;
}

export type WorkflowRunProjection = Omit<WorkflowRun, "nodes"> & { nodes?: never };

export interface WorkflowRunStartResponse {
  runId: string;
  triggerRunId: string;
  /**
   * #1082: additive, optional server-side heads-ups about the run that just
   * launched. The CLI's own describe pre-check is the primary mechanism (it
   * works against backends that never send this), so anything here that repeats
   * a warning already said is dropped — see serverWarningsToPrint.
   */
  warnings?: string[];
  /**
   * #1846: the voices the server actually attached to this run, echoed back so
   * the launch receipt can say them. An array (not a map) because a speaker
   * name is free text and need not be ASCII.
   */
  launchVoices?: Array<{ speaker: string; voiceId: string; label?: string }>;
  /**
   * #1869: the saved format rules this run froze, and anything worth knowing
   * about the run that started — never a reason it didn't. Both absent on a run
   * that froze no rules, and on every backend older than #1869.
   */
  format?: RunFormatProvenance;
  /**
   * #1869: how this run makes its voices, echoed back off the row it froze so
   * the receipt can never describe a treatment the run did not actually take.
   * Absent on a run started without one, and on every backend older than #1869.
   */
  voice?: RunVoiceProvenance;
  advisories?: string[];
}
