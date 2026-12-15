import { previewText } from "./redact-links.js";

/** Reuse the full link check for relative paths, including encoded query names. */
export function memberPreviewText(raw: string) {
  return previewText(raw).replace(/[^\s"<>]+/g, part => {
    if (/\b(?:api\/storage|_storage)\//i.test(part)) return "[link removed]";
    if (!/[?#%]/.test(part)) return part;
    return previewText("//preview.invalid/" + part) === "[link removed]" ? "[link removed]" : part;
  });
}
