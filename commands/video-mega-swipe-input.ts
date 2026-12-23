/** What a member gives to `exodus video mega-swipe` (video-mega-swipe.ts): the texts of its flags, and their ad as a link or a file. */
import { looksLikeVideoFile, workflowFileMatches } from "../lib/file-sniff.js";
import { AD_NOT_MP4, AD_TOO_LARGE, MOST_AD_BYTES } from "../lib/mega-swipe-ad.js";
import { requireLocalPath } from "../lib/read-bytes.js";
import { adLinkOf } from "./video-job-ad.js";
import type { VideoDeps } from "./video-job-deps.js";
import { one, type Parsed } from "./video-job-edit.js";
import { validateVideoFileFlag } from "./video-job-source.js";
import { isRecord, safeNonEmpty } from "./video-job-upload.js";
import { jobApiError } from "./video-job.js";
import { COMMAND } from "./video-mega-swipe-show.js";
import { expandInputValue } from "./workflow/runFlags.js";

export const MEGA_SWIPE_PATH = "/api/v2/video/mega-swipe";

/** The words of a flag, or of the file that its `-file` twin names. `readText` refuses files that can hold keys, as for a start. */
export function wordsOf(p: Parsed, name: string, readText: (file: string) => string): { words?: string } | { fault: string } {
  const words = one(p, name);
  const file = one(p, `${name}-file`);
  if (file === undefined) return { words };
  if (words !== undefined) return { fault: `Use --${name} or --${name}-file, not both.` };
  try {
    return { words: readText(requireLocalPath(file)).trim() };
  } catch {
    return { fault: `--${name}-file could not be read. Choose a text file on this computer.` };
  }
}

export type Fault = { fault: string; usage?: boolean };
interface StartTexts { buyer?: string; mechanism?: string; castRequest?: string; exclude?: string[] }

/** The texts of a start, word for word. `@<file>` is the text of that file, and `@@` starts a text with one @. */
export function startTexts(p: Parsed, readText: (file: string) => string): StartTexts | Fault {
  const textsOf = (name: string) => p.flags.get(name)?.map((value) => expandInputValue(name, value, readText));
  try {
    return { buyer: textsOf("buyer")?.at(-1), mechanism: textsOf("mechanism")?.at(-1), castRequest: textsOf("cast")?.at(-1), exclude: textsOf("exclude") };
  } catch (error) {
    // The sentences of the reader name the flag of a workflow run: `--input buyer`.
    return { fault: (error as Error).message.replace(/^--input /, "--") };
  }
}

export function linkAd(value: string): { from: "link"; url: string } | Fault {
  const read = adLinkOf(value);
  return "link" in read ? { from: "link", url: read.link } : { fault: "bad" in read ? read.bad : "--ad-link takes their ad's whole link, with https:// at its start.", usage: true };
}

export async function sendFile(value: string | undefined, deps: Pick<VideoDeps, "post" | "readFileBytes" | "statFile" | "uploadBytes">): Promise<{ from: "file"; storageId: string; receiptId: string; fileName: string } | Fault> {
  let size = 0;
  const file = validateVideoFileFlag(value, (at) => {
    const stat = deps.statFile(at);
    size = stat?.size ?? 0;
    return stat;
  });
  if (size > MOST_AD_BYTES) return { fault: AD_TOO_LARGE };
  // The other videos take a WebM or MKV file too, and up to 300 MB.
  if ("usage" in file) return { fault: file.usage.replaceAll("--video-file", "--file").replace(/M4V, WebM, (and|or) MKV/, "$1 M4V"), usage: true };
  const bytes = deps.readFileBytes(file.filePath);
  if (!looksLikeVideoFile(bytes)) return { fault: `${file.fileName} is not a video inside, only by its name. Nothing was uploaded.` };
  if (!workflowFileMatches(bytes, "video/mp4", true)) return { fault: AD_NOT_MP4 };
  const given = await deps.post(`${MEGA_SWIPE_PATH}/upload-url`, {});
  if (!given.ok) return { fault: jobApiError(given, COMMAND) };
  const to = isRecord(given.data) ? { url: safeNonEmpty(given.data.url), receiptId: safeNonEmpty(given.data.receiptId) } : null;
  const sent = to?.url ? await deps.uploadBytes(to.url, file.contentType, bytes).catch(() => null) : null;
  if (!to?.receiptId || !sent?.ok || !sent.storageId) return { fault: "The video could not be uploaded. Nothing was spent. Try again in a minute." };
  return { from: "file", storageId: sent.storageId, receiptId: to.receiptId, fileName: file.fileName };
}
