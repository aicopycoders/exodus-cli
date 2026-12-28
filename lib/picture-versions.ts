// A changed picture keeps its number: 07-dog-bowl.png becomes 07-dog-bowl-v2.png beside it, then -v3. Nothing is ever
// written over. A picture no order here made is saved first, as the start of its own row.
import fs from "node:fs";
import path from "node:path";
import { holding } from "./folder-lock.js";
import { addFile, everyOrder, numberOf, ordersIn, savePicture, saveRecord, type Home, type OrderFolder, type SavedPicture } from "./image-order-folder.js";
import type { ImageOrderDeps, OrderPicture } from "./image-order-wait.js";
import { sniffImageType } from "./image-sniff.js";

export const versionNumber = ({ version }: SavedPicture) => version ?? 1;

/** Every picture of these orders, with the originals that were saved beside a change. */
export const picturesOf = (orders: readonly OrderFolder[]): (SavedPicture & { dir: string })[] =>
  orders.flatMap(({ dir, record }) => [...(record.from ? [record.from] : []), ...record.pictures].map((picture) => ({ ...picture, dir })));

/** The number's own words, without its version: 07-dog-bowl. */
function stem(picture: SavedPicture): string {
  const name = path.parse(picture.file).name;
  return picture.version ? name.replace(/-v\d+$/, "") : name;
}

/** Saves `picture` as the next version of the one it was made from. `place` keeps several in the order they were asked for. */
export async function saveVersion(start: OrderFolder, picture: OrderPicture, bytes: Uint8Array, on: Pick<ImageOrderDeps, "download" | "cwd">): Promise<OrderFolder> {
  const { imageId, label, versionOf: source, place = 1 } = picture;
  if (!source) return savePicture(start, imageId, label, bytes, picture.place);
  const type = sniffImageType(bytes);
  if (!type) throw Error("That wasn't a picture.");
  const inFolder = () => picturesOf(ordersIn(start.dir)).find((one) => one.imageId === source.imageId);
  const original = inFolder() ? null : await on.download(source.url);
  // Its name here beats the Library's: "L3: Breakfast in the kitchen", and not "SW-L3-v1".
  const named = original && picturesOf(everyOrder(on.cwd, undefined, start.record as Home)).find((one) => one.imageId === source.imageId);
  return holding(start.dir, () => {
    const folder = inFolder() || !original ? saveRecord(start, {})
      : savePicture(start, source.imageId, named ? stem(named).replace(/^\d+-/, "") : source.label, original, undefined, undefined, true);
    const row = picturesOf(ordersIn(folder.dir)), { pictures } = folder.record, from = row.find((one) => one.imageId === source.imageId)!;
    if (pictures.some((one) => one.imageId === imageId)) return folder;
    const same = row.filter(({ file }) => numberOf(file) === numberOf(from.file)), taken = same.map(versionNumber);
    // Another order that waits for the same pictures may have saved it a moment ago.
    const saved = same.find((one) => one.imageId === imageId);
    if (saved) return saveRecord(folder, { pictures: [...pictures, { file: saved.file, imageId, label, version: versionNumber(saved), size: saved.size, digest: saved.digest }] });
    const versionsFrom = folder.record.versionsFrom ?? Math.max(...taken) + 1, fileOf = (version: number) => `${stem(from)}-v${version}.${type.ext}`;
    let version = versionsFrom + place - 1;
    while (taken.includes(version) || fs.lstatSync(path.join(folder.dir, fileOf(version)), { throwIfNoEntry: false })) version++;
    return addFile(saveRecord(folder, { versionsFrom }), { file: fileOf(version), imageId, label, version }, bytes);
  });
}
