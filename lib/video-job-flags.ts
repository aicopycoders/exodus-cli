/**
 * Flag allowlist and client-side input validators for `exodus video job` (COP-894).
 */
export const VIDEO_JOB_VALUE_FLAGS = new Set([
  "name",
  "product",
  "format",
  "choices-file",
  "lines-file",
  "ad-link",
  "ad-library",
  "upload",
  "video-file",
  "competitor-ad",
  "top-ad",
  "audience",
  "mechanism",
  "closeness",
  "actor",
  "actor-type",
  "actor-look",
  "style",
  "authority",
  "authority-preset",
  "authority-level",
  "swipe-file",
  "quality",
  "video-model",
  "tier",
  "notes",
  "quote",
  "request",
  "timeout",
  "version",
  "captions",
  "caption-look",
  "caption-words",
  "music",
  "speed",
  "pauses",
  "ending",
  "face",
  "voice",
  "script-file",
  "cut",
  "safe-cut",
  "confirm",
  "shots",
  "step",
]);

export const MAX_JOB_NAME_CHARS = 120;
export const MAX_JOB_NOTES_CHARS = 2000;
const QUOTE_ID_RE = /^[0-9a-f]{64}$/;
const BREAKDOWN_ID_RE = /^[a-z0-9]{16,64}$/i;

export const INVALID_QUOTE_MESSAGE =
  "That quote id is not valid. Run the command without --quote to get a fresh quote.";

export const UPLOAD_REF_HELP_MESSAGE =
  "--upload takes the id of an uploaded video's ad read, not a file path or URL. Upload the video in the dashboard at Video → Ad breakdowns → New breakdown (/video/breakdowns/new), wait until it is read, then pass the id at the end of its page link to --upload.";

export function nameFault(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > MAX_JOB_NAME_CHARS) {
    return `--name is 1 to ${MAX_JOB_NAME_CHARS} characters.`;
  }
  return null;
}

export function notesFault(notes: string | undefined): string | null {
  // Trimmed first, as the server reads it (briefCards `words`): spaces around a 2,000-character note are not refused.
  if (notes !== undefined && notes.trim().length > MAX_JOB_NOTES_CHARS) {
    return "--notes is at most 2,000 characters.";
  }
  return null;
}

export function quoteFlagFault(raw: string | undefined): string | null {
  if (raw === undefined || raw.trim() === "") {
    return "--quote needs a quote id.";
  }
  if (!QUOTE_ID_RE.test(raw)) {
    return INVALID_QUOTE_MESSAGE;
  }
  return null;
}

export function uploadRefFault(ref: string | undefined): string | null {
  if (!ref || !BREAKDOWN_ID_RE.test(ref)) {
    return UPLOAD_REF_HELP_MESSAGE;
  }
  return null;
}

/** The member's video model by name (the server's `videoTier.ts`, copied: the CLI ships on its own). */
export const VIDEO_TIER_CLI = ["light", "ultra"] as const;

/** A usage line for a bad `--video-model` or `--tier`, or both at once; null when they read. */
export function videoModelFlagFault(videoModel: string | undefined, tier: string | undefined, modelIds: readonly string[]): string | null {
  if (videoModel !== undefined && !modelIds.includes(videoModel)) return `--video-model is one of ${modelIds.join(", ")}.`;
  if (tier !== undefined && !(VIDEO_TIER_CLI as readonly string[]).includes(tier)) return `--tier is one of ${VIDEO_TIER_CLI.join(", ")}.`;
  if (videoModel !== undefined && tier !== undefined) return "Use --video-model or --tier, not both.";
  return null;
}

/** The prep body's model part: `videoModel` (admins) or `videoTier` (light or ultra), or nothing. */
export function videoModelBody(videoModel: string | undefined, tier: string | undefined): { videoModel?: string; videoTier?: string } {
  return { ...(videoModel !== undefined ? { videoModel } : {}), ...(tier !== undefined ? { videoTier: tier } : {}) };
}
