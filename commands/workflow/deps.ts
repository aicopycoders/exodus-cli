/** Workflow CLI endpoint paths, shared option types, and default dependencies. Moved from exodus/commands/workflow.ts. */
import fs from "node:fs";
import { apiGet, apiGetText, apiPost, apiPostDashboard, getDashboardUrl, type ApiResponse } from "../../lib/client.js";
import { MemberFileError, readMemberText } from "../../lib/member-file.js";
import { pollUntilDone, type PollOptions, type PollResult } from "../../lib/poll.js";
import type { VoiceMap } from "../workflow-video-read.js";

export interface WorkflowRunDeps {
  get: (path: string) => Promise<ApiResponse<unknown>>;
  // Raw-text GET (#892): preserves a non-JSON body byte-for-byte — the seam the
  // `templates export` verb uses so server-rendered YAML is written verbatim.
  getText: (path: string) => Promise<ApiResponse<string>>;
  post: (path: string, body: unknown) => Promise<ApiResponse<unknown>>;
  readFile: (path: string) => string;
  // The file `import` and `validate` read. Optional so existing test deps stay valid: they fall back to `readFile`.
  readWorkflowFile?: (path: string) => string;
  writeFile: (path: string, text: string) => void;
  poll: (opts: PollOptions) => Promise<PollResult>;
  // #1002 (`--out <dir>`): the two seams delivery-file saving needs beyond
  // writeFile — creating the target directory, and pulling an asset off its
  // storage URL onto disk. Optional so existing test deps stay valid; the real
  // fs/fetch implementations below are the fallback when a caller omits them.
  mkdirp?: (dir: string) => void;
  downloadToFile?: (url: string, path: string) => Promise<void>;
  // The Next.js dashboard chat route seam (like `session chat`). Optional, and
  // currently unused by the workflow verbs — its one consumer was the retired
  // Gate node's "push" step-1 (#1012). Kept so `session`-shaped deps stay
  // interchangeable and existing test deps stay valid.
  postDashboard?: (
    path: string,
    body: unknown,
    opts?: { timeoutMs?: number },
  ) => Promise<ApiResponse<unknown>>;
  // The dashboard base URL for the "resolve in the app" pause pointer + reject
  // fallbacks. Optional: waitForRun falls back to resolving it from the API URL.
  dashboardUrl?: string;
  // ── Asset Input file uploads (Stage 3B) ────────────────────────────────
  // Three optional seams so `--input hero=./photo.png` can push real bytes and
  // still be testable with plain fakes. Optional so existing deps stay valid;
  // when they're absent the CLI degrades to passing the value through (an
  // asset id) rather than pretending it uploaded something.
  /** Stat a local file. Returns null when there is no such FILE (dir included). */
  statFile?: (filePath: string) => { size: number } | null;
  /** Read a local file's RAW bytes — asset uploads are binary, never utf-8. */
  readFileBytes?: (filePath: string) => Uint8Array;
  /** POST raw bytes to a minted Convex upload URL; resolves the storage id. */
  uploadBytes?: (
    uploadUrl: string,
    contentType: string,
    bytes: Uint8Array,
  ) => Promise<{ ok: boolean; status: number; storageId?: string; body?: string }>;
}

export interface FlowResult {
  code: number;
  lines: string[];
}

