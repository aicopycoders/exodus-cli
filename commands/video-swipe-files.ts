/** Video Swipe media. Upload receipts and storage IDs travel only between the CLI and Exodus. */
import { createHash } from "node:crypto";
import fs from "node:fs";
import { fetchForCommand as fetch } from "../lib/telemetry.js";
import path from "node:path";
import { apiRequestProblem, getApiKey, getApiUrl, type ApiResponse } from "../lib/client.js";
import { workflowFileMatches } from "../lib/file-sniff.js";
import { BRAND_IMAGE_MAX_BYTES } from "../lib/image-sniff.js";
import { FILM_HEAD_BYTES, FILM_TOO_LARGE, filmFacts, MOST_FILM_BYTES } from "../lib/mp4-facts.js";
import { readMemberBytes, readMemberText } from "../lib/member-file.js";
import { checkFolders, requireLocalPath } from "../lib/read-bytes.js";
import { hasPrivateText, memberText } from "../lib/redact-links.js";
import type { VideoDeps } from "./video-job-deps.js";
import { isRecord, VIDEO_MIME_BY_EXT } from "./video-job-upload.js";

export const SWIPE_PATH = "/api/v2/video/swipe";

const idPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
export function identifier(value: string, label: string) {
  if (!idPattern.test(value) || hasPrivateText(value)) throw new SwipeError(`Use a short name or ID for ${label}.`);
  return value;
}

type Options = {
  has(key: string): boolean;
  required(key: string): string;
  id(key: string): string;
  integer(key: string, min: number, max: number): number;
};

export function guideFields(p: Options) {
  const version = (p.has("guide-version") || p.has("guide-run")) && p.required("guide-version");
  if (version && !/^[\w.-]{1,80}$/.test(version)) throw new SwipeError("Check --guide-version.");
  return version ? { guide: { version, run: p.id("guide-run") } } : {};
}

export function feedbackInput(p: Options) {
  const time = p.has("time") && p.required("time");
  if (time && (!/^\d+(\.\d+)?$/.test(time) || !Number.isFinite(Number(time))))
    throw new SwipeError("Give --time in seconds from the start of the film.");
  return {
    ...(p.has("target") && { target: p.id("target") }),
    ...(p.has("score") && { score: p.integer("score", 1, 10) }),
    ...(time && { time: Number(time) }),
  };
}

type Approval = { id: string; version: number };
export type ReviewFields = {
  ideas?: (Approval & { kind: "idea"; name: string; text: string; refs: string[]; url?: never })[];
  ideaApproved?: Approval;
  filmApproved?: Approval;
};
export function reviewFields({ ideas, ideaApproved, filmApproved }: ReviewFields) {
  const clean = (s: string) => identifier(s, "the swipe");
  const approved = (a: Approval) => ({ id: clean(a.id), version: a.version });
  return {
    ...(ideas && { ideas: ideas.map(a => ({ ...approved(a), kind: "idea" as const, name: clean(a.name), text: memberText(a.text, true), refs: a.refs.map(clean) })) }),
    ...(ideaApproved && { ideaApproved: approved(ideaApproved) }),
    ...(filmApproved && { filmApproved: approved(filmApproved) }),
  };
}

