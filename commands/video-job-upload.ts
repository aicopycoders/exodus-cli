/**
 * Video upload, download, and breakdown-wait helpers for `exodus video job prep` (`video-job-source.ts`).
 * Keeps each file under the 400-line ceiling while reusing exported helpers from `video-job-ad.ts`.
 */
import path from "node:path";
import type { ApiResponse } from "../lib/client.js";
import { runInCliPollScope } from "../lib/telemetry.js";
import {
  BREAKDOWNS_PATH,
  BREAKDOWN_POLL_MS,
  BREAKDOWN_WAIT_MS,
  breakdownPriceLine,
  failedBreakdownSpentLine,
  type AdLinkDeps,
  type AdRef,
} from "./video-job-ad.js";
import { checkDownloadSize, type VideoDeps } from "./video-job-deps.js";

export const MAX_VIDEO_FILE_BYTES = 300 * 1024 * 1024;
const UPLOAD_URL_PATH = `${BREAKDOWNS_PATH}/upload-url`;
const DOWNLOAD_TIMEOUT_MS = 120_000;
const MAX_REDIRECTS = 5;

export const VIDEO_MIME_BY_EXT: Readonly<Record<string, string>> = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mkv": "video/x-matroska",
};

const EXT_BY_MIME: Readonly<Record<string, string>> = {
  "video/mp4": ".mp4",
  "video/quicktime": ".mov",
  "video/webm": ".webm",
  "video/x-matroska": ".mkv",
};

const ISO_MEDIA_BOXES = new Set(["ftyp", "moov", "mdat", "free", "skip", "wide", "pnot"]);
const EBML_MAGIC = [0x1a, 0x45, 0xdf, 0xa3];

/** True when the bytes open like an MP4/MOV (an ISO media box) or a WebM/MKV (EBML) file, whatever the file is named. */
export function looksLikeVideoFile(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  if (EBML_MAGIC.every((byte, i) => bytes[i] === byte)) return true;
  return ISO_MEDIA_BOXES.has(String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]));
}

export interface DownloadedVideo {
  bytes: Uint8Array;
  contentType: string;
  fileName: string;
}

export interface SourceDeps extends AdLinkDeps {
  statFile: VideoDeps["statFile"];
  readFileBytes: VideoDeps["readFileBytes"];
  uploadBytes: VideoDeps["uploadBytes"];
  downloadVideo: (url: string, fallbackStem: string) => Promise<DownloadedVideo>;
}

export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

export function safeNonEmpty(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isDisallowedHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, "").replace(/\.+$/, "").toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost") || host === "::1" || host === "::" || host.endsWith(".local")) return true;
  if (/^127\.|^10\.|^169\.254\.|^192\.168\.|^0\./.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(host)) return true;
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host)) return true;
  if (/^(?:fe[89ab][0-9a-f]|fc[0-9a-f]{2}|fd[0-9a-f]{2}):/i.test(host)) return true;
  if (/^::ffff:/i.test(host)) return true;
  return false;
}

function assertSafeHttpsUrl(raw: string, base?: URL): URL {
  let parsed: URL;
  try {
    parsed = base ? new URL(raw, base) : new URL(raw);
  } catch {
    throw new Error("The saved Top Ads video link is not a valid URL.");
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || isDisallowedHost(parsed.hostname)) {
    throw new Error("Refused to download a non-HTTPS or local video link.");
  }
  return parsed;
}

