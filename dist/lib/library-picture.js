import path from "node:path";
import { olderDashboard, refusal } from "./image-order-wait.js";
import { BRAND_IMAGE_MAX_BYTES, sniffImageType } from "./image-sniff.js";
import { MemberFileError } from "./member-file.js";
import { isRecord, postOnce } from "./post-and-wait.js";
import { requireLocalPath } from "./read-bytes.js";
import { isError, whyNot } from "./text-flag.js";
export const PICTURES_PATH = "/api/v2/image/pictures";
export const PICTURE_UPLOAD_PATH = "/api/v2/image/pictures/upload-url";
const OLDER = "This dashboard can't take a picture from the command line yet. Change it on the dashboard for now.";
const AD_LIBRARY = /^https?:\/\/(?:[\w-]+\.)*facebook\.com\/ads\/library\b/i;
function sized(bytes, name) {
    const type = sniffImageType(bytes);
    if (!type)
        return { error: `${name} isn't a picture (.png, .jpg or .webp).` };
    const megabytes = bytes.byteLength / 1024 / 1024;
    return bytes.byteLength > BRAND_IMAGE_MAX_BYTES ? { error: `${name} is ${megabytes.toFixed(1)} MB. The most is 15 MB.` } : { bytes, mime: type.mime };
}
export function pictureFile(file, on) {
    try {
        return sized(on.readBytes(requireLocalPath(file)), path.basename(file));
    }
    catch (error) {
        const missing = error instanceof MemberFileError && error.reason === "missing";
        return { error: missing ? `There's no file ${file} here.` : `Can't read ${file}${whyNot(error) || "."}` };
    }
}
async function pictureBehind(url, on) {
    try {
        const bytes = await on.download(url);
        return sniffImageType(bytes) ? sized(bytes, "That picture") : { error: "That link opens a page, not a picture. Save the picture to a file and use the file." };
    }
    catch {
        return { error: "The picture behind that link didn't download. Save it to a file and use the file." };
    }
}
const said = (res) => ({ error: olderDashboard(res) ? OLDER : refusal(res) });
export async function uploadPicture({ bytes, mime }, on) {
    const res = await postOnce(on, PICTURE_UPLOAD_PATH, {});
    if (!res.ok || !isRecord(res.data) || typeof res.data.uploadUrl !== "string" || typeof res.data.receiptId !== "string")
        return said(res);
    try {
        return { storageId: await on.upload(res.data.uploadUrl, bytes, mime), receiptId: res.data.receiptId };
    }
    catch {
        return { error: "The picture didn't upload. Try again in a minute." };
    }
}
const byName = (which) => which.kind === "id" ? which.imageId : which.kind === "link" && AD_LIBRARY.test(which.url) ? which.url : null;
export async function notThere(named, on) {
    const res = await postOnce(on, PICTURES_PATH, { picture: named, look: true });
    return res.ok ? null : said(res);
}
export async function firstMissing(pictures, on) {
    for (const named of new Set(pictures.map(byName))) {
        const missing = named === null ? null : await notThere(named, on);
        if (missing)
            return missing;
    }
    return null;
}
export async function libraryPicture(which, on) {
    if (which.kind === "saved")
        return { imageId: which.imageId };
    let ask = { picture: byName(which) };
    if (which.kind === "file" || (which.kind === "link" && ask.picture === null)) {
        const picture = which.kind === "file" ? pictureFile(which.file, on) : await pictureBehind(which.url, on);
        if (isError(picture))
            return picture;
        const upload = await uploadPicture(picture, on);
        if (isError(upload))
            return upload;
        ask = { ...upload, title: path.parse(which.kind === "file" ? which.file : decoded(which.url)).name.slice(0, 120) || "picture" };
    }
    const res = await postOnce(on, PICTURES_PATH, ask);
    return res.ok && isRecord(res.data) && typeof res.data.imageId === "string" ? { imageId: res.data.imageId } : said(res);
}
function decoded(url) {
    try {
        return decodeURIComponent(new URL(url).pathname);
    }
    catch {
        return "";
    }
}
