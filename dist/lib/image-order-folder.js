import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { holding } from "./folder-lock.js";
import { elementPhotoType, sniffImageType } from "./image-sniff.js";
import { findParentRoot, listBrandDirs, resolveActiveBrand } from "./layout.js";
import { isRecord } from "./post-and-wait.js";
import { checkFolders } from "./read-bytes.js";
const RECORD = /^order(-\d+)?\.json$/;
const digestOf = (bytes) => createHash("sha256").update(bytes).digest("hex");
const exists = (error) => error?.code === "EEXIST";
export function slug(words, fallback, max = 48) {
    const all = words.normalize("NFC").toLowerCase().replace(/['’]/g, "").split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
    let text = "";
    for (const word of all) {
        if (text && text.length + 1 + word.length > max)
            break;
        text += (text ? "-" : "") + word;
    }
    return [...text].slice(0, max).join("") || fallback;
}
function day(now) {
    const at = new Date(now), two = (n) => String(n).padStart(2, "0");
    return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}
export function openingAlone(cwd, work) {
    const root = findParentRoot(cwd);
    try {
        fs.accessSync(root, fs.constants.W_OK);
    }
    catch {
        return work();
    }
    return holding(root, work);
}
export function openFolder(cwd, out, record, now) {
    if (out) {
        const dir = path.resolve(cwd, out);
        checkFolders(dir);
        return create(dir, fs.mkdirSync(dir, { recursive: true }), record);
    }
    const base = path.join(cwd, "images", `${day(now)}-${slug(record.name, "pictures")}`);
    checkFolders(path.dirname(base));
    for (let n = 1;; n++) {
        const dir = n === 1 ? base : `${base}-${n}`;
        const made = fs.existsSync(dir) ? undefined : fs.mkdirSync(dir, { recursive: true });
        if (made)
            return create(dir, made, record);
    }
}
const create = (dir, made, asked) => holding(dir, () => {
    const record = { ...asked, numbersFrom: nextNumber(dir) };
    for (let n = 1;; n++) {
        const file = n === 1 ? "order.json" : `order-${n}.json`;
        try {
            fs.writeFileSync(path.join(dir, file), text(record), { flag: "wx" });
            return { dir, file, record, made };
        }
        catch (error) {
            if (!exists(error))
                throw error;
        }
    }
});
const text = (record) => `${JSON.stringify(record, null, 2)}\n`;
function put(dir, file, content) {
    const part = path.join(dir, `.${file}.${randomUUID()}.part`);
    try {
        fs.writeFileSync(part, content, { flag: "wx" });
        fs.renameSync(part, path.join(dir, file));
    }
    catch (error) {
        fs.rmSync(part, { force: true });
        throw error;
    }
}
function write(folder, record) {
    put(folder.dir, folder.file, text(record));
    return { ...folder, record };
}
function latest(folder) {
    const raw = parsed(folder.dir, folder.file);
    if (raw?.requestId !== folder.record.requestId)
        return folder;
    const half = raw.saving ? names(folder.dir).filter((name) => name.startsWith(`.${raw.saving.file}.`) && name.endsWith(".part")) : [];
    for (const name of half)
        fs.rmSync(path.join(folder.dir, name), { force: true });
    return { ...folder, record: settled(folder.dir, raw) };
}
export const saveRecord = (folder, change) => holding(folder.dir, () => { const now = latest(folder); return write(now, { ...now.record, ...change }); });
export const takeUp = (folder) => folder.record.orderId ? folder : saveRecord(folder, { takenUp: true });
export function discardFolder(folder) {
    fs.unlinkSync(path.join(folder.dir, folder.file));
    clearMade(folder);
}
function clearMade({ dir, made }) {
    try {
        for (let at = dir; made && at.startsWith(made); at = path.dirname(at))
            fs.rmdirSync(at);
    }
    catch {
    }
}
export function discardRefused(folder) {
    const alone = holding(folder.dir, () => {
        if (latest(folder).record.takenUp)
            return false;
        fs.unlinkSync(path.join(folder.dir, folder.file));
        return true;
    });
    if (alone)
        clearMade(folder);
    return alone;
}
export const numberOf = (file) => Number(/^(\d+)-/.exec(file)?.[1] ?? 0);
function takenIn(dir, apart) {
    const orders = ordersIn(dir), kept = orders.filter(({ file }) => file !== apart?.file)
        .flatMap(({ record: { numbersFrom, places = 0 } }) => numbersFrom ? Array.from({ length: places }, (_, at) => numbersFrom + at) : []);
    return new Set([...names(dir).map(numberOf), ...orders.flatMap(({ record }) => record.pictures.map(({ file }) => numberOf(file))), ...kept]);
}
const nextNumber = (dir) => Math.max(0, ...takenIn(dir)) + 1;
export function savePicture(folder, imageId, label, bytes, place, more, original) {
    const type = sniffImageType(bytes);
    if (!type)
        throw Error("That wasn't a picture.");
    const idea = slug((label ?? "").replace(/^\s*C\d+\s*[:.–—-]\s*/i, ""), "picture"), { from, count } = typeof place === "object" ? place : { from: place ?? 0, count: place ? 1 : 0 };
    return holding(folder.dir, () => {
        const now = latest(folder), { numbersFrom, pictures } = now.record;
        if (pictures.some((picture) => picture.imageId === imageId))
            return now;
        const taken = takenIn(now.dir, now);
        const own = numbersFrom ? Array.from({ length: count }, (_, at) => numbersFrom + from + at - 1).find((number) => !taken.has(number)) : undefined;
        return addFile(now, { file: `${String(own ?? nextNumber(now.dir)).padStart(2, "0")}-${idea}.${type.ext}`, imageId, label, ...more }, bytes, original);
    });
}
export function addFile(folder, picture, bytes, original) {
    if (entry(folder.dir, picture.file))
        throw Error("That name is taken.");
    const { record } = write(folder, { ...folder.record, saving: { ...picture, size: bytes.length, digest: digestOf(bytes), ...(original ? { original } : {}) } });
    try {
        put(folder.dir, picture.file, bytes);
    }
    catch (error) {
        write(folder, folder.record);
        throw error;
    }
    return write(folder, settled(folder.dir, record));
}
export function fileNow(dir, { file, size, digest }, closely = false) {
    const now = entry(dir, file);
    if (!now?.isFile() || !now.size)
        return "gone";
    if (!digest || (!closely && now.size === size))
        return "same";
    try {
        const bytes = fs.readFileSync(path.join(dir, file));
        return digestOf(bytes) === digest ? "same" : elementPhotoType(bytes) ? "changed" : "gone";
    }
    catch {
        return closely ? "gone" : "same";
    }
}
export const picturesThere = ({ dir, record }) => record.pictures.filter((picture) => fileNow(dir, picture) !== "gone");
export function notInFolder(folder, wanted) {
    const there = new Set(picturesThere(folder).map(({ imageId }) => imageId));
    return wanted.filter(({ imageId }) => !there.has(imageId));
}
export function putBack(folder, imageId, bytes) {
    if (!folder.record.pictures.some((picture) => picture.imageId === imageId))
        return null;
    if (!sniffImageType(bytes))
        throw Error("That wasn't a picture.");
    return holding(folder.dir, () => {
        const now = saveRecord(folder, {}), picture = now.record.pictures.find((one) => one.imageId === imageId);
        if (!picture || fileNow(now.dir, picture) !== "gone")
            return now;
        if (entry(now.dir, picture.file)?.size) {
            let aside = `${picture.file}.damaged`;
            for (let n = 2; entry(now.dir, aside); n++)
                aside = `${picture.file}.damaged-${n}`;
            fs.renameSync(path.join(now.dir, picture.file), path.join(now.dir, aside));
        }
        put(now.dir, picture.file, bytes);
        return saveRecord(now, { pictures: now.record.pictures.map((one) => one === picture ? { ...one, size: bytes.length, digest: digestOf(bytes) } : one) });
    });
}
const entry = (dir, file) => fs.lstatSync(path.join(dir, file), { throwIfNoEntry: false });
function settled(dir, { saving, ...record }) {
    if (!saving)
        return record;
    const { original, ...picture } = saving;
    return !entry(dir, picture.file) ? record : original ? { ...record, from: picture } : { ...record, pictures: [...record.pictures, picture] };
}
const PICTURE = /^\d+-[\p{L}\p{M}\p{N}-]+\.(?:png|jpg|webp)$/u;
const ours = (picture) => isRecord(picture) && typeof picture.file === "string" && PICTURE.test(picture.file);
function parsed(dir, file) {
    try {
        checkFolders(dir);
        if (!entry(dir, file)?.isFile())
            return null;
        const record = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
        if (!isRecord(record) || typeof record.requestId !== "string" || !Array.isArray(record.pictures) || typeof record.startedAt !== "string")
            return null;
        const { saving, from, ...rest } = record;
        return { ...rest, pictures: rest.pictures.filter(ours), ...(ours(from) ? { from } : {}), ...(ours(saving) ? { saving } : {}) };
    }
    catch {
        return null;
    }
}
function readRecord(dir, file) {
    const record = parsed(dir, file);
    return record && { dir, file, record: settled(dir, record) };
}
const names = (dir) => { try {
    return fs.readdirSync(dir);
}
catch {
    return [];
} };
export const ordersIn = (dir) => names(dir).filter((name) => RECORD.test(name)).map((name) => readRecord(dir, name))
    .filter((folder) => folder !== null);
export const isOf = (home) => ({ record }) => (record.dashboard ?? home.dashboard) === home.dashboard && (record.workspaceId ?? home.workspaceId) === home.workspaceId;
function nearby(cwd, brands = listBrandDirs(findParentRoot(cwd))) {
    return [findParentRoot(cwd), ...brands.map(({ dir }) => dir)].filter((dir) => dir !== cwd);
}
const imagesOf = (dir) => path.join(dir, "images");
export const isLookedIn = (dir, cwd) => [cwd, ...nearby(cwd)].some((root) => imagesOf(root) === path.dirname(dir));
export function lookedIn(cwd) {
    const root = findParentRoot(cwd), brands = listBrandDirs(root), { slug } = resolveActiveBrand({ cwd, root }), own = brands.filter((brand) => brand.slug === slug);
    return new Intl.ListFormat("en", { type: "disjunction" }).format([cwd, ...nearby(cwd, own.length ? own : brands)].map((dir) => path.relative(cwd, imagesOf(dir)).split(path.sep).join("/")));
}
export function everyOrder(cwd, out, home) {
    const inside = (dir) => names(imagesOf(dir)).map((name) => path.join(imagesOf(dir), name));
    const here = [...new Set([...inside(cwd), ...(out ? [path.resolve(cwd, out)] : [])])];
    const others = nearby(cwd).flatMap(inside).filter((dir) => !here.includes(dir));
    return [...here.flatMap(ordersIn).filter(isOf(home)), ...others.flatMap(ordersIn).filter(({ record }) => record.workspaceId === home.workspaceId && record.dashboard === home.dashboard)]
        .sort((a, b) => b.record.startedAt.localeCompare(a.record.startedAt));
}
export const savedOrders = (cwd, out, home, kind) => everyOrder(cwd, out, home).filter(({ record }) => record.kind === kind);
const real = (dir) => { try {
    return fs.realpathSync(dir);
}
catch {
    return dir;
} };
export const elsewhere = ({ dir }, cwd, out) => out === undefined || real(path.resolve(cwd, out)) === real(dir) ? null : `This order was started in another folder, so its pictures are in ${dir}, not in ${out}.`;
export const folderMark = (cwd, out) => out === undefined ? undefined : path.relative(findParentRoot(cwd), path.resolve(cwd, out)).split(path.sep).join("/") || ".";
export function canOpen(cwd, out = "images") {
    let at = path.resolve(cwd, out);
    try {
        checkFolders(at);
        while (!fs.existsSync(at)) {
            if (path.dirname(at) === at)
                return false;
            at = path.dirname(at);
        }
        fs.accessSync(at, fs.constants.W_OK);
        return true;
    }
    catch {
        return false;
    }
}
export const holdsAnother = (cwd, out, home) => out !== undefined && !ordersIn(path.resolve(cwd, out)).every(isOf(home));