async function readBoundedBytes(res: Response, maxBytes: number): Promise<Uint8Array> {
  if (!res.body) {
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > maxBytes) throw new Error("The saved Top Ads video is larger than 300 MB.");
    return bytes;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error("The saved Top Ads video is larger than 300 MB.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/** Downloads an authenticated Top Ads video URL with per-hop HTTPS/host validation, streaming size cap, and MIME checks. */
export async function defaultDownloadVideo(url: string, fallbackStem: string): Promise<DownloadedVideo> {
  let current = assertSafeHttpsUrl(url);
  let res: Response | null = null;
  const deadline = AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    res = await fetch(current.toString(), { signal: deadline, redirect: "manual" });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      await res.body?.cancel().catch(() => {});
      if (!location) throw new Error(`The saved Top Ads video returned HTTP ${res.status}.`);
      if (hop === MAX_REDIRECTS) throw new Error("The saved Top Ads video redirected too many times.");
      current = assertSafeHttpsUrl(location, current);
      continue;
    }
    break;
  }
  if (!res || !res.ok) {
    await res?.body?.cancel().catch(() => {});
    throw new Error(`The saved Top Ads video returned HTTP ${res?.status ?? 0}.`);
  }

  const statedLength = Number(res.headers.get("content-length") ?? "");
  if (Number.isFinite(statedLength) && statedLength > MAX_VIDEO_FILE_BYTES) {
    await res.body?.cancel().catch(() => {});
    throw new Error("The saved Top Ads video is larger than 300 MB.");
  }
  const rawType = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const urlExt = path.extname(current.pathname).toLowerCase();
  let contentType: string | undefined;
  if (rawType.startsWith("video/")) {
    contentType = rawType;
  } else if ((!rawType || rawType === "application/octet-stream" || rawType === "binary/octet-stream") && VIDEO_MIME_BY_EXT[urlExt]) {
    contentType = VIDEO_MIME_BY_EXT[urlExt];
  }
  if (!contentType) {
    await res.body?.cancel().catch(() => {});
    throw new Error("The saved Top Ads video link did not return a video file.");
  }

  const bytes = await readBoundedBytes(res, MAX_VIDEO_FILE_BYTES);
  checkDownloadSize(bytes.length, res.headers);
  const ext = EXT_BY_MIME[contentType] ?? (VIDEO_MIME_BY_EXT[urlExt] ? urlExt : ".mp4");
  const safeStem = fallbackStem.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "top-ad";
  return { bytes, contentType, fileName: `${safeStem}${ext}` };
}

type BreakdownRow = {
  status: string;
  error: string | null;
  steps: Array<{ id: string; label: string; status: string }>;
  spentUsd: number | null;
  reused: boolean;
  costIsEstimate: boolean;
};

function breakdownRowOf(data: unknown): BreakdownRow | null {
  const row = isRecord(data) && isRecord(data.breakdown) ? data.breakdown : null;
  if (!row || typeof row.status !== "string") return null;
  const steps = Array.isArray(row.steps)
    ? row.steps.flatMap((step) =>
        isRecord(step) && typeof step.id === "string"
          ? [{ id: step.id, label: typeof step.label === "string" && step.label.trim() ? step.label : step.id, status: String(step.status) }]
          : [],
      )
    : [];
  const spentUsd = typeof row.spentUsd === "number" && Number.isFinite(row.spentUsd) && row.spentUsd >= 0 ? row.spentUsd : null;
  return { status: row.status, error: typeof row.error === "string" ? row.error : null, steps, spentUsd, reused: row.reused === true, costIsEstimate: row.costIsEstimate === true };
}

