// Magic-byte checks shared by the CLI and the server: a file is judged by its
// bytes, never by its name or the type a client declared.
import { elementPhotoType } from "./image-sniff.js";

const ISO_MEDIA_BOXES = new Set(["ftyp", "moov", "mdat", "free", "skip", "wide", "pnot"]);
const EBML_MAGIC = [0x1a, 0x45, 0xdf, 0xa3];

const isEbml = (bytes: Uint8Array) => bytes.length >= 12 && EBML_MAGIC.every((byte, i) => bytes[i] === byte);

// An ISO media file opens with a known box. Its 4-byte size must be plausible:
// text such as "Get free scripts" has "free" in the same place but a size of
// about 1.2 GB. Only an mdat box may start that large, or a 64-bit size (1).
function isIsoMedia(bytes: Uint8Array) {
  if (bytes.length < 12) return false;
  const type = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
  const size = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
  return ISO_MEDIA_BOXES.has(type) && (size === 1 || (size >= 8 && (bytes[0] === 0 || type === "mdat")));
}

/** True when the bytes open like an MP4/MOV (an ISO media box) or a WebM/MKV (EBML) file, whatever the file is named. */
export function looksLikeVideoFile(bytes: Uint8Array): boolean {
  return isEbml(bytes) || isIsoMedia(bytes);
}

/** How many leading bytes the server reads to check a video, audio or binary document. */
export const WORKFLOW_FILE_HEAD_BYTES = 64 * 1024;

const opens = (bytes: Uint8Array, text: string, at = 0) =>
  bytes.length >= at + text.length && [...text].every((c, i) => bytes[at + i] === c.charCodeAt(0));

function isText(bytes: Uint8Array, whole: boolean) {
  if (bytes.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes, { stream: !whole });
    return true;
  } catch {
    return false;
  }
}

const photo = (mime: string) => (bytes: Uint8Array) => elementPhotoType(bytes)?.mime === mime;
const wav = (bytes: Uint8Array) => opens(bytes, "RIFF") && opens(bytes, "WAVE", 8);

const WORKFLOW_FILE_CHECKS: Readonly<Record<string, (bytes: Uint8Array, whole: boolean) => boolean>> = {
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

/** Whether the check needs every byte (images and text) or only the first WORKFLOW_FILE_HEAD_BYTES. */
export const workflowFileNeedsWholeFile = (mime: string) => mime.startsWith("image/") || mime.startsWith("text/");

/** True when the bytes are the kind of file `mime` names. `whole` says the bytes are the entire file, not its head. */
export function workflowFileMatches(bytes: Uint8Array, mime: string, whole: boolean): boolean {
  const check = WORKFLOW_FILE_CHECKS[mime];
  return !!check && bytes.length > 0 && (whole || !workflowFileNeedsWholeFile(mime)) && check(bytes, whole);
}
