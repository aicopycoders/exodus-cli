import path from "node:path";
export const NOT_MEDIA = "only pictures and videos are uploaded (.jpg, .jpeg, .png, .webp, .gif, .mp4, .m4v, .mov, .webm).";
export function contentTypeFor(filePath) {
    const ext = path.extname(filePath).toLowerCase();
    const map = {
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
        ".gif": "image/gif",
        ".mp4": "video/mp4",
        ".m4v": "video/mp4",
        ".mov": "video/quicktime",
        ".webm": "video/webm",
    };
    return map[ext] ?? "application/octet-stream";
}
