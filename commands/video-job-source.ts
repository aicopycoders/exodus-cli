/** The check of a local video file: `exodus video mega-swipe` checks its --file with it before anything is sent. */
import { isLocalPath } from "../lib/read-bytes.js";
import os from "node:os";
import path from "node:path";
import { defaultDeps, type VideoDeps } from "./video-job-deps.js";
import { MAX_VIDEO_FILE_BYTES, VIDEO_MIME_BY_EXT, safeNonEmpty } from "./video-job-upload.js";

/** Validates `--video-file <path>` synchronously before any server call. Expands a leading `~/`. */
export function validateVideoFileFlag(
  rawPath: string | undefined,
  statFile: VideoDeps["statFile"] = defaultDeps.statFile,
): { filePath: string; fileName: string; contentType: string; size: number } | { usage: string } {
  const raw = safeNonEmpty(rawPath);
  if (!raw) return { usage: "--video-file needs a path to a local video file (MP4, MOV, M4V, WebM, or MKV)." };
  const filePath = raw.startsWith("~/") || raw.startsWith("~\\") ? path.join(os.homedir(), raw.slice(2)) : raw;
  if (!isLocalPath(filePath)) {
    return { usage: '--video-file takes a local video file on this computer, not a web link. Use --ad-link "<url>" for a link.' };
  }
  const ext = path.extname(filePath).toLowerCase();
  const contentType = VIDEO_MIME_BY_EXT[ext];
  if (!contentType) {
    return { usage: `--video-file supports MP4, MOV, M4V, WebM, and MKV video files (got "${ext || "no extension"}").` };
  }
  const stat = statFile(filePath);
  if (!stat) return { usage: `Video file not found: ${filePath}` };
  if (stat.size <= 0) return { usage: `That video file is empty: ${filePath}` };
  if (stat.size > MAX_VIDEO_FILE_BYTES) {
    return { usage: `That video file is too big (${(stat.size / (1024 * 1024)).toFixed(1)} MB). Pick a video of at most 300 MB.` };
  }
  return { filePath, fileName: path.basename(filePath), contentType, size: stat.size };
}