export type DirectedFields = {
  plannedCents?: number | null;
  brief?: string;
  limits?: { min: number; max: number; voices: number };
  feedback?: { at: number; requestId: string; target?: string; text: string; score?: number; time?: number; filmVersion?: number }[];
};
export function feedbackLabel(n: NonNullable<DirectedFields["feedback"]>[number]) {
  const label = ["Feedback at revision " + n.at];
  if (n.filmVersion) label.push("film v" + n.filmVersion);
  if (n.score !== undefined) label.push(n.score + "/10");
  if (n.time !== undefined) label.push(n.time + "s");
  return label.join(" · ");
}
export function directedFields({ brief, limits, feedback, plannedCents }: DirectedFields) {
  return {
    ...(plannedCents === null || Number.isSafeInteger(plannedCents) ? { plannedCents } : {}),
    ...(brief && { brief: memberText(brief, true) }),
    ...(limits && [limits.min, limits.max, limits.voices].every(Number.isSafeInteger) &&
      { limits: { min: limits.min, max: limits.max, voices: limits.voices } }),
    ...(feedback && { feedback: feedback.filter(n => Number.isSafeInteger(n.at)).map(n => ({
      at: n.at, requestId: memberText(n.requestId), text: memberText(n.text, true), ...(n.target && { target: memberText(n.target) }),
      ...(Number.isInteger(n.score) && { score: n.score }),
      ...(Number.isFinite(n.time) && { time: n.time }),
      ...(Number.isSafeInteger(n.filmVersion) && { filmVersion: n.filmVersion }),
    })) }),
  };
}
export type SwipeDeps = Pick<VideoDeps, "post" | "statFile" | "readFileBytes" | "uploadBytes"> & {
  dashboardUrl?: string;
  readGuide?(dir: ".claude" | ".agents"): string;
  readText(file: string): string;
  pull(route: string, out: string): Promise<void>;
};

/** Only deliberate errors are safe to display. IO exceptions can include a private path or a signed URL. */
export class SwipeError extends Error {
  constructor(message: string, readonly code?: "NO_VIDEO" | "SOURCE_PENDING" | "SCRIPT_REQUIRED") { super(message); }
}

export function checked(res: ApiResponse<unknown>) {
  if (res.ok) return res.data;
  const error = isRecord(res.data) ? res.data.error : null;
  const message = isRecord(error) ? error.message : error;
  if (res.status === 404 && isRecord(error) && error.code === "NOT_FOUND" && message === "Not found")
    throw new SwipeError("Check video access for this brand before trying again.");
  const code = isRecord(error) && (error.code === "NO_VIDEO" || error.code === "SOURCE_PENDING" || error.code === "SCRIPT_REQUIRED") ? error.code : undefined;
  throw new SwipeError(typeof message === "string" && message.trim()
    ? memberText(message)
    : "Exodus did not confirm the action. Read status before retrying with the same request ID.", code);
}

type UploadKind = "ad" | "film" | "clip" | "picture" | "voice" | "source" | "proxy";

function contentType(kind: UploadKind, ext: string) {
  if (kind === "picture") {
    if (ext === ".png") return "image/png";
    if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
    throw new SwipeError("Choose a PNG or JPEG picture.");
  }
  if (kind === "voice") {
    if (ext === ".mp3") return "audio/mpeg";
    throw new SwipeError("Choose an MP3 voice recording.");
  }
  if (kind === "ad") {
    if ([".mp4", ".m4v", ".mov"].includes(ext)) return VIDEO_MIME_BY_EXT[ext];
    throw new SwipeError("Choose an MP4, MOV or M4V ad.");
  }
  if (ext !== ".mp4") throw new SwipeError(`Choose an MP4 ${kind}.`);
  return "video/mp4";
}

export async function upload(file: string, kind: UploadKind, deps: SwipeDeps) {
  const ext = path.extname(requireLocalPath(file)).toLowerCase();
  const type = contentType(kind, ext);
  const size = deps.statFile(file)?.size;
  if (!size) throw new SwipeError("Choose a local media file with content.");
  if (kind === "proxy" && size >= 10_000_000) throw new SwipeError("Choose a review copy under 10 MB.");
  if (kind === "picture" && size > BRAND_IMAGE_MAX_BYTES) throw new SwipeError("Choose a picture up to 15 MiB.");
  if (size > MOST_FILM_BYTES) throw new SwipeError(kind === "film" ? FILM_TOO_LARGE : "Choose a file up to 100 MB.");
  const bytes = deps.readFileBytes(file);
  if (bytes.length !== size || !workflowFileMatches(bytes, type, true)) {
    throw new SwipeError("The file changed or its contents do not match its format. Nothing was sent.");
  }
  if (kind === "film") {
    const facts = filmFacts(bytes.subarray(0, FILM_HEAD_BYTES), size, "video-swipe");
    if ("fault" in facts) throw new SwipeError(facts.fault);
  }
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const ticket = checked(await deps.post(SWIPE_PATH + "/upload-url", {}));
  if (!isRecord(ticket) || typeof ticket.url !== "string" || !ticket.url ||
      typeof ticket.receiptId !== "string" || !ticket.receiptId) throw new SwipeError("No upload destination was returned.");
  const sent = await deps.uploadBytes(ticket.url, type, bytes).catch(() => null);
  if (!sent?.ok || !sent.storageId) throw new SwipeError("The upload failed. Check the file and try again.");
  return { storageId: sent.storageId, receiptId: ticket.receiptId, sha256 };
}

