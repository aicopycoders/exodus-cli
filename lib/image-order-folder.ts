// The folder an image order's pictures land in, and the small record beside them. The record is written before the
// order is sent, so a command that was cut finds its order again instead of paying for a second one.
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { holding } from "./folder-lock.js";
import { elementPhotoType, sniffImageType } from "./image-sniff.js";
import { findParentRoot, listBrandDirs, resolveActiveBrand } from "./layout.js";
import type { OrderPart } from "./mixed-parts.js";
import { isRecord } from "./post-and-wait.js";
import { checkFolders } from "./read-bytes.js";

export interface SavedPicture {
  file: string; imageId: string; label: string | null;
  /** 2 and up on a changed picture: it keeps the number of the one it was made from, and its file ends in -v2. */
  version?: number;
  /** The file as it was saved, to tell when it was changed or cut short since. */
  size?: number; digest?: string;
}
/** Whose orders these are: one brand on one dashboard. */
export interface Home { dashboard: string; workspaceId: string }
/**
 * `lineKey` is the line it belongs to; `some` when other pictures of that shape did start. A dashboard that names no
 * lines has neither. `what` names the pictures better than their shape does, in an order of several kinds.
 */
export interface NotStarted { aspect: string; reason: string; lineKey?: string; some?: boolean; what?: string }
/** An order saved before orders named their home has none. */
export interface OrderRecord extends Partial<Home> {
  /** Which kind of order it is. None on one of `exodus image`. */
  kind?: string;
  orderId: string | null;
  requestId: string;
  /** The member gave the request id (--request), so the same command is this order for good. */
  ownId?: true;
  name: string;
  asked: Record<string, unknown>;
  /** How many pictures were ordered, the ones that never started included. */
  ordered?: number;
  /** What didn't start when it was last sent. */
  notStarted?: NotStarted[];
  /** The dashboard has the order and couldn't confirm that it started: the same command sends it again. */
  unconfirmed?: true;
  /** The dashboard never took it: it only named the run that failed, to be read. Nothing more is started for it. */
  notTaken?: true;
  /** Tells this ask from every other one. */
  fingerprint: string;
  /** The price it was quoted at. Retries can push the real cost higher. */
  maxCents: number | null;
  startedAt: string;
  finishedAt: string | null;
  /** A whole ad whose words weren't read to their end yet: the same command gets them, and makes nothing again. "started" once they have a run. */
  wordsOpen?: true | "started";
  pictures: SavedPicture[];
  /** The first number its files may take. None on an order from before a picture could have a number of its own. */
  numbersFrom?: number;
  /** How many numbers from there on are this order's, for one that gave every picture its number before it was sent. */
  places?: number;
  /** What an order of several kinds is sent as: each script's pictures, and each ad's swipes. */
  parts?: OrderPart[];
  /** Another command took it up before the dashboard had named it, and sends it too: one that is turned down leaves the record. */
  takenUp?: true;
  /** The picture this order changes, when no order in the folder made it: it was saved beside its versions. */
  from?: SavedPicture;
  /** The first version its pictures may take. */
  versionsFrom?: number;
  /** The file being written, noted first: a command that was killed in between leaves a picture its order still knows. */
  saving?: SavedPicture & { /** Saved beside its change, and no picture of the order. */ original?: true };
}
export interface OrderFolder {
  dir: string;
  /** The record's file name: order.json, or order-2.json in a folder that already holds one. */
  file: string;
  record: OrderRecord;
  /** The topmost folder this command had to make, to take away again when the order is refused. */
  made?: string;
}

const RECORD = /^order(-\d+)?\.json$/;
const digestOf = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const exists = (error: unknown) => (error as NodeJS.ErrnoException)?.code === "EEXIST";

