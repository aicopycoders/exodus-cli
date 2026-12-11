/** Workflow CLI local asset validation and upload helpers. Moved from exodus/commands/workflow.ts. */
import path from "node:path";
import { formatApiError } from "../../lib/format.js";
import { missingRouteLine } from "../../lib/route-support.js";
import type { WorkflowMediaType } from "./catalogTypes.js";
import { type WorkflowRunDeps, ASSET_UPLOAD_URL_PATH, ASSETS_PATH } from "./deps.js";

// ── Asset Input file uploads (Stage 3B) ───────────────────────────────────

/** Bytes per megabyte, spelled out so the caps below read as MB. */
const MB = 1024 * 1024;

/**
 * Mirror of convex/lib/workflow/assetPolicy.ts ASSET_MEDIA_POLICY, plus the
 * extension→MIME map only the CLI needs: a browser file picker hands the server
 * a content type, but a shell path carries nothing but a suffix, so the CLI
 * derives the type from the extension and the server re-derives the truth from
 * the stored bytes. exodus builds standalone, so this is a copy — the lockstep
 * test in exodus/__tests__/workflow.test.ts pins every MIME + cap here to the
 * convex original so the two can never drift.
 */
export const ASSET_UPLOAD_POLICY: Record<
  WorkflowMediaType,
  { mimeByExtension: Record<string, string>; maxBytes: number; accepts: string }
> = {
  image: {
    mimeByExtension: {
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".webp": "image/webp",
      ".gif": "image/gif",
    },
    maxBytes: 15 * MB,
    accepts: "PNG, JPEG, WebP, GIF",
  },
  video: {
    mimeByExtension: {
      ".mp4": "video/mp4",
      ".m4v": "video/mp4",
      ".mov": "video/quicktime",
      ".webm": "video/webm",
    },
    maxBytes: 200 * MB,
    accepts: "MP4, MOV, WebM",
  },
  audio: {
    mimeByExtension: {
      ".mp3": "audio/mpeg",
      ".m4a": "audio/mp4",
      ".wav": "audio/wav",
      ".ogg": "audio/ogg",
    },
    maxBytes: 50 * MB,
    accepts: "MP3, M4A, WAV, OGG",
  },
  document: {
    mimeByExtension: {
      ".pdf": "application/pdf",
      ".txt": "text/plain",
      ".md": "text/markdown",
      ".doc": "application/msword",
      ".docx":
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    },
    maxBytes: 25 * MB,
    accepts: "PDF, TXT, Markdown, DOC, DOCX",
  },
};

/** Mirror of convex graph.ts MEDIA_TYPES, in the same order. */
const MEDIA_FAMILIES: WorkflowMediaType[] = ["image", "video", "audio", "document"];

/** Bytes rendered the way a person reads them ("1.4MB"). */
export function sizeLabel(bytes: number): string {
  return `${(bytes / MB).toFixed(1)}MB`;
}

/** A family's cap as human copy ("15MB"). */
function capLabel(bytes: number): string {
  return `${Math.round(bytes / MB)}MB`;
}

/**
 * The content type to declare for a local file, honoring the field's declared
 * family when it has one (so a .mp4 handed to an audio port is caught here, not
 * three minutes into an upload). Null = an extension we don't accept.
 */
function assetMimeFor(
  filePath: string,
  assetType: WorkflowMediaType | undefined,
): { mime: string; family: WorkflowMediaType } | null {
  const ext = path.extname(filePath).toLowerCase();
  if (!ext) return null;
  for (const family of assetType ? [assetType] : MEDIA_FAMILIES) {
    const mime = ASSET_UPLOAD_POLICY[family].mimeByExtension[ext];
    if (mime) return { mime, family };
  }
  return null;
}

/** "image files (PNG, JPEG, WebP, GIF)" — what this field will actually take. */
export function acceptedLabel(assetType: WorkflowMediaType | undefined): string {
  if (assetType) {
    const policy = ASSET_UPLOAD_POLICY[assetType];
    return `${assetType} files (${policy.accepts}, up to ${capLabel(policy.maxBytes)})`;
  }
  return MEDIA_FAMILIES.map(
    (family) => `${family} (${ASSET_UPLOAD_POLICY[family].accepts})`,
  ).join(", ");
}

/**
 * True when a value READS like a filesystem path — it has a directory
 * separator, a leading "~", or a short extension-like suffix. A stored asset id
 * has none of those, so a path-shaped value that isn't on disk is a typo worth
 * failing on rather than an opaque id worth relaying to the server.
 */
export function looksLikePath(value: string): boolean {
  if (value.includes("/") || value.includes("\\")) return true;
  if (value.startsWith("~")) return true;
  return /\.[A-Za-z0-9]{1,8}$/.test(value);
}

