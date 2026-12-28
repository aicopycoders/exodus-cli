// Which picture a member means: its number in an order ("7", "7-v2", "<folder>/7"), a file, an id or a link. Reads only
// the disk; getting a picture into the Library is library-picture.ts.
import fs from "node:fs";
import path from "node:path";
import { everyOrder, fileNow, isOf, lookedIn, numberOf, ordersIn, type Home, type OrderFolder } from "./image-order-folder.js";
import { outsideLine } from "./outside-text.js";
import { picturesOf, versionNumber } from "./picture-versions.js";
import { isLocalPath } from "./read-bytes.js";

export type Which =
  /** A picture an order saved. `newest`: it was asked for by its number alone, so a newer version takes its place. */
  | { kind: "saved"; imageId: string; dir: string; file: string; newest?: true }
  /** An id of any kind: the dashboard knows whether it is a Library picture, a swipe-library ad or a Top ad. */
  | { kind: "id"; imageId: string }
  /** Any other file on this computer, by its full path. `changed`: an order saved it, and the member has changed it since. */
  | { kind: "file"; file: string; changed?: true }
  | { kind: "link"; url: string };

const NUMBER = /^#?0*(\d{1,3})(?:-v(\d{1,2}))?$/i;
const ID = /^(?=.*\d)[a-z0-9]{8,64}$|^[a-z0-9]{20,64}$/i;
const EXAMPLES = "Give its number in the order (7), a file, an id or a link.";
type Kept = ReturnType<typeof picturesOf>[number];

/** Where to look. `without`: the request id of an order whose pictures don't count. */
interface Where { cwd: string; without?: string }
const counted = ({ without }: Where) => (order: OrderFolder) => order.record.requestId !== without && picturesOf([order]).length > 0;
const from = (cwd: string, dir: string) => (path.relative(cwd, dir) || ".").split(path.sep).join("/");
/**
 * A picture the member retouched in its place is that file now, and not the one in the Library. One whose file can't be
 * used is refused: its number is still its own, so it never stands for another picture.
 */
function saved(picture: Kept, cwd: string, newest?: true): Which | { error: string } {
  const { imageId, dir, file } = picture, now = fileNow(dir, picture, true);
  if (now === "changed") return { kind: "file", file: path.join(dir, file), changed: true };
  if (now === "same") return { kind: "saved", imageId, dir, file, ...(newest ? { newest } : {}) };
  return { error: `Picture ${numberOf(file)} can't be used: ${from(cwd, path.join(dir, file))} is missing, damaged or a link. Get the order's pictures again to put it back, or give its id: ${imageId}.` };
}
const numbersIn = (pictures: readonly Kept[]) => [...new Set(pictures.map(({ file }) => numberOf(file)))].sort((a, b) => a - b);

/** Picture `number` of one folder: the version asked for, or the newest. */
function numbered(orders: readonly OrderFolder[], number: number, version: string | undefined, cwd: string): Which | { error: string } {
  const all = picturesOf(orders), where = from(cwd, orders[0].dir);
  const row = all.filter(({ file }) => numberOf(file) === number).sort((a, b) => versionNumber(b) - versionNumber(a));
  if (!row.length) {
    const has = numbersIn(all);
    return { error: `${where} has no picture ${number} (it has ${has.length > 1 ? `${has[0]} to ${has.at(-1)}` : has[0]}).` };
  }
  const one = version ? row.find((picture) => versionNumber(picture) === Number(version)) : row[0];
  return one ? saved(one, cwd, version ? undefined : true) : { error: `Picture ${number} in ${where} has no -v${Number(version)}. The newest is ${row[0].file}.` };
}

/** A bare number is one of the newest order's. A number it doesn't have is never taken from an older one: that is said instead. */
function ofNewest(number: number, version: string | undefined, home: Home, where: Where): Which | { error: string } {
  const { cwd } = where, orders = everyOrder(cwd, undefined, home).filter(counted(where));
  if (!orders.length) return { error: `No pictures of this brand are saved in ${lookedIn(cwd)} yet, so there's no picture ${number} to take. Give its file, its id or a link.` };
  const { dir } = orders[0], here = orders.filter((order) => order.dir === dir), found = numbered(here, number, version, cwd);
  if (!("error" in found) || version || numbersIn(picturesOf(here)).includes(number)) return found;
  const older = orders.find((order) => order.dir !== dir && numbersIn(picturesOf([order])).includes(number));
  if (!older) return found;
  const there = from(cwd, older.dir);
  return { error: `${found.error} ${there} has one: use ${there}/${number}.` };
}

function onDisk(words: string, home: Home, where: Where): Which | { error: string } | null {
  const { cwd } = where, file = path.resolve(cwd, words), stat = fs.statSync(file, { throwIfNoEntry: false });
  const mine = (dir: string) => ordersIn(dir).filter(isOf(home)).filter(counted(where));
  if (stat?.isDirectory()) {
    const [first] = numbersIn(picturesOf(mine(file)));
    return { error: `${words} is a folder. ${first ? `Add the picture's number, like ${from(cwd, file)}/${first}.` : "Give one picture in it."}` };
  }
  const dir = path.dirname(file), name = path.basename(file);
  if (stat) {
    const kept = picturesOf(mine(dir)).find((picture) => picture.file === name);
    return kept ? saved(kept, cwd) : { kind: "file", file };
  }
  const number = NUMBER.exec(name), orders = number && /[\\/]/.test(words) ? mine(dir) : [];
  return orders.length ? numbered(orders, Number(number![1]), number![2], cwd) : null;
}

/** The picture `typed` names, or a whole sentence for the member. */
export function whichPicture(typed: string, home: Home, where: Where): Which | { error: string } {
  const words = typed.trim();
  if (!words) return { error: `Which picture? ${EXAMPLES}` };
  if (/^https?:\/\//i.test(words)) {
    return words.startsWith(`${home.dashboard}/`)
      ? { error: "That link opens a page on the dashboard, not one picture. Give the picture's number, its id or its file." }
      : { kind: "link", url: words };
  }
  const number = NUMBER.exec(words);
  if (number) return ofNewest(Number(number[1]), number[2], home, where);
  if (!isLocalPath(words)) return { error: `Give the picture as a file on this computer, like photo.png, and not as a ${words.split(":")[0]}: link.` };
  const found = onDisk(words, home, where);
  if (found) return found;
  if (ID.test(words)) return { kind: "id", imageId: words };
  const shown = outsideLine(words, 120);
  return { error: /[\\/]|\.\w{2,5}$/.test(words) ? `There's no file ${shown} here.` : `"${shown}" doesn't name a picture. ${EXAMPLES}` };
}

/** Said when the member gave no file or id of their own, so a picture they didn't mean shows before it's paid for. */
export const takenLine = (which: Which, cwd: string, as = "Picture"): string | null =>
  which.kind === "saved" ? `${as}: ${from(cwd, path.join(which.dir, which.file))}`
    : which.kind === "file" && which.changed ? `${as}: ${from(cwd, which.file)}, as you changed it` : null;
