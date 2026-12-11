/** Workflow contract, trigger, and import/graph error types. Moved from exodus/commands/workflow.ts. */

// ── Contract shapes (mirror convex/lib/workflow/importExport.ts) ─────────
// exodus builds standalone, so these cannot import convex/lib at runtime.
// __tests__/workflow.test.ts pins them with mutual assignment checks.

// Mirrors convex NODE_KINDS — #538 adds the Rig node and #539 adds the
// storyboard→media video kinds. Kept in lockstep so the mutual-assignment pins
// in __tests__/workflow.test.ts stay type-compatible with the widened convex
// contract.
export type WorkflowNodeKind =
  // #1072: the ONE-QUESTION input (titled "Input" in the app). The wire name
  // stays "brief" forever so every saved graph keeps loading.
  | "brief"
  // #1072: the real Brief — a multi-field intake FORM. Mirror of convex
  // NODE_KINDS. Each declared row is its own launch key, so the CLI keeps
  // addressing them exactly as it always has (`--input key=value`).
  | "brief-form"
  // The Asset Input node — mirror of convex NODE_KINDS. A source node whose
  // run-launch value is ONE uploaded file.
  | "asset"
  | "bot"
  | "primer"
  | "image"
  // #1004: the Image Rig — mirror of convex NODE_KINDS. The batch image door
  // (a firing plan of engine lines); distinct from the video/CASTS "rig" below.
  | "image-rig"
  | "rig"
  | "storyboard"
  | "reference"
  | "scene-frames"
  | "video"
  | "voiceover"
  | "output"
  // #1012: "push" and "gate" RETIRED in 2.0 — mirror of the same removal in
  // convex NODE_KINDS. Loops (bot config.loops) replaced Push; the Checkpoint
  // node ("checkpoint", below) replaced Gate.
  // #861 (MS-7): the Call node — mirror of convex NODE_KINDS.
  | "call"
  // #603 Video-module member-gate kinds (module templates only — the CLI
  // never authors them, but describe/export must round-trip them).
  | "show-set"
  | "show-cast"
  | "show-voices"
  | "product-truth"
  // #857 (MS-3): the Transform node — mirror of convex NODE_KINDS.
  | "transform"
  // #1001: the Formatter node — mirror of convex NODE_KINDS.
  | "formatter"
  // #1014: the Splitter node — mirror of convex NODE_KINDS.
  | "splitter"
  // #1020: the Collector node — mirror of convex NODE_KINDS. Closes a
  // Splitter's open fan back into one artifact. Name-collides on purpose with
  // the retired `collector` TRANSFORM FACE (the node replaces it).
  | "collector"
  // #1069: the Checkpoint node — mirror of convex NODE_KINDS. The
  // pause-for-approval as a box on a wire; it retires the per-node
  // `config.checkpoint` switch, which old graphs auto-convert away at every
  // door. (The `workflow checkpoint` verb cluster keys on the run's pauseReason
  // and is unchanged by this.)
  | "checkpoint"
  // #1073: the Prompt node — mirror of convex NODE_KINDS. "The prompt IS the
  // bot", promoted from a bot slug to a kind of its own: one provider call on
  // the workspace's own LLM key with the member's body, whose distinct
  // {{variable}} slots ARE its required input ports. It COEXISTS with the older
  // bot node carrying slug "prompt" — nothing is converted — so export/import
  // must round-trip both shapes.
  | "prompt"
  // Stop 2: the picks box a format puts in front of a script run's storyboard — mirror of convex NODE_KINDS.
  | "picks";

/**
 * #861 (MS-7): a workflow's exposed input slot — mirror of convex/lib/workflow/
 * graph.ts WorkflowSlot. Kept in lockstep so an export/import round-trips slots.
 */
export type WorkflowSlotState = "locked" | "auto" | "ask" | "inferred";

export interface WorkflowSlot {
  id: string;
  label: string;
  state: WorkflowSlotState;
  nodeId: string;
  configKey: string;
  value?: string;
  hint?: string;
}