export interface RunFlowOptions {
  inputs: Record<string, string>;
  // #1259: no scoping option lives here any more. #860's `terminalNodeIds`
  // (run only the upstream closure of some end nodes) was repealed by #1222 —
  // a run now executes the whole workflow or it doesn't start — so the CLI no
  // longer has a partial-run payload to send. `--terminal` is refused before
  // any request is made (rejectTerminalFlag).
  /**
   * #1013: the NAME of a saved fill on this brand's copy of the workflow. The
   * server loads its stored values as the launch payload; anything in `inputs`
   * still wins key-by-key. Blank/undefined sends no fill (unchanged behavior).
   */
  fill?: string;
  /**
   * #1079: launch this ONE run unattended — the server auto-approves every
   * Checkpoint the run reaches, artifact unchanged, instead of parking for a
   * human. Per-launch only: it is never stored on the workflow, so undefined /
   * false is the ordinary park-and-wait run and sends nothing at all.
   */
  autoApprove?: boolean;
  /**
   * #1084 (F2): re-aim this ONE run's Image Rig boxes — more images, a different
   * meme format, a different model — without editing the saved workflow. Already
   * parsed from `--rig-overrides` (JSON or @file) by the time it lands here;
   * undefined sends nothing at all, so an ordinary run's body is unchanged.
   */
  imageRigOverrides?: Record<string, unknown>;
  /**
   * #1846: the voices this run starts with, keyed by the script's speaker names
   * (the planner's C1/C2 ids don't exist yet at launch). Already parsed from
   * `--voices` (JSON or @file) by the time it lands here; undefined sends
   * nothing at all, so an ordinary run's body is unchanged.
   */
  voices?: VoiceMap;
  /**
   * #1869: HOW this run makes its voices, and on the describing paths what each
   * speaker should sound like. Already parsed from `--voice-treatment` (a bare
   * path name, JSON, or @file) by the time it lands here; undefined sends
   * nothing at all, so an ordinary run's body is unchanged.
   */
  voiceTreatment?: VoiceTreatmentBody;
  wait: boolean;
  json: boolean;
  // #1002: with --wait, save the terminal run's delivered outputs into this dir.
  out?: string;
  onProgressLine?: (line: string) => void;
  /**
   * #1082: where pre-launch heads-ups go. STDERR in the real CLI, so they show
   * up in --json mode too without ever landing inside the JSON on stdout. Never
   * blocking — a warning is said and the run launches anyway.
   */
  onWarningLine?: (line: string) => void;
}

export const LIST_PATH = "/api/v2/workflows";

export const RUN_PATH = "/api/v2/workflows/run";

export const STATUS_PATH = "/api/v2/workflow";

export const EXPORT_PATH = "/api/v2/workflows/export";

export const IMPORT_PATH = "/api/v2/workflows/import";

export const DESCRIBE_PATH = "/api/v2/workflows/describe";

// Asset Input uploads (Stage 3B): mint an upload URL, then register the stored
// blob. The register call answers with the assetId a run's `inputs` carries for
// that field — the CLI never sends a raw storage id to the run route.
export const ASSET_UPLOAD_URL_PATH = "/api/v2/workflows/asset-upload-url";

export const ASSETS_PATH = "/api/v2/workflows/assets";

export const CATALOG_PATH = "/api/v2/workflows/catalog";

// #893 (MS-8 triggers): set-enabled + fire. LIST reads the export contract's
// `.triggers` (describe doesn't carry them) — so no separate list path here.
export const TRIGGERS_SET_ENABLED_PATH = "/api/v2/workflows/triggers/set-enabled";

export const TRIGGERS_FIRE_PATH = "/api/v2/workflows/triggers/fire";

// #892 authoring on-ramps: two new pure-read routes.
export const TEMPLATES_PATH = "/api/v2/workflows/templates";

export const SCHEMA_PATH = "/api/v2/workflows/schema";

// #894: version history (up to 50, newest-first) + versioned export.
export const VERSIONS_PATH = "/api/v2/workflows/versions";

export const VERSIONS_CAP = 50;

// #891: the review inbox + approve/repair/answer action routes. (#1012: the
// three /workflow/gate/* routes retired with the Gate node — the server answers
// them 410 with a pointer at the checkpoint verbs.)
export const INBOX_PATH = "/api/v2/workflow/inbox";

export const APPROVE_PATH = "/api/v2/workflow/approve";

export const CANCEL_PATH = "/api/v2/workflow/cancel";

export const ANSWER_PATH = "/api/v2/workflow/answer";

export const REPAIR_RETRY_PATH = "/api/v2/workflow/repair/retry";

