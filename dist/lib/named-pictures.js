import { createHash } from "node:crypto";
import { everyOrder, numberOf } from "./image-order-folder.js";
import { imageSizeFromBytes } from "./image-size.js";
import { libraryPicture, pictureFile, uploadPicture } from "./library-picture.js";
import { picturesOf } from "./picture-versions.js";
import { isRecord } from "./post-and-wait.js";
import { isError } from "./text-flag.js";
import { whichPicture } from "./which-picture.js";
const hashOf = (bytes) => createHash("sha256").update(bytes).digest("hex");
export function namePictures({ pictures, added, drawn }, home, on, without) {
    const seen = [];
    let size = null;
    const find = (typed) => {
        const which = whichPicture(typed, home, { cwd: on.cwd, without });
        if (isError(which))
            return which;
        const file = which.kind === "file" ? pictureFile(which.file, on) : undefined;
        if (isError(file))
            return file;
        if (file && !seen.length)
            size = imageSizeFromBytes(file.bytes);
        seen.push(file ? hashOf(file.bytes) : which.kind === "link" ? which.url : which.kind === "file" ? which.file
            : which.kind === "saved" && which.newest ? `${which.dir}/${numberOf(which.file)}` : which.imageId);
        return which;
    };
    const sources = [], extra = [];
    for (const typed of pictures) {
        const which = find(typed);
        if (isError(which))
            return which;
        sources.push(which);
    }
    for (const { picture, as } of added) {
        const which = find(picture);
        if (isError(which))
            return which;
        extra.push({ which, ...(as ? { as } : {}) });
    }
    const file = drawn ? pictureFile(drawn, on) : undefined;
    if (isError(file))
        return file;
    return { sources, added: extra, ...(size && pictures.length ? { size } : {}), ...(file ? { drawn: file } : {}), mark: hashOf(new TextEncoder().encode(JSON.stringify([seen, file ? hashOf(file.bytes) : null]))) };
}
export const NOT_SENT = "not-sent-yet";
const idOf = (which) => which.kind === "saved" || which.kind === "id" ? which.imageId : undefined;
export function forPrice({ sources, added, size, drawn }) {
    const ids = sources.map(idOf).filter((id) => id !== undefined);
    return {
        ...(ids.length === sources.length ? { imageIds: ids } : {}), added: added.map(({ which, as }) => ({ imageId: idOf(which) ?? NOT_SENT, ...(as ? { as } : {}) })),
        ...(size ? { size } : {}), ...(drawn ? { drawn: { storageId: NOT_SENT, receiptId: NOT_SENT } } : {}),
    };
}
export async function sendPictures({ sources, added, drawn }, on) {
    const imageIds = [], extra = [];
    for (const which of sources) {
        const kept = await libraryPicture(which, on);
        if (isError(kept))
            return kept;
        imageIds.push(kept.imageId);
    }
    for (const { which, as } of added) {
        const kept = await libraryPicture(which, on);
        if (isError(kept))
            return kept;
        extra.push({ imageId: kept.imageId, ...(as ? { as } : {}) });
    }
    const upload = drawn ? await uploadPicture(drawn, on) : undefined;
    return isError(upload) ? upload : { imageIds, added: extra, ...(upload ? { drawn: upload } : {}) };
}
export function sentBefore({ asked: { imageId, imageIds, added, mark, sketch } }) {
    const ids = typeof imageId === "string" ? [imageId] : imageIds, drawn = mark ?? sketch;
    return {
        ...(Array.isArray(ids) ? { imageIds: ids } : {}), ...(Array.isArray(added) ? { added: added } : {}),
        ...(isRecord(drawn) ? { drawn: drawn } : {}),
    };
}
export const folderOf = (imageId, home, cwd) => picturesOf(everyOrder(cwd, undefined, home)).find((picture) => picture.imageId === imageId)?.dir;