export interface WorkflowNode {
  id: string;
  kind: WorkflowNodeKind;
  position: { x: number; y: number };
  config: Record<string, unknown>;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  sourceHandle: string;
  target: string;
  targetHandle: string;
}

/**
 * #862 (MS-8): a workflow's automatic trigger — mirror of convex/lib/workflow/
 * graph.ts WorkflowTrigger (a workflow PROPERTY, not a node). Kept in lockstep
 * so an export/import round-trips triggers.
 */
// The event vocabulary — mirror of convex WORKFLOW_TRIGGER_EVENTS. A literal
// union (not string) so the mutual-assignment pin holds; a new platform event
// is a one-line addition here in lockstep with the convex catalog.
export type WorkflowTriggerEvent = "winner-promoted";

// A trigger's two optional payloads. The CLI only carries them between the file
// and the server, which owns every rule about what is legal in them — but they
// are mirrored in full rather than left opaque, because the mutual-assignment
// pin below is what stops an export/import from silently dropping one.

/** Mirror of convex ImageRigLineOverride (#1084) — a per-run patch to ONE
 *  firing line, merged field-wise into the stored one. */
export interface ImageRigLineOverride {
  count?: number;
  aspects?: string[];
  adType?: string;
  style?: string;
  memeFormat?: string;
  steering?: string;
  copyPin?: string;
}

/** Mirror of convex ImageRigPlanOverride — a WHOLE-plan replacement. */
export interface ImageRigPlanOverride {
  lines?: unknown[];
  steering?: string;
  defaultAspects?: string[];
  defaultStyle?: string;
  model?: string;
  confirmLargeRun?: boolean;
}

/** Mirror of convex ImageRigNodeOverride — what one Image Rig node accepts. */
export interface ImageRigNodeOverride {
  plan?: ImageRigPlanOverride;
  lines?: Record<string, ImageRigLineOverride>;
  confirmLargeRun?: boolean;
  model?: string;
}

/** Mirror of convex ImageRigOverrides — one entry per Image Rig node re-aimed. */
export type ImageRigOverrides = Record<string, ImageRigNodeOverride>;

/** Mirror of convex VoiceRequest (#1863) — one launch voice as the STORED list
 *  holds it, keyed by the speaker name the run's own script declares. */
export interface VoiceRequest {
  who: string;
  choice: { kind: "pin"; voiceId: string; label?: string } | { kind: "clear" };
}

/** Mirror of convex TriggerVoiceMap — the same voices as a member AUTHORS them,
 *  identical to a voices.json: a string pins, an object pins with a label, null
 *  clears. */
export type TriggerVoiceMap = Record<
  string,
  string | { voiceId: string; label?: string } | null
>;

export type WorkflowTrigger =
  | {
      type: "event";
      event: WorkflowTriggerEvent;
      enabled: boolean;
      imageRigOverrides?: ImageRigOverrides;
      voices?: VoiceRequest[];
    }
  | {
      type: "cron";
      cron: string;
      enabled: boolean;
      imageRigOverrides?: ImageRigOverrides;
      voices?: VoiceRequest[];
    };

type WithoutVoices<T> = T extends unknown ? Omit<T, "voices"> : never;

/**
 * Mirror of convex WorkflowContractTrigger (#1863): a trigger AS IT READS IN A
 * CONTRACT file. Identical to the stored union except `voices`, which an export
 * writes — and a member authors — as the voices.json map, so a workflow file
 * reads like the voices file beside it.
 */
export type WorkflowContractTrigger = WithoutVoices<WorkflowTrigger> & {
  voices?: TriggerVoiceMap;
};