/** Words as a file name in any language: "The $1,140 vet bill" is the-1-140-vet-bill. */
export function slug(words: string, fallback: string, max = 48): string {
  const all = words.normalize("NFC").toLowerCase().replace(/['’]/g, "").split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
  let text = "";
  for (const word of all) {
    if (text && text.length + 1 + word.length > max) break;
    text += (text ? "-" : "") + word;
  }
  return [...text].slice(0, max).join("") || fallback;
}

function day(now: number): string {
  const at = new Date(now), two = (n: number) => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

/** Does `work` while no other command in this workspace looks for its order or opens one, so two that start together are one order. */
export function openingAlone<T>(cwd: string, work: () => T): T {
  const root = findParentRoot(cwd);
  try {
    fs.accessSync(root, fs.constants.W_OK);
  } catch {
    return work();
  }
  return holding(root, work);
}

/** Makes the folder and writes the record. `out` is used as it is; without it, a new folder under `images/`. */
export function openFolder(cwd: string, out: string | undefined, record: OrderRecord, now: number): OrderFolder {
  if (out) {
    const dir = path.resolve(cwd, out);
    checkFolders(dir);
    return create(dir, fs.mkdirSync(dir, { recursive: true }), record);
  }
  const base = path.join(cwd, "images", `${day(now)}-${slug(record.name, "pictures")}`);
  checkFolders(path.dirname(base));
  for (let n = 1; ; n++) {
    const dir = n === 1 ? base : `${base}-${n}`;
    // Nothing made means the name is taken, by an earlier order or by one starting right now.
    const made = fs.existsSync(dir) ? undefined : fs.mkdirSync(dir, { recursive: true });
    if (made) return create(dir, made, record);
  }
}

const create = (dir: string, made: string | undefined, asked: OrderRecord): OrderFolder => holding(dir, () => {
  const record = { ...asked, numbersFrom: nextNumber(dir) };
  for (let n = 1; ; n++) {
    const file = n === 1 ? "order.json" : `order-${n}.json`;
    try {
      fs.writeFileSync(path.join(dir, file), text(record), { flag: "wx" });
      return { dir, file, record, made };
    } catch (error) {
      if (!exists(error)) throw error;
    }
  }
});

const text = (record: OrderRecord) => `${JSON.stringify(record, null, 2)}\n`;

/** Writes beside the name and moves it there whole: a cut never leaves half a file under a name that is known. */
function put(dir: string, file: string, content: string | Uint8Array): void {
  const part = path.join(dir, `.${file}.${randomUUID()}.part`);
  try {
    fs.writeFileSync(part, content, { flag: "wx" });
    fs.renameSync(part, path.join(dir, file));
  } catch (error) {
    fs.rmSync(part, { force: true });
    throw error;
  }
}

function write(folder: OrderFolder, record: OrderRecord): OrderFolder {
  put(folder.dir, folder.file, text(record));
  return { ...folder, record };
}

/** The order as it is on the disk now: another command may wait for it too. What a killed one left of a half written picture goes. */
function latest(folder: OrderFolder): OrderFolder {
  const raw = parsed(folder.dir, folder.file);
  if (raw?.requestId !== folder.record.requestId) return folder;
  const half = raw.saving ? names(folder.dir).filter((name) => name.startsWith(`.${raw.saving!.file}.`) && name.endsWith(".part")) : [];
  for (const name of half) fs.rmSync(path.join(folder.dir, name), { force: true });
  return { ...folder, record: settled(folder.dir, raw) };
}

/** Changes the record, and keeps what another command wrote in it meanwhile. */
export const saveRecord = (folder: OrderFolder, change: Partial<OrderRecord>): OrderFolder =>
  holding(folder.dir, () => { const now = latest(folder); return write(now, { ...now.record, ...change }); });

/** An order another command opened, for this one to go on with. One that isn't in yet says from here on that both send it. */
export const takeUp = (folder: OrderFolder): OrderFolder => folder.record.orderId ? folder : saveRecord(folder, { takenUp: true });

/** Takes away the record of an order that was refused, and the folders made for it while they are empty. */
export function discardFolder(folder: OrderFolder): void {
  fs.unlinkSync(path.join(folder.dir, folder.file));
  clearMade(folder);
}

function clearMade({ dir, made }: OrderFolder): void {
  try {
    for (let at = dir; made && at.startsWith(made); at = path.dirname(at)) fs.rmdirSync(at);
  } catch {
    // Something else is in there: it stays.
  }
}

/** The same for one that was turned down, unless another command took it up meanwhile: that one's try may be in. */
export function discardRefused(folder: OrderFolder): boolean {
  const alone = holding(folder.dir, () => {
    if (latest(folder).record.takenUp) return false;
    fs.unlinkSync(path.join(folder.dir, folder.file));
    return true;
  });
  if (alone) clearMade(folder);
  return alone;
}

export const numberOf = (file: string) => Number(/^(\d+)-/.exec(file)?.[1] ?? 0);
/** Every number that is some picture's, there or still to come. `apart` leaves out the ones an order keeps for itself. */
function takenIn(dir: string, apart?: OrderFolder): Set<number> {
  const orders = ordersIn(dir), kept = orders.filter(({ file }) => file !== apart?.file)
    .flatMap(({ record: { numbersFrom, places = 0 } }) => numbersFrom ? Array.from({ length: places }, (_, at) => numbersFrom + at) : []);
  return new Set([...names(dir).map(numberOf), ...orders.flatMap(({ record }) => record.pictures.map(({ file }) => numberOf(file))), ...kept]);
}
const nextNumber = (dir: string) => Math.max(0, ...takenIn(dir)) + 1;

/** A picture's place in its order, from 1, or the places its line has: then it takes the first one that is free. */
export type Place = number | { from: number; count: number };

/**
 * Saves one picture under its own number or the next one, never over a file that is there. `more` is what else its line
 * in the record says; `original` is a picture saved beside its change.
 */
export function savePicture(
  folder: OrderFolder, imageId: string, label: string | null, bytes: Uint8Array, place?: Place, more?: object, original?: true,
): OrderFolder {
  const type = sniffImageType(bytes);
  if (!type) throw Error("That wasn't a picture.");
  const idea = slug((label ?? "").replace(/^\s*C\d+\s*[:.–—-]\s*/i, ""), "picture"), { from, count } = typeof place === "object" ? place : { from: place ?? 0, count: place ? 1 : 0 };
  return holding(folder.dir, () => {
    const now = latest(folder), { numbersFrom, pictures } = now.record;
    if (pictures.some((picture) => picture.imageId === imageId)) return now;
    const taken = takenIn(now.dir, now);
    const own = numbersFrom ? Array.from({ length: count }, (_, at) => numbersFrom + from + at - 1).find((number) => !taken.has(number)) : undefined;
    return addFile(now, { file: `${String(own ?? nextNumber(now.dir)).padStart(2, "0")}-${idea}.${type.ext}`, imageId, label, ...more }, bytes, original);
  });
}

/** Writes a file and its line in the record, in a folder that is held. */
export function addFile(folder: OrderFolder, picture: SavedPicture, bytes: Uint8Array, original?: true): OrderFolder {
  if (entry(folder.dir, picture.file)) throw Error("That name is taken.");
  const { record } = write(folder, { ...folder.record, saving: { ...picture, size: bytes.length, digest: digestOf(bytes), ...(original ? { original } : {}) } });
  try {
    put(folder.dir, picture.file, bytes);
  } catch (error) {
    write(folder, folder.record);
    throw error;
  }
  return write(folder, settled(folder.dir, record));
}

/**
 * The file as it was saved, changed by the member, or gone: missing, or no whole picture any more. A file as big as the
 * one that was saved is taken for it, unless it is looked at `closely`. A record from before sizes were kept only tells
 * a missing file.
 */
export function fileNow(dir: string, { file, size, digest }: SavedPicture, closely = false): "same" | "changed" | "gone" {
  const now = entry(dir, file);
  if (!now?.isFile() || !now.size) return "gone";
  if (!digest || (!closely && now.size === size)) return "same";
  try {
    const bytes = fs.readFileSync(path.join(dir, file));
    return digestOf(bytes) === digest ? "same" : elementPhotoType(bytes) ? "changed" : "gone";
  } catch {
    return closely ? "gone" : "same";
  }
}

/** The order's pictures whose files are there. */
export const picturesThere = ({ dir, record }: OrderFolder): SavedPicture[] => record.pictures.filter((picture) => fileNow(dir, picture) !== "gone");

/** The ones of `wanted` that aren't. */
export function notInFolder<T extends { imageId: string }>(folder: OrderFolder, wanted: readonly T[]): T[] {
  const there = new Set(picturesThere(folder).map(({ imageId }) => imageId));
  return wanted.filter(({ imageId }) => !there.has(imageId));
}

/** Saves a picture again under the name it had, or null when the order never saved it. Every damaged file stays beside it. */
export function putBack(folder: OrderFolder, imageId: string, bytes: Uint8Array): OrderFolder | null {
  if (!folder.record.pictures.some((picture) => picture.imageId === imageId)) return null;
  if (!sniffImageType(bytes)) throw Error("That wasn't a picture.");
  return holding(folder.dir, () => {
    const now = saveRecord(folder, {}), picture = now.record.pictures.find((one) => one.imageId === imageId);
    if (!picture || fileNow(now.dir, picture) !== "gone") return now;
    if (entry(now.dir, picture.file)?.size) {
      let aside = `${picture.file}.damaged`;
      for (let n = 2; entry(now.dir, aside); n++) aside = `${picture.file}.damaged-${n}`;
      fs.renameSync(path.join(now.dir, picture.file), path.join(now.dir, aside));
    }
    put(now.dir, picture.file, bytes);
    return saveRecord(now, { pictures: now.record.pictures.map((one) => one === picture ? { ...one, size: bytes.length, digest: digestOf(bytes) } : one) });
  });
}

/** What is under a name here: a link is a link, not what it leads to. */
const entry = (dir: string, file: string) => fs.lstatSync(path.join(dir, file), { throwIfNoEntry: false });
/** With the picture it was saving when it was last written, if it got its name. */
function settled(dir: string, { saving, ...record }: OrderRecord): OrderRecord {
  if (!saving) return record;
  const { original, ...picture } = saving;
  return !entry(dir, picture.file) ? record : original ? { ...record, from: picture } : { ...record, pictures: [...record.pictures, picture] };
}

/** The names `savePicture` and picture-versions.ts give. */
const PICTURE = /^\d+-[\p{L}\p{M}\p{N}-]+\.(?:png|jpg|webp)$/u;
const ours = (picture: unknown): boolean => isRecord(picture) && typeof picture.file === "string" && PICTURE.test(picture.file);

/**
 * A record can be copied or edited, and a link can lead anywhere: a line that names any other file is left out, and a
 * record behind a link is none. So nothing outside the folder is read, sent or changed. A picture whose file is a link by
 * now keeps its line, so its number stays its own: `fileNow` never takes the link for the picture.
 */
function parsed(dir: string, file: string): OrderRecord | null {
  try {
    checkFolders(dir);
    if (!entry(dir, file)?.isFile()) return null;
    const record: unknown = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    if (!isRecord(record) || typeof record.requestId !== "string" || !Array.isArray(record.pictures) || typeof record.startedAt !== "string") return null;
    const { saving, from, ...rest } = record as unknown as OrderRecord;
    return { ...rest, pictures: rest.pictures.filter(ours), ...(ours(from) ? { from } : {}), ...(ours(saving) ? { saving } : {}) };
  } catch {
    return null;
  }
}
function readRecord(dir: string, file: string): OrderFolder | null {
  const record = parsed(dir, file);
  return record && { dir, file, record: settled(dir, record) };
}

const names = (dir: string) => { try { return fs.readdirSync(dir); } catch { return []; } };
/** Every order saved in one folder, any brand's. */
export const ordersIn = (dir: string) => names(dir).filter((name) => RECORD.test(name)).map((name) => readRecord(dir, name))
  .filter((folder): folder is OrderFolder => folder !== null);
export const isOf = (home: Home) => ({ record }: OrderFolder) =>
  (record.dashboard ?? home.dashboard) === home.dashboard && (record.workspaceId ?? home.workspaceId) === home.workspaceId;

/**
 * The other folders an order of this brand may have landed in, when the command runs in a workspace of several brands:
 * the top folder and every brand's. Which brand was picked here doesn't say whose key it is: the dashboard does.
 */
function nearby(cwd: string, brands = listBrandDirs(findParentRoot(cwd))): string[] {
  return [findParentRoot(cwd), ...brands.map(({ dir }) => dir)].filter((dir) => dir !== cwd);
}
const imagesOf = (dir: string) => path.join(dir, "images");
/** Whether `everyOrder` finds the orders in `dir` without being told of it. */
export const isLookedIn = (dir: string, cwd: string): boolean => [cwd, ...nearby(cwd)].some((root) => imagesOf(root) === path.dirname(dir));
/** Where an order of the brand that was picked would be, for a member: "images or test-wagmore/images". Every brand's folder when none was. */
export function lookedIn(cwd: string): string {
  const root = findParentRoot(cwd), brands = listBrandDirs(root), { slug } = resolveActiveBrand({ cwd, root }), own = brands.filter((brand) => brand.slug === slug);
  return new Intl.ListFormat("en", { type: "disjunction" }).format([cwd, ...nearby(cwd, own.length ? own : brands)].map((dir) => path.relative(cwd, imagesOf(dir)).split(path.sep).join("/")));
}

/**
 * This brand's orders of every kind saved here, newest first: every folder in `images/`, here and in the workspace's
 * other folders, and `out` when one was named. An order that doesn't say whose it is counts only here.
 */
export function everyOrder(cwd: string, out: string | undefined, home: Home): OrderFolder[] {
  const inside = (dir: string) => names(imagesOf(dir)).map((name) => path.join(imagesOf(dir), name));
  const here = [...new Set([...inside(cwd), ...(out ? [path.resolve(cwd, out)] : [])])];
  const others = nearby(cwd).flatMap(inside).filter((dir) => !here.includes(dir));
  return [...here.flatMap(ordersIn).filter(isOf(home)), ...others.flatMap(ordersIn).filter(({ record }) => record.workspaceId === home.workspaceId && record.dashboard === home.dashboard)]
    .sort((a, b) => b.record.startedAt.localeCompare(a.record.startedAt));
}

/** The same, for one kind of order. */
export const savedOrders = (cwd: string, out: string | undefined, home: Home, kind?: string): OrderFolder[] =>
  everyOrder(cwd, out, home).filter(({ record }) => record.kind === kind);

const real = (dir: string) => { try { return fs.realpathSync(dir); } catch { return dir; } };
/** Said when an order lives in another folder than the one a member named for it. */
export const elsewhere = ({ dir }: OrderFolder, cwd: string, out: string | undefined): string | null =>
  out === undefined || real(path.resolve(cwd, out)) === real(dir) ? null : `This order was started in another folder, so its pictures are in ${dir}, not in ${out}.`;

/** A folder a member named, as an order remembers it: "picks" for "./picks/" and for its whole address too, from every folder of the workspace. */
export const folderMark = (cwd: string, out: string | undefined): string | undefined =>
  out === undefined ? undefined : path.relative(findParentRoot(cwd), path.resolve(cwd, out)).split(path.sep).join("/") || ".";

/** Whether an order's folder can be made there, or is there and can be written in: looked at before the order is sent. */
export function canOpen(cwd: string, out = "images"): boolean {
  let at = path.resolve(cwd, out);
  try {
    checkFolders(at);
    while (!fs.existsSync(at)) {
      // A drive that isn't there has nothing above it.
      if (path.dirname(at) === at) return false;
      at = path.dirname(at);
    }
    fs.accessSync(at, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/** Whether the folder a member named holds an order of another brand, or of another dashboard. */
export const holdsAnother = (cwd: string, out: string | undefined, home: Home): boolean =>
  out !== undefined && !ordersIn(path.resolve(cwd, out)).every(isOf(home));