export async function waitForBreakdown(
  id: string,
  deps: AdLinkDeps,
  errorLine: (res: ApiResponse<unknown>) => string,
  made: boolean,
  resumeText: (id: string) => string,
): Promise<AdRef> {
  const said = new Set<string>();
  const until = deps.now() + BREAKDOWN_WAIT_MS;
  let told = false;
  try {
    for (;;) {
      const res = await runInCliPollScope(() => deps.get(`${BREAKDOWNS_PATH}?id=${encodeURIComponent(id)}`));
      if (!res.ok) return { kind: "stop", lines: [errorLine(res), resumeText(id)] };
      const row = breakdownRowOf(res.data);
      if (!row) return { kind: "stop", lines: ["The server's answer about reading their ad could not be read.", resumeText(id)] };
      if (!told && row.status !== "done") {
        told = true;
        deps.say(`Reading their ad, shot by shot (ad read ${id}). Stopping here (Ctrl-C) is safe: it keeps running on Exodus.`);
        deps.onStop(resumeText(id));
      }
      for (const step of told ? row.steps : []) {
        if (step.status === "waiting" || said.has(step.id)) continue;
        said.add(step.id);
        deps.say(`  ${step.label}`);
      }
      if (row.status === "done") {
        if (told || made) deps.say(breakdownPriceLine(row, made));
        return { kind: "ref", ref: id };
      }
      if (row.status === "failed") {
        return {
          kind: "stop",
          lines: [
            `Reading their ad failed: ${row.error ?? "no reason was given."}`,
            failedBreakdownSpentLine(row, made),
            "Nothing was quoted. To read it again: the same command with --make-breakdown.",
          ],
        };
      }
      if (deps.now() >= until) return { kind: "stop", lines: [`Still reading after ${BREAKDOWN_WAIT_MS / 60_000} minutes.`, resumeText(id)] };
      await deps.sleep(BREAKDOWN_POLL_MS);
    }
  } finally {
    if (told) deps.onStop(null);
  }
}

export const uploadResumeText = (id: string) =>
  `Their ad is still being read (ad read ${id}). It goes on without you: once it finishes, run the command with --upload ${id} instead, at no new cost.`;

export const sameCommandResumeText = (id: string) =>
  `Their ad is still being read (ad read ${id}). It goes on without you: run the same command again to pick it up, at no new cost.`;

export async function uploadBytesAndRead(
  video: DownloadedVideo,
  deps: SourceDeps,
  errorLine: (res: ApiResponse<unknown>) => string,
): Promise<AdRef> {
  if (!looksLikeVideoFile(video.bytes)) {
    return { kind: "stop", lines: [`${video.fileName} is not a video inside, only by its name. Nothing was uploaded.`, "Spent: $0.00."] };
  }
  const mb = (video.bytes.length / (1024 * 1024)).toFixed(1);
  deps.say(`Uploading ${video.fileName} (${mb} MB) to Exodus...`);
  const mint = await deps.post(UPLOAD_URL_PATH, {});
  if (!mint.ok) return { kind: "stop", lines: [errorLine(mint), ...(mint.status >= 400 && mint.status < 500 ? ["Spent: $0.00."] : [])] };
  const uploadUrl = isRecord(mint.data) ? (safeNonEmpty(mint.data.url) ?? safeNonEmpty(mint.data.uploadUrl)) : null;
  const receiptId = isRecord(mint.data) ? safeNonEmpty(mint.data.receiptId) : null;
  if (!uploadUrl || !receiptId) {
    return { kind: "stop", lines: ["Exodus did not return an upload link. Try again in a minute.", "Spent: $0.00."] };
  }
  let uploaded: Awaited<ReturnType<SourceDeps["uploadBytes"]>>;
  try {
    uploaded = await deps.uploadBytes(uploadUrl, video.contentType, video.bytes);
  } catch (err) {
    return {
      kind: "stop",
      lines: [`Could not upload ${video.fileName}: ${err instanceof Error ? err.message : String(err)}`, "Spent: $0.00."],
    };
  }
  if (!uploaded.ok || !uploaded.storageId) {
    return { kind: "stop", lines: [`Could not upload ${video.fileName} (HTTP ${uploaded.status}).`, "Spent: $0.00."] };
  }
  const made = await deps.post(BREAKDOWNS_PATH, {
    storageId: uploaded.storageId,
    receiptId,
    fileName: video.fileName,
  });
  if (!made.ok) return { kind: "stop", lines: [errorLine(made), ...(made.status >= 400 && made.status < 500 ? ["Spent: $0.00."] : [])] };
  const id = isRecord(made.data) ? safeNonEmpty(made.data.breakdownId) : null;
  if (!id) {
    return { kind: "stop", lines: ["The server did not say which ad read it started. Check Video -> Ad breakdowns on the dashboard."] };
  }
  return waitForBreakdown(id, deps, errorLine, true, uploadResumeText);
}
