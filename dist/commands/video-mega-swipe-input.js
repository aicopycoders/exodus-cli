import { looksLikeVideoFile, workflowFileMatches } from "../lib/file-sniff.js";
import { AD_NOT_MP4, AD_TOO_LARGE, MOST_AD_BYTES } from "../lib/mega-swipe-ad.js";
import { requireLocalPath } from "../lib/read-bytes.js";
import { adLinkOf } from "./video-job-ad.js";
import { one } from "./video-job-edit.js";
import { validateVideoFileFlag } from "./video-job-source.js";
import { isRecord, safeNonEmpty } from "./video-job-upload.js";
import { jobApiError } from "./video-job.js";
import { COMMAND } from "./video-mega-swipe-show.js";
import { expandInputValue } from "./workflow/runFlags.js";
export const MEGA_SWIPE_PATH = "/api/v2/video/mega-swipe";
export function wordsOf(p, name, readText) {
    const words = one(p, name);
    const file = one(p, `${name}-file`);
    if (file === undefined)
        return { words };
    if (words !== undefined)
        return { fault: `Use --${name} or --${name}-file, not both.` };
    try {
        return { words: readText(requireLocalPath(file)).trim() };
    }
    catch {
        return { fault: `--${name}-file could not be read. Choose a text file on this computer.` };
    }
}
export function startTexts(p, readText) {
    const textsOf = (name) => p.flags.get(name)?.map((value) => expandInputValue(name, value, readText));
    try {
        return { buyer: textsOf("buyer")?.at(-1), mechanism: textsOf("mechanism")?.at(-1), castRequest: textsOf("cast")?.at(-1), exclude: textsOf("exclude") };
    }
    catch (error) {
        return { fault: error.message.replace(/^--input /, "--") };
    }
}
export function linkAd(value) {
    const read = adLinkOf(value);
    return "link" in read ? { from: "link", url: read.link } : { fault: "bad" in read ? read.bad : "--ad-link takes their ad's whole link, with https:// at its start.", usage: true };
}
export async function sendFile(value, deps) {
    let size = 0;
    const file = validateVideoFileFlag(value, (at) => {
        const stat = deps.statFile(at);
        size = stat?.size ?? 0;
        return stat;
    });
    if (size > MOST_AD_BYTES)
        return { fault: AD_TOO_LARGE };
    if ("usage" in file)
        return { fault: file.usage.replaceAll("--video-file", "--file").replace(/M4V, WebM, (and|or) MKV/, "$1 M4V"), usage: true };
    const bytes = deps.readFileBytes(file.filePath);
    if (!looksLikeVideoFile(bytes))
        return { fault: `${file.fileName} is not a video inside, only by its name. Nothing was uploaded.` };
    if (!workflowFileMatches(bytes, "video/mp4", true))
        return { fault: AD_NOT_MP4 };
    const given = await deps.post(`${MEGA_SWIPE_PATH}/upload-url`, {});
    if (!given.ok)
        return { fault: jobApiError(given, COMMAND) };
    const to = isRecord(given.data) ? { url: safeNonEmpty(given.data.url), receiptId: safeNonEmpty(given.data.receiptId) } : null;
    const sent = to?.url ? await deps.uploadBytes(to.url, file.contentType, bytes).catch(() => null) : null;
    if (!to?.receiptId || !sent?.ok || !sent.storageId)
        return { fault: "The video could not be uploaded. Nothing was spent. Try again in a minute." };
    return { from: "file", storageId: sent.storageId, receiptId: to.receiptId, fileName: file.fileName };
}