export interface WorkflowContractJson {
  contract: "exodus-workflow";
  version: number;
  /** Update anchors (#509) — present on exports; PURELY meta, not graph. */
  workflowId?: string;
  updatedAt?: string;
  name: string;
  description?: string;
  /** #861 (MS-7): exposed slots — optional, omitted when absent (mirror). */
  slots?: WorkflowSlot[];
  /** #862 (MS-8): triggers — optional, omitted when absent (mirror). In a FILE,
   *  so `voices` is the authored map (#1863), not the stored list. */
  triggers?: WorkflowContractTrigger[];
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

export interface UnresolvedWorkflowRef {
  nodeId: string;
  ref: "persona" | "primer";
  value: string;
  message: string;
}

export interface WorkflowImportResult {
  name: string;
  created: boolean;
  workflowId?: string;
  nodeCount: number;
  edgeCount: number;
  // #921: the trigger set LIVE on the workflow after this import (in update mode
  // a contract that omits the key leaves the existing triggers, so this echoes
  // those). The CLI flags any ENABLED one — an import must never silently arm a
  // background-run rule. Optional ON THE TYPE only (deployed CLIs mirror this
  // interface and predate the field); importWorkflow always populates it.
  triggers?: WorkflowTrigger[];
  unresolved: UnresolvedWorkflowRef[];
  warnings: string[];
}

// ── Graph validation + import error mirrors (convex/lib/workflow/graph.ts +
//    importExport.ts). The dry-run/import surface hands these to an agent so it
//    can repair a contract without reading the validator source. ──────────────

export type GraphIssueCode =
  | "bad-shape"
  | "unknown-kind"
  | "duplicate-node-id"
  | "dangling-edge"
  | "unknown-port"
  | "type-mismatch"
  | "duplicate-input"
  // #1000: two launch inputs claim the same field name and at least one is an
  // Asset Input — the run-start binding rewrites that field into the frozen
  // upload payload, so a second reader of it would get JSON, not an asset id.
  | "duplicate-input-key"
  // (#1012 removed "session-fan-out" — no node kind consumes a session wire.)
  | "cycle"
  | "missing-required-input"
  | "bad-config"
  // #861 (MS-7): a defect in a workflow's exposed slot sheet.
  | "bad-slot"
  // #862 (MS-8): a malformed workflow trigger (unknown event / invalid cron).
  | "bad-trigger"
  // #1014: a Splitter with another Splitter upstream (no nested splits in v1).
  | "nested-split"
  | "fan-overlap"
  // #1014: a node downstream of a Splitter whose kind can't run once per item.
  | "lane-ineligible"
  // #1074: an Image Rig in a Splitter's OPEN fan whose COMBINED spend — the
  // Splitter's item cap × the rig's per-firing tally — busts the rig's caps
  // (50 images, or 200 with `confirmLargeRun`). A rig after a Collector fires
  // once for the whole fan and is unrestricted.
  | "fan-image-budget"
  // #1020: a Collector whose inputs don't all come from inside one Splitter's
  // open fan — it has nothing to close, or a stray wire arrived from outside
  // the fan (merging unrelated branches is a Formatter's job, not this one).
  | "collector-unpaired"
  // #1097: a structural Splitter AIMED at a field (config.sourceField) but fed
  // from a Formatter extract node's FIELD output port. That wire already
  // carries just that field's values, so there is no payload left to look a
  // field up in — clear the field name, or feed it one whole JSON payload.
  | "splitter-field-conflict"
  // #519: a wire into a brand-primer port with a Brief set to "swipe-ad" or
  // "swipe-bundle" anywhere on its upstream rail. Competitor ads are what the
  // swiper bots read FROM, never the brand's own voice, and running them
  // through the Primer Extractor/Summarizer does not launder them. Feed the
  // port a "summary" Primer (or the brand's own materials) and keep the swipe
  // Brief on the swipe port.
  | "competitor-source";

export interface GraphIssue {
  code: GraphIssueCode;
  message: string;
  nodeId?: string;
  edgeId?: string;
  /** The input/output port the defect is about, when it names one (#510). */
  portId?: string;
  /** Imperative, concrete remedy: the exact edit that fixes this issue (#510). */
  remedy?: string;
}

export type WorkflowImportErrorCode =
  | "invalid-graph"
  | "conflict"
  | "forbidden"
  | "not-found";

/** The Convex-side structured failure (importExport.ts) — mirrored for lockstep. */
export interface WorkflowImportError {
  code: WorkflowImportErrorCode;
  message: string;
  issues?: GraphIssue[];
  currentUpdatedAt?: string;
}
