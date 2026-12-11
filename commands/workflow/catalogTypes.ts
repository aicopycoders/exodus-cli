/** Workflow catalog, describe, template, list, and version types. Moved from exodus/commands/workflow.ts. */
import type { WorkflowOutputSlotType } from "./runTypes.js";

// ── Bot catalog mirrors (convex/lib/workflow/catalog.ts) ──────────────────────

// Mirrors convex PortType — #538 adds the Rig node's "rig" output, #539 adds
// the storyboard/frames/video/audio video wire types, and #603 adds the
// show-setup chain's "show" ordering wire.
export type WorkflowPortType =
  | "text"
  | "primer"
  | "image"
  | "rig"
  | "storyboard"
  | "frames"
  | "video"
  | "audio"
  // An uploaded document (Asset Input node) — its own wire type.
  | "document"
  | "show"
  // #855 (MS-1): the session handle wire (a session-mode Bot's output; no node
  // kind consumes it since #1012 retired Gate and Push).
  | "session";

export type WorkflowPrimerKind = "body" | "hook" | "headline" | "summary";

/** Mirror of convex videoModels.ts DurationSpec (catalog videoModels axis, #539). */
export type WorkflowDurationSpec =
  | { kind: "fixed"; values: number[] }
  | { kind: "range"; min: number; max: number };

/** Mirror of convex catalog.ts CatalogVideoModel (#539). */
export interface CatalogVideoModel {
  id: string;
  label: string;
  durations: WorkflowDurationSpec;
  audioTogglable: boolean;
  /** Per-model legal config.aspectRatio values (#892 — validator envelope). */
  aspectRatios: string[];
  /** Per-model legal config.resolution values (Kling's are modes std/pro). */
  resolutions: string[];
}

export type WorkflowParamKind =
  | "select"
  | "text"
  | "textarea"
  | "toggle"
  | "number"
  | "multiselect";

export interface CatalogInput {
  id: string;
  label: string;
  accepts: WorkflowPortType[];
  required: boolean;
  multi?: boolean;
  primerKinds?: WorkflowPrimerKind[];
}

export interface CatalogParam {
  key: string;
  label: string;
  kind: WorkflowParamKind;
  options?: string[];
  min?: number;
  max?: number;
  required?: boolean;
  help?: string;
  default?: string;
}

export interface CatalogBot {
  slug: string;
  name: string;
  blurb: string;
  category: string;
  categoryLabel: string;
  inputs: CatalogInput[];
  params: CatalogParam[];
  outputType: string;
}

export interface WorkflowCatalog {
  catalog: "exodus-workflow-catalog";
  version: 1;
  bots: CatalogBot[];
  vocabulary: {
    nodeKinds: string[];
    briefSources: string[];
    primerKinds: string[];
    /** #1258: the body kind's optional awareness lanes (config.primerAwareness). */
    primerAwarenessLanes: string[];
    imageModels: string[];
    aspectRatios: string[];
    imageQuantityModes: string[];
    videoModels: CatalogVideoModel[];
    categories: Array<{ id: string; label: string }>;
  };
  customBot: {
    slug: "custom";
    configKey: "customSlug";
    inputs: CatalogInput[];
    summaryOnlySlugs: string[];
    notes: string;
  };
  promptBot: {
    slug: "prompt";
    configKey: "promptText";
    inputs: CatalogInput[];
    notes: string;
  };
}

// ── Describe contract mirrors (convex/lib/workflow/describe.ts) ────────────────

export type WorkflowBriefSource =
  | "text"
  | "swipe-ad"
  | "swipe-bundle"
  | "organic-url"
  | "ad-url";

/** Mirror of convex graph.ts MEDIA_TYPES — an Asset Input node's file family. */
export type WorkflowMediaType = "image" | "video" | "audio" | "document";

/**
 * #1013: the widget/value shape a Brief declares — mirror of convex/lib/workflow/
 * graph.ts EntryFieldType. A literal union (not string) so the mutual-assignment
 * pin in __tests__/workflow.test.ts holds.
 */
export type WorkflowEntryFieldType =
  | "text"
  | "select"
  | "number"
  | "toggle"
  // #1150: a dropdown that takes SEVERAL answers. Its value is still ONE
  // string — the picks comma-joined — so `--input key=a,b` is the whole story
  // and nothing on the wire had to learn about lists.
  | "multi-select";

export interface WorkflowInputDescriptor {
  fieldName: string;
  nodeId: string;
  /**
   * #1072: the words a person reads beside the box, when the author wrote any.
   * The CLI stays KEY-addressed (`--input key=value`) — this only labels the
   * key when we print the field list. Omitted when unauthored, so a pre-#1072
   * describe payload renders exactly as before.
   */
  label?: string;
  /** "asset" = an uploaded file (an Asset Input node), not typed copy. */
  source: WorkflowBriefSource | "asset";
  required: boolean;
  description?: string;
  /**
   * #1013: the widget/value shape the launch doors enforce. Set only when it
   * isn't the plain "text" box, so a pre-#1013 describe payload is unchanged.
   */
  type?: WorkflowEntryFieldType;
  /** For type === "select"/"multi-select": the values the caller may pick. */
  options?: string[];
  /**
   * #1150: this dropdown's list is OPEN — an answer nobody listed is legal, so
   * `--input key=<anything non-blank>` passes the server's launch gate. Set
   * only when true; absent means a closed list.
   */
  allowOther?: boolean;
  /**
   * #1150: this dropdown's choices live in a workspace LIBRARY ("personas"
   * today), not in the graph. describe resolves the live rows into `options`
   * before it answers, so the printed choices are current names — this only
   * says where they came from, and that the server checks the answer against
   * the library at launch.
   */
  optionsSource?: string;
  bundleSize?: number;
  /** For source === "asset": which file family the upload must be. */
  assetType?: WorkflowMediaType;
}

