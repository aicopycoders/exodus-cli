// The swipe's doors on the dashboard (/api/v2/swipe/*), as the CLI knocks on them: where they are, what a command needs
// to reach them, an ad made from a link or a paste, and what a run answers.
import { type ApiResponse } from "./client.js";
import { formatApiError } from "./format.js";
import { liveDeps } from "./image-order-live.js";
import type { Brand, ImageOrderDeps } from "./image-order-wait.js";
import { sniffImageType } from "./image-sniff.js";
import { MemberFileError, readMemberBytes } from "./member-file.js";
import { isRecord, postOnce } from "./post-and-wait.js";
import { requireLocalPath } from "./read-bytes.js";
import type { AdSource } from "./swipe-ask.js";
import { isError, whyNot } from "./text-flag.js";

export const TEXT_PATH = "/api/v2/swipe/text";
export const IMAGE_PATH = "/api/v2/swipe/image";
export const ADS_PATH = "/api/v2/swipe/ads";
export const UPLOAD_URL_PATH = "/api/v2/swipe/ads/upload-url";
export const RUNS_PATH = "/api/v2/swipe/runs";

/** What an image order needs, plus a member's own files. */
export interface SwipeAdDeps extends Omit<ImageOrderDeps, "post"> {
  post: (path: string, body: unknown, brand?: Brand) => Promise<ApiResponse<unknown>>;
  /** POST a file's bytes to a storage upload URL; answers the storage id. */
  upload: (url: string, bytes: Uint8Array, contentType: string) => Promise<string>;
  readBytes: (file: string) => Uint8Array;
}

export function defaultSwipeAdDeps(): SwipeAdDeps {
  const live = liveDeps();
  return {
    ...live,
    post: (p, body, brand) => live.post(p, body as object, brand),
    upload: async (url, bytes, contentType) => {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": contentType }, body: new Blob([bytes as BlobPart]) });
      const data = (await res.json().catch(() => ({}))) as { storageId?: string };
      if (!res.ok || !data.storageId) throw new Error(`the picture upload failed (${res.status})`);
      return data.storageId;
    },
    readBytes: (file) => new Uint8Array(readMemberBytes(file, { limit: 2 ** 31 - 1 })),
  };
}

export const NO_SWIPE = "This dashboard doesn't have the command-line swipe yet (it needs the COP-467 update). Swipe on the dashboard for now.";

/** A dashboard with no CLI swipe answers its own HTML 404 page, not our JSON. */
export function errorLine(res: ApiResponse<unknown>): string {
  if (res.status === 404 && isRecord(res.data) && typeof res.data.httpStatus === "number") return NO_SWIPE;
  if (res.status === 401) return "Your key wasn't accepted. Check it with: exodus doctor";
  return formatApiError(res);
}

/** The most a swipe takes (convex/cliSwipe.ts PICTURE_MAX_BYTES). */
const PICTURE_MAX_BYTES = 15 * 1024 * 1024;

/** The member's picture of the ad, or why it can't be sent. What it is shows in its first bytes, not in its name. */
export function readPicture(file: string, deps: Pick<SwipeAdDeps, "readBytes">): { bytes: Uint8Array; mime: string } | { error: string } {
  let bytes: Uint8Array;
  try {
    bytes = deps.readBytes(requireLocalPath(file));
  } catch (error) {
    const missing = error instanceof MemberFileError && error.reason === "missing";
    return { error: missing ? `There's no file ${file} here.` : `can't read ${file}${whyNot(error)}` };
  }
  const type = sniffImageType(bytes);
  if (!type) return { error: `${file} isn't a picture (.png, .jpg or .webp).` };
  if (bytes.byteLength > PICTURE_MAX_BYTES) {
    return { error: `${file} is ${(bytes.byteLength / 1024 / 1024).toFixed(1)} MB; the most a swipe takes is 15 MB.` };
  }
  return { bytes, mime: type.mime };
}

/** The ad as a swipe-library id: as given, or made from a Top ad or a paste (free). */
export async function resolveAd(source: AdSource, deps: SwipeAdDeps): Promise<{ swipeAdId: string; note?: string } | { error: string }> {
  if (source.kind === "id") return { swipeAdId: source.swipeAdId };
  let body: Record<string, unknown>;
  if (source.kind === "top") {
    body = { topAd: source.topAd };
  } else {
    body = { ...source.fields };
    if (source.image) {
      const picture = readPicture(source.image, deps);
      if (isError(picture)) return picture;
      const urlRes = await postOnce(deps, UPLOAD_URL_PATH, {});
      if (!urlRes.ok || !isRecord(urlRes.data) || typeof urlRes.data.uploadUrl !== "string" || typeof urlRes.data.receiptId !== "string") {
        return { error: errorLine(urlRes) };
      }
      body.receiptId = urlRes.data.receiptId;
      try {
        body.imageStorageId = await deps.upload(urlRes.data.uploadUrl, picture.bytes, picture.mime);
      } catch (e) {
        return { error: e instanceof Error ? e.message : String(e) };
      }
    }
  }
  const res = await postOnce(deps, ADS_PATH, body);
  if (!res.ok || !isRecord(res.data) || typeof res.data.swipeAdId !== "string") return { error: errorLine(res) };
  return { swipeAdId: res.data.swipeAdId, ...(source.kind === "top" ? { note: "Top ad" } : {}) };
}

export interface SwipeRunView {
  runId: string;
  kind: "text" | "image";
  status: string;
  isTerminal: boolean;
  total: number | null;
  done: number;
  error: string | null;
  partial: string | null;
  wholeAdId: string | null;
  swipes: { level: string; n: number; piece: string; copy: string }[];
  images: SwipePicture[];
  /** How many pictures each closeness was asked for. An older dashboard doesn't say. */
  levels?: { level: string; count: number }[] | null;
  /** What the pictures came to, reading, planning and checking included. */
  costCents?: number | null;
  /** No worker ever had it, so the same swipe sent again starts it under the id it has. */
  neverStarted?: true;
}

/** A picture of a run. An older dashboard names only its address and label. */
export interface SwipePicture {
  url: string; label: string | null;
  id?: string; level?: string | null; n?: number | null; angle?: string | null;
  lines?: { theirs: string; ours: string | null }[];
  costCents?: number | null;
}

