/** What the checks of a video file and of the server's answers share. */
export const MAX_VIDEO_FILE_BYTES = 300 * 1024 * 1024;

export const VIDEO_MIME_BY_EXT: Readonly<Record<string, string>> = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mkv": "video/x-matroska",
};

export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

export function safeNonEmpty(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}