export interface WorkflowPrerequisiteDescriptor {
  primerKind: WorkflowPrimerKind;
  nodeIds: string[];
}

export interface WorkflowOutputDescriptor {
  // #539: the Output collector accepts every deliverable type the pipeline can
  // produce (a `rig` output is plumbing and never collected). Mirror of
  // convex/lib/workflow/describe.ts WorkflowOutputDescriptor (pinned by
  // exodus/commands/__tests__/workflow.test.ts).
  type: "text" | "image" | "video" | "audio" | "document" | "frames" | "storyboard";
  label: string;
  nodeId: string;
  botSlug?: string;
  /** #855: the producing output port (e.g. "loop" on a Bot running Loops) — lets a
   *  consumer keep a multi-port node's deliverables apart. */
  port?: string;
}

/**
 * #1082 (Exit Contract in describe): ONE named delivery slot the workflow
 * PROMISES — the static counterpart to a run's WorkflowRunDelivery (which adds
 * whether the slot actually arrived). Mirror of the describe route's
 * `deliveries` entry.
 *
 * `type` reuses WorkflowOutputSlotType (declared with the run-side delivery
 * below) so the two stay one vocabulary.
 */
export interface WorkflowDeliveryDescriptor {
  /** Stable kebab slug — the name `--out` files and the webhook key off. */
  key: string;
  label: string;
  type: WorkflowOutputSlotType;
  /** The author's one-line note about what lands in this slot. */
  description?: string;
  /** 0-based presentation index. */
  order: number;
}

/** The describe HTTP response: the derived contract + this brand's stored flags. */
export interface WorkflowDescribeResponse {
  workflowId: string;
  name: string;
  description?: string;
  updatedAt: string;
  inputs: WorkflowInputDescriptor[];
  prerequisites: Array<WorkflowPrerequisiteDescriptor & { stored: boolean }>;
  outputs: WorkflowOutputDescriptor[];
  /**
   * #1082: the EXIT contract — the workflow's named delivery slots. OPTIONAL on
   * purpose: a published CLI binary talks to backends that predate the field, so
   * `undefined` means "this backend can't say" (render exactly as before) while
   * `[]` means "this workflow promises nothing" — two different facts that must
   * never collapse into one.
   */
  deliveries?: WorkflowDeliveryDescriptor[];
  /**
   * #518: plain-language sentences about the WORKFLOW ITSELF that a reader must
   * see before they read the contract below — today, exactly one: the graph
   * builds the brand primer out of competitor swipe material, which the run
   * doors refuse (#519).
   *
   * OPTIONAL for the same reason `deliveries` is: a published CLI binary talks
   * to backends that predate the field, so `undefined` means "this backend
   * can't say" (render exactly as before) while `[]` means "nothing to warn
   * about" — two different facts that must never collapse into one.
   */
  warnings?: string[];
}

// ── Template + schema on-ramp mirrors (#892) ──────────────────────────────

/**
 * One row of the templates list (GET /api/v2/workflows/templates). `module` is
 * present only on module-owned templates (e.g. "video"); the CLI badges those
 * and notes their runs start from the show surfaces. Contracts are omitted from
 * the list — fetch a single template's YAML/JSON with `?key=`.
 */
export interface WorkflowTemplateListItem {
  key: string;
  label: string;
  description: string;
  module?: string;
}

export interface WorkflowTemplatesResponse {
  templates: WorkflowTemplateListItem[];
}

export interface WorkflowListItem {
  _id: string;
  name: string;
  description?: string;
  nodeCount: number;
  edgeCount: number;
  createdAt: string;
  updatedAt: string;
  // Cross-brand share (#523): set on a workflow surfaced at a NON-home brand —
  // a live reference the owner enabled here from another brand. Older backends
  // omit these fields, so both stay optional.
  isCrossBrand?: boolean;
  homeBrandName?: string | null;
}

export interface WorkflowListResponse {
  workflows: WorkflowListItem[];
}

/**
 * #894: one row of a workflow's saved-version history. `version` is a REAL,
 * 1-based identifier the server assigns on each save — NOT a display index, so
 * it is shown and passed to `export --version` unchanged.
 */
export interface WorkflowVersion {
  version: number;
  name: string;
  savedAt: string;
  savedByName?: string;
}

/** The versions HTTP response. Some wrappers return a bare array; handle both. */
export interface WorkflowVersionsResponse {
  versions: WorkflowVersion[];
}