/** One local file that PASSED every client-side check and is cleared to upload. */
export interface PlannedAssetUpload {
  field: string;
  filePath: string;
  /** The basename, i.e. what the member sees quoted in messages. */
  name: string;
  size: number;
  mime: string;
  family: WorkflowMediaType;
}

/**
 * Every client-side check for ONE local file, with no network in it.
 *
 * Split out from the upload itself so the run flow can check EVERY file before
 * the first byte moves: a bad third file used to strand two already-registered
 * assets (orphan rows the member had no way to reuse). Throws a line written
 * for the person who picked the file.
 */
export function planAssetUpload(
  field: string,
  filePath: string,
  size: number,
  assetType: WorkflowMediaType | undefined,
  deps: WorkflowRunDeps,
): PlannedAssetUpload {
  const name = path.basename(filePath);
  const picked = assetMimeFor(filePath, assetType);
  if (!picked) {
    throw new Error(
      `--input ${field}: can't tell what kind of file "${name}" is — ${field} takes ${acceptedLabel(assetType)}`,
    );
  }
  const { maxBytes } = ASSET_UPLOAD_POLICY[picked.family];
  if (size > maxBytes) {
    throw new Error(
      `--input ${field}: "${name}" is ${sizeLabel(size)} — over the ${capLabel(maxBytes)} limit for ${picked.family} uploads`,
    );
  }
  if (!deps.readFileBytes || !deps.uploadBytes) {
    throw new Error(`--input ${field}: cannot upload files here (no file access)`);
  }
  return { field, filePath, name, size, mime: picked.mime, family: picked.family };
}

/**
 * Push ONE already-checked file up as a workflow asset: mint an upload URL →
 * POST the bytes → register the stored blob. Returns the assetId the run body
 * carries.
 *
 * The mint hands back a `receiptId` alongside the URL and the register call
 * MUST echo it — that's how the server binds the blob it stored to the mint it
 * issued, so a stray storage id can't be claimed by someone else's register.
 */
export async function pushAssetFile(
  plan: PlannedAssetUpload,
  deps: WorkflowRunDeps,
): Promise<{ assetId: string; mediaType: WorkflowMediaType }> {
  const { field, name } = plan;
  const mint = await deps.post(ASSET_UPLOAD_URL_PATH, {});
  if (!mint.ok) {
    throw new Error(missingRouteLine(mint, "workflow file inputs") ?? formatApiError(mint));
  }
  const minted = mint.data as { uploadUrl?: string; receiptId?: string };
  if (!minted.uploadUrl) {
    throw new Error(`--input ${field}: the server did not return an upload URL for "${name}"`);
  }
  if (!minted.receiptId) {
    throw new Error(`--input ${field}: the server did not return an upload receipt for "${name}"`);
  }

  let bytes: Uint8Array;
  try {
    bytes = deps.readFileBytes!(plan.filePath);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(`--input ${field}: could not read file "${plan.filePath}": ${msg}`);
  }
  const put = await deps.uploadBytes!(minted.uploadUrl, plan.mime, bytes);
  if (!put.ok || !put.storageId) {
    const detail = put.body ? `: ${put.body.slice(0, 200)}` : "";
    throw new Error(`--input ${field}: upload of "${name}" failed (HTTP ${put.status})${detail}`);
  }

  const registered = await deps.post(ASSETS_PATH, {
    storageId: put.storageId,
    receiptId: minted.receiptId,
    filename: name,
  });
  if (!registered.ok) {
    throw new Error(
      missingRouteLine(registered, "workflow file inputs") ?? formatApiError(registered),
    );
  }
  const data = registered.data as { assetId?: string; mediaType?: WorkflowMediaType };
  if (!data.assetId) {
    throw new Error(`--input ${field}: the server did not return an asset id for "${name}"`);
  }
  return { assetId: data.assetId, mediaType: data.mediaType ?? plan.family };
}

/**
 * True when an `--input` value reads like it points at a LOCAL FILE rather than
 * being the value itself. Used only on the describe-failed path, where nothing
 * tells us which fields are Asset Inputs, so it has to be conservative in both
 * directions:
 *   - `@@literal` is the documented "keep the @" escape — never a path.
 *   - a leading `@`, or a file that actually exists on disk, is decisive.
 *   - a URL is never a local path, and neither is anything with whitespace in
 *     it (that's prose — a brief, not a filename). #1095 makes that exclusion
 *     load-bearing: a URL is a legitimate asset value the server fetches at
 *     intake, so a describe outage must not block it.
 */
export function looksLikeFileArgument(value: string, deps: WorkflowRunDeps): boolean {
  if (value.startsWith("@@")) return false;
  if (value.startsWith("@")) return true;
  if ((deps.statFile?.(value) ?? null) !== null) return true;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) return false;
  if (/\s/.test(value)) return false;
  return looksLikePath(value);
}
