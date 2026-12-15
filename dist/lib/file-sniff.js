import { elementPhotoType } from "./image-sniff.js";
const ISO_MEDIA_BOXES = new Set(["ftyp", "moov", "mdat", "free", "skip", "wide", "pnot"]);
const EBML_MAGIC = [0x1a, 0x45, 0xdf, 0xa3];
const isEbml = (bytes) => bytes.length >= 12 && EBML_MAGIC.every((byte, i) => bytes[i] === byte);
function isIsoMedia(bytes) {
    if (bytes.length < 12)
        return false;
    const type = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
    const size = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
    return ISO_MEDIA_BOXES.has(type) && (size === 1 || (size >= 8 && (bytes[0] === 0 || type === "mdat")));
}
export function looksLikeVideoFile(bytes) {
    return isEbml(bytes) || isIsoMedia(bytes);
}
export const WORKFLOW_FILE_HEAD_BYTES = 64 * 1024;
const opens = (bytes, text, at = 0) => bytes.length >= at + text.length && [...text].every((c, i) => bytes[at + i] === c.charCodeAt(0));
function isText(bytes, whole) {
    if (bytes.includes(0))
        return false;
    try {
        new TextDecoder("utf-8", { fatal: true }).decode(bytes, { stream: !whole });
        return true;
    }
    catch {
        return false;
    }
}
const photo = (mime) => (bytes) => elementPhotoType(bytes)?.mime === mime;
const wav = (bytes) => opens(bytes, "RIFF") && opens(bytes, "WAVE", 8);
const WORKFLOW_FILE_CHECKS = {
    "image/png": photo("image/png"),
    "image/jpeg": photo("image/jpeg"),
    "image/webp": photo("image/webp"),
    "image/gif": bytes => (opens(bytes, "GIF87a") || opens(bytes, "GIF89a")) && bytes.at(-1) === 0x3b,
    "video/mp4": isIsoMedia,
    "video/quicktime": isIsoMedia,
    "video/webm": isEbml,
    "audio/mpeg": bytes => opens(bytes, "ID3") || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0),
    "audio/mp4": isIsoMedia,
    "audio/x-m4a": isIsoMedia,
    "audio/wav": wav,
    "audio/x-wav": wav,
    "audio/ogg": bytes => opens(bytes, "OggS"),
    "application/pdf": bytes => opens(bytes, "%PDF-"),
    "application/msword": bytes => opens(bytes, "\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"),
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": bytes => opens(bytes, "PK\x03\x04"),
    "text/plain": isText,
    "text/markdown": isText,
};
export const workflowFileNeedsWholeFile = (mime) => mime.startsWith("image/") || mime.startsWith("text/");
export function workflowFileMatches(bytes, mime, whole) {
    const check = WORKFLOW_FILE_CHECKS[mime];
    return !!check && bytes.length > 0 && (whole || !workflowFileNeedsWholeFile(mime)) && check(bytes, whole);
}
