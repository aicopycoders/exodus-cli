import { createHash } from "node:crypto";
import path from "node:path";
import { ffmpegLine } from "../lib/ffmpeg.js";
import { FILM_HEAD_BYTES, FILM_TOO_LARGE, filmFacts, MOST_FILM_BYTES } from "../lib/mp4-facts.js";
import { outsideLine } from "../lib/outside-text.js";
import { requireLocalPath } from "../lib/read-bytes.js";
import { shellWord } from "./video-job-ad.js";
import { one } from "./video-job-edit.js";
import { isRecord, safeNonEmpty } from "./video-job-upload.js";
import { COMMAND, commandOf, safeName } from "./video-mega-swipe-show.js";
export const EDIT_FILE_USAGE = `  exodus video mega-swipe pull
    Saves the clips, their ad, the product's picture and edit.json in one folder, so that Claude can edit the film on this computer. Free.
  exodus video mega-swipe upload --file <film.mp4>
    Checks the film that Claude edited, and saves it as the next version of Edit. Free. An MP4 of 1 to 180 seconds, up to 100 MB.`;
export const EDIT_FILE_FLAGS = { pull: [], upload: ["file"] };
const folderOf = (deps, swipeId) => path.join(deps.outputDir(deps.brand?.activeBrandOverride), "swipes", safeName(swipeId), "edit");
export function pathWord(file, windows = path.sep === "\\") {
    const plain = windows ? file.replaceAll("\\", "/") : file;
    const word = shellWord(plain);
    return word === plain || (!windows && /["$`\\!]/.test(plain)) ? word : `"${plain}"`;
}
const PICTURES = { "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };
export async function pullEdit(p, deps, { url, named, answer, refused }) {
    const res = await deps.get(url("/pull", named(p)));
    if (!res.ok)
        return refused(p, res);
    const { swipeId, clipsId, theirAd: { url: adUrl, ...theirAd }, script, clips, product, film } = res.data;
    const folder = folderOf(deps, swipeId);
    const files = [];
    const file = (from, name) => (from ? (files.push({ from, name }), name) : null);
    const ffmpeg = deps.findFfmpeg();
    const edit = {
        swipeId, clipsId, ffmpeg: ffmpeg.path,
        theirAd: { file: file(adUrl, "their-ad.mp4"), ...theirAd },
        script,
        clips: clips.map(({ url: from, sha256, id, ...clip }) => ({ id, file: file(from, `clips/${safeName(id)}-${safeName(sha256).slice(0, 8)}.mp4`), ...clip })),
        product: { name: product.name, file: file(product.url, `product.${PICTURES[product.mime ?? ""] ?? "png"}`) },
        film,
    };
    deps.mkdirp(path.join(folder, "clips"));
    for (const { from, name } of files) {
        const to = path.join(folder, name);
        if (deps.statFile(to))
            continue;
        try {
            await deps.downloadToFile(from, to);
        }
        catch {
            const error = `${name} could not be saved. Run the same command again.`;
            return answer(p, 1, [error], { error });
        }
    }
    const at = path.join(folder, "edit.json");
    deps.writeFile(at, `${JSON.stringify(edit, null, 2)}\n`);
    const command = `${commandOf("upload", edit)} --file ${pathWord(path.join(folder, "out", "film.mp4"))}`;
    const missing = ffmpegLine(ffmpeg);
    return answer(p, 0, [
        `The parts of the film are in ${folder}`, `What each file is: ${at}`,
        ...(missing ? [missing] : []),
        "When the film is edited, send it for free. Name its own file:", command,
    ], { swipeId, folder, edit: at, ffmpeg: ffmpeg.path, ...(missing ? { missing } : {}), command });
}
const NOT_SENT = "Nothing was uploaded.";
const causeOf = (sent) => `${sent.status} ${outsideLine(sent.body ?? "", 200)}`.trim();
async function send(deps, to, bytes) {
    let cause = "";
    for (let tries = 0; tries < 2; tries++) {
        try {
            const sent = await deps.uploadBytes(to, "video/mp4", bytes);
            if (sent.ok && sent.storageId)
                return { storageId: sent.storageId };
            cause = causeOf(sent);
        }
        catch (error) {
            cause = outsideLine(error.message, 200);
        }
    }
    return { cause };
}
const ID = /^[\w-]+$/;
function madeFrom(deps, file) {
    try {
        const read = JSON.parse(deps.readFile(file));
        const [swipeId, clipsId] = isRecord(read) ? [safeNonEmpty(read.swipeId), safeNonEmpty(read.clipsId)] : [];
        return swipeId && clipsId && ID.test(swipeId) ? { swipeId, clipsId } : null;
    }
    catch {
        return null;
    }
}
function filmIn(deps, file) {
    let bytes;
    try {
        const size = deps.statFile(requireLocalPath(file))?.size;
        if (size === undefined)
            return { fault: "--file is not a file on this computer." };
        if (size > MOST_FILM_BYTES)
            return { fault: FILM_TOO_LARGE };
        bytes = deps.readFileBytes(file);
    }
    catch {
        return { fault: "--file could not be read. Choose the film on this computer." };
    }
    const facts = filmFacts(bytes.subarray(0, FILM_HEAD_BYTES), bytes.length);
    return "fault" in facts ? facts : { bytes };
}
export async function uploadEdit(p, deps, { path: route, url, named, bad, answer, refused }) {
    const file = one(p, "file");
    if (!file)
        return bad(`${COMMAND} upload needs --file <film.mp4>: the film that was edited.`);
    const no = (why) => answer(p, 1, [why], { error: why });
    const film = filmIn(deps, file);
    if ("fault" in film)
        return no(`${film.fault} ${NOT_SENT}`);
    let { swipeId } = named(p);
    if (swipeId && !ID.test(swipeId))
        return bad("--swipe is not the id of a swipe.");
    const record = madeFrom(deps, file.replace(/\.\w+$/, ".cut.json"));
    const near = record ? undefined : [".", ".."].map((up) => path.join(path.dirname(file), up, "edit.json")).find((at) => madeFrom(deps, at));
    const place = record ?? (near ? madeFrom(deps, near) : null);
    if (place && swipeId && place.swipeId !== swipeId)
        return no(`This film was made for swipe ${place.swipeId}, not for ${swipeId}. ${NOT_SENT}`);
    swipeId ??= place?.swipeId;
    if (!swipeId) {
        const res = await deps.get(url("", {}));
        if (!res.ok)
            return refused(p, res);
        ({ swipeId } = res.data.view);
    }
    const pulled = near ?? path.join(folderOf(deps, swipeId), "edit.json");
    const clipsId = (place ?? madeFrom(deps, pulled))?.clipsId;
    if (!clipsId)
        return no(`The parts of this swipe are not on this computer. ${NOT_SENT} Get them first: ${commandOf("pull", { swipeId })}`);
    if (!record && (deps.statFile(file)?.mtimeMs ?? 0) < (deps.statFile(pulled)?.mtimeMs ?? 0)) {
        return no(`This film is older than the last pull, and nothing beside it says which clips it was made from. ${NOT_SENT} Make the film again from the clips that are here now, and send that one.`);
    }
    const ffmpeg = deps.findFfmpeg();
    const player = ffmpeg.path ?? ffmpeg.decoder;
    if (!player)
        return no(`${ffmpegLine(ffmpeg)} ${NOT_SENT}`);
    const broken = deps.decodeFault(player, file);
    if (broken)
        return no(`This film does not play to its end: ${broken}. ${NOT_SENT} Make the film again.`);
    const given = await deps.post(`${route}/upload-url`, {});
    if (!given.ok)
        return refused(p, given);
    const to = isRecord(given.data) ? { url: safeNonEmpty(given.data.url), receiptId: safeNonEmpty(given.data.receiptId) } : null;
    if (!to?.url || !to.receiptId)
        return no(`Exodus gave no place for the film. ${NOT_SENT} Run the same command again.`);
    const sent = await send(deps, to.url, film.bytes);
    if ("cause" in sent)
        return no(`The film could not be uploaded: ${sent.cause}. Nothing changed. Run the same command again.`);
    const body = { swipeId, clipsId, storageId: sent.storageId, receiptId: to.receiptId, sha256: createHash("sha256").update(film.bytes).digest("hex") };
    const land = () => deps.post(`${route}/edit-file`, body);
    let res = await land();
    if (!res.ok && (res.status === 0 || res.status >= 500))
        res = await land();
    if (!res.ok)
        return refused(p, res);
    const { version, seconds } = res.data;
    const command = commandOf("show edit", { swipeId });
    const guess = record ? [] : [`This film does not say what it was made from, so it goes to swipe ${swipeId}, with the clips of the last pull.`];
    return answer(p, 0, [...guess, `The film is saved as version ${version} of Edit, ${seconds.toFixed(1)} s long.`, `See it: ${command}`], { swipeId, version, seconds, command });
}