export const assetPath = (swipeId: string, id: string) =>
  SWIPE_PATH + "/asset?" + new URLSearchParams({ swipeId, id });

/** The path always comes from assetPath, never an address in a job or a file. */
async function pullAsset(route: string, out: string, brand: string) {
  const problem = apiRequestProblem();
  if (problem) throw new SwipeError(problem);
  out = path.resolve(out);
  checkFolders(path.dirname(out));
  if (fs.existsSync(out)) throw new SwipeError("Choose a new file for --out.");
  const res = await fetch(getApiUrl() + route, {
    redirect: "error",
    headers: { Authorization: `Bearer ${getApiKey()}`, ...(brand && { "X-Active-Brand": brand }) },
  });
  if (!res.ok) throw new SwipeError("Could not retrieve that asset. Check the swipe, brand and file ID.");
  const bytes = Buffer.from(await res.arrayBuffer());
  const expected = Number(res.headers.get("content-length"));
  if (!bytes.length || (!res.headers.get("content-encoding") && expected && bytes.length !== expected)) {
    throw new SwipeError("The download was incomplete. Try pulling that file again.");
  }
  checkFolders(path.dirname(out));
  const fd = fs.openSync(out, "wx", 0o600);
  try {
    fs.writeFileSync(fd, bytes);
  } catch (error) {
    fs.unlinkSync(out);
    throw error;
  } finally {
    fs.closeSync(fd);
  }
}

export function memberDeps(deps: VideoDeps, brand: string): SwipeDeps {
  return {
    dashboardUrl: deps.dashboardUrl,
    post: (path, body) => deps.post(path, body, { activeBrandOverride: brand }),
    statFile: deps.statFile,
    uploadBytes: deps.uploadBytes,
    readFileBytes: file => readMemberBytes(file, { limit: MOST_FILM_BYTES }),
    readText: file => readMemberText(file),
    pull: (path, out) => pullAsset(path, out, brand),
  };
}

export const modelNames = {
  happywan: "HappyWan", "seedance-2.5": "Seedance 2.5",
  "seedance-2.6": "Seedance 2.6 Standard", "muse-video": "Muse Video 2.0",
};
export const models = Object.keys(modelNames);
export const resolutions = ["480p", "720p", "1080p"] as const;

export function renderer(p: { has(key: string): boolean; required(key: string): string }) {
  const model = p.has("model") ? p.required("model") : "happywan";
  const resolution = p.has("resolution") ? p.required("resolution") : undefined;
  if (model !== "auto" && !models.includes(model)) throw new SwipeError(`Choose --model auto or one of ${models.join(", ")}.`);
  if (resolution && !resolutions.some(value => value === resolution)) {
    throw new SwipeError("Choose --resolution 480p, 720p or 1080p.");
  }
  checkResolution(model, resolution);
  return { model, resolution };
}

export function checkResolution(model: string, resolution = "720p") {
  if (model === "seedance-2.6" && resolution === "480p") throw new SwipeError("Seedance 2.6 Standard supports --resolution 720p or 1080p.");
  if (model === "muse-video" && resolution !== "720p") throw new SwipeError("Muse Video 2.0 supports --resolution 720p only.");
}

export const providerNotice = "OpenRouter runs Sonnet 5.6 for writing and image checks, and Gemini 4 Neon for video and audio checks. " +
  "Kie runs your video model, GPT Image 2.6 Sunburst for pictures, ElevenLabs for voices and Suno for songs. " +
  "Prompts and media may appear in either provider’s history. Do not sign in to a provider for this swipe.";