export const REPAIR_SKIP_PATH = "/api/v2/workflow/repair/skip";

// #998 (checkpoint cluster): the two NEW routes. Approve and cancel reuse
// APPROVE_PATH / CANCEL_PATH unchanged — a checkpoint park resolves through the
// same doors every other park does.
export const CHECKPOINT_RETRY_PATH = "/api/v2/workflow/checkpoint/retry";

export const CHECKPOINT_EDIT_PATH = "/api/v2/workflow/checkpoint/edit";

// #1014: per-item resolution of a checkpoint that is reviewing a Splitter
// fan-out. Only `approve --reject` uses it; a plain approve still goes through
// APPROVE_PATH, so nothing changes for a checkpoint with no items.
export const CHECKPOINT_RESOLVE_ITEMS_PATH = "/api/v2/workflow/checkpoint/resolve-items";

// The run page in the web app — the "resolve in the app" pointer target.
export const RUN_PAGE_PREFIX = "/runs/";

/** #1002: `mkdir -p` for the `--out <dir>` target. */
export function defaultMkdirp(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

/**
 * #1002: pull one asset (image/video/audio) off its resolved storage URL onto
 * disk. Buffered rather than streamed — deliverables are ad-sized, and a whole
 * buffer keeps a failed fetch from leaving a half-written file behind.
 */
export async function defaultDownloadToFile(url: string, path: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download failed with HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(path, buf);
}

/**
 * The text of a file a flag names (`--input key=@path`, the JSON `@file` flags, `checkpoint edit --file`): an ordinary
 * file in the member's Exodus folder or the system temp folder. A missing file keeps the reply it always had.
 */
export function readInputFile(file: string): string {
  try {
    return readMemberText(file);
  } catch (error) {
    if (error instanceof MemberFileError && error.reason === "missing") {
      throw new Error(`ENOENT: no such file or directory, open '${file}'`);
    }
    throw error;
  }
}

export const defaultDeps: WorkflowRunDeps = {
  get: (path) => apiGet<unknown>(path),
  getText: (path) => apiGetText(path),
  post: (path, body) => apiPost<unknown>(path, body),
  readFile: readInputFile,
  readWorkflowFile: (path) => fs.readFileSync(path, "utf-8"),
  writeFile: (path, text) => fs.writeFileSync(path, text, "utf-8"),
  poll: (opts) => pollUntilDone(opts),
  mkdirp: defaultMkdirp,
  downloadToFile: defaultDownloadToFile,
  postDashboard: (path, body, opts) => apiPostDashboard<unknown>(path, body, opts),
  // getDashboardUrl honors an explicit EXODUS_DASHBOARD_URL override before the
  // API-URL auto-derive — the same target apiPostDashboard actually hits.
  dashboardUrl: getDashboardUrl(),
  statFile: (filePath) => {
    try {
      const stat = fs.statSync(filePath);
      return stat.isFile() ? { size: stat.size } : null;
    } catch {
      return null;
    }
  },
  readFileBytes: (filePath) => fs.readFileSync(filePath),
  // Same shape as the winners import upload (commands/winners.ts): a plain POST
  // of the bytes to the minted URL, which answers `{ storageId }`.
  uploadBytes: async (uploadUrl, contentType, bytes) => {
    const res = await fetch(uploadUrl, {
      method: "POST",
      headers: { "Content-Type": contentType },
      body: new Blob([bytes as BlobPart]),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return { ok: false, status: res.status, body };
    }
    const parsed = (await res.json().catch(() => ({}))) as { storageId?: string };
    return { ok: true, status: res.status, storageId: parsed.storageId };
  },
};

/**
 * The `--voice-treatment` wire body (#1869) — a sibling of `voices`, never a
 * member of it. `describe` is a map keyed by the script's speaker names, so a
 * brand's voice-treatment.json IS this object.
 */
export interface VoiceTreatmentBody {
  path: string;
  describe?: Record<string, string>;
}
