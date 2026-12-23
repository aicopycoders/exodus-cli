export const MAX_VIDEO_FILE_BYTES = 300 * 1024 * 1024;
export const VIDEO_MIME_BY_EXT = {
    ".mp4": "video/mp4",
    ".m4v": "video/mp4",
    ".mov": "video/quicktime",
    ".webm": "video/webm",
    ".mkv": "video/x-matroska",
};
export const isRecord = (value) => typeof value === "object" && value !== null;
export function safeNonEmpty(value) {
    if (typeof value !== "string")
        return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
}
