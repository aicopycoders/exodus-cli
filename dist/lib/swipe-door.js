import { formatApiError } from "./format.js";
import { liveDeps } from "./image-order-live.js";
import { sniffImageType } from "./image-sniff.js";
import { MemberFileError, readMemberBytes } from "./member-file.js";
import { isRecord, postOnce } from "./post-and-wait.js";
import { requireLocalPath } from "./read-bytes.js";
import { isError, whyNot } from "./text-flag.js";
export const TEXT_PATH = "/api/v2/swipe/text";
export const IMAGE_PATH = "/api/v2/swipe/image";
export const ADS_PATH = "/api/v2/swipe/ads";
export const UPLOAD_URL_PATH = "/api/v2/swipe/ads/upload-url";
export const RUNS_PATH = "/api/v2/swipe/runs";
export function defaultSwipeAdDeps() {
    const live = liveDeps();
    return {
        ...live,
        post: (p, body, brand) => live.post(p, body, brand),
        upload: async (url, bytes, contentType) => {
            const res = await fetch(url, { method: "POST", headers: { "Content-Type": contentType }, body: new Blob([bytes]) });
            const data = (await res.json().catch(() => ({})));
            if (!res.ok || !data.storageId)
                throw new Error(`the picture upload failed (${res.status})`);
            return data.storageId;
        },
        readBytes: (file) => new Uint8Array(readMemberBytes(file, { limit: 2 ** 31 - 1 })),
    };
}
export const NO_SWIPE = "This dashboard doesn't have the command-line swipe yet (it needs the COP-467 update). Swipe on the dashboard for now.";
export function errorLine(res) {
    if (res.status === 404 && isRecord(res.data) && typeof res.data.httpStatus === "number")
        return NO_SWIPE;
    if (res.status === 401)
        return "Your key wasn't accepted. Check it with: exodus doctor";
    return formatApiError(res);
}
const PICTURE_MAX_BYTES = 15 * 1024 * 1024;
export function readPicture(file, deps) {
    let bytes;
    try {
        bytes = deps.readBytes(requireLocalPath(file));
    }
    catch (error) {
        const missing = error instanceof MemberFileError && error.reason === "missing";
        return { error: missing ? `There's no file ${file} here.` : `can't read ${file}${whyNot(error)}` };
    }
    const type = sniffImageType(bytes);
    if (!type)
        return { error: `${file} isn't a picture (.png, .jpg or .webp).` };
    if (bytes.byteLength > PICTURE_MAX_BYTES) {
        return { error: `${file} is ${(bytes.byteLength / 1024 / 1024).toFixed(1)} MB; the most a swipe takes is 15 MB.` };
    }
    return { bytes, mime: type.mime };
}
export async function resolveAd(source, deps) {
    if (source.kind === "id")
        return { swipeAdId: source.swipeAdId };
    let body;
    if (source.kind === "top") {
        body = { topAd: source.topAd };
    }
    else {
        body = { ...source.fields };
        if (source.image) {
            const picture = readPicture(source.image, deps);
            if (isError(picture))
                return picture;
            const urlRes = await postOnce(deps, UPLOAD_URL_PATH, {});
            if (!urlRes.ok || !isRecord(urlRes.data) || typeof urlRes.data.uploadUrl !== "string" || typeof urlRes.data.receiptId !== "string") {
                return { error: errorLine(urlRes) };
            }
            body.receiptId = urlRes.data.receiptId;
            try {
                body.imageStorageId = await deps.upload(urlRes.data.uploadUrl, picture.bytes, picture.mime);
            }
            catch (e) {
                return { error: e instanceof Error ? e.message : String(e) };
            }
        }
    }
    const res = await postOnce(deps, ADS_PATH, body);
    if (!res.ok || !isRecord(res.data) || typeof res.data.swipeAdId !== "string")
        return { error: errorLine(res) };
    return { swipeAdId: res.data.swipeAdId, ...(source.kind === "top" ? { note: "Top ad" } : {}) };
}
