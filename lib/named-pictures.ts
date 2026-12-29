// The pictures and drawings one command names, found and looked at before anything is sent, and then in the Library.
import { createHash } from "node:crypto";
import { everyOrder, numberOf, type Home, type OrderRecord } from "./image-order-folder.js";
import { imageSizeFromBytes, type ImageSize } from "./image-size.js";
import { libraryPicture, pictureFile, uploadPicture, type PictureDeps, type Upload } from "./library-picture.js";
import type { AddedKind } from "./picture-change.js";
import type { AddedPicture } from "./picture-ask.js";
import { picturesOf } from "./picture-versions.js";
import { isRecord } from "./post-and-wait.js";
import { isError } from "./text-flag.js";
import { whichPicture, type Which } from "./which-picture.js";

export interface Named {
  /** Changed, or made like. */
  sources: Which[];
  added: { which: Which; as?: AddedKind }[];
  /** How big the first one is, when only this computer has it. */
  size?: ImageSize;
  /** A file with something drawn on it. */
  drawn?: { bytes: Uint8Array; mime: string };
  /** The same pictures and the same drawing, whatever their files are called. */
  mark: string;
}

const hashOf = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** Which picture each word means, every file checked by its first bytes. Reads only the disk. `without`: an order whose pictures don't count. */
export function namePictures(
  { pictures, added, drawn }: { pictures: string[]; added: AddedPicture[]; drawn?: string }, home: Home, on: PictureDeps, without?: string,
): Named | { error: string } {
  const seen: string[] = [];
  let size: ImageSize | null = null;
  const find = (typed: string): Which | { error: string } => {
    const which = whichPicture(typed, home, { cwd: on.cwd, without });
    if (isError(which)) return which;
    const file = which.kind === "file" ? pictureFile(which.file, on) : undefined;
    if (isError(file)) return file;
    if (file && !seen.length) size = imageSizeFromBytes(file.bytes);
    seen.push(file ? hashOf(file.bytes) : which.kind === "link" ? which.url : which.kind === "file" ? which.file
      // Whichever version is the newest: the same words are the same order, also once another change made a newer one.
      : which.kind === "saved" && which.newest ? `${which.dir}/${numberOf(which.file)}` : which.imageId);
    return which;
  };
  const sources: Which[] = [], extra: Named["added"] = [];
  for (const typed of pictures) {
    const which = find(typed);
    if (isError(which)) return which;
    sources.push(which);
  }
  for (const { picture, as } of added) {
    const which = find(picture);
    if (isError(which)) return which;
    extra.push({ which, ...(as ? { as } : {}) });
  }
  const file = drawn ? pictureFile(drawn, on) : undefined;
  if (isError(file)) return file;
  return { sources, added: extra, ...(size && pictures.length ? { size } : {}), ...(file ? { drawn: file } : {}), mark: hashOf(new TextEncoder().encode(JSON.stringify([seen, file ? hashOf(file.bytes) : null]))) };
}

/** What a price is asked with: how many pictures go in and how big the one to change is, so one that isn't there yet has no id of its own. */
export const NOT_SENT = "not-sent-yet";
const idOf = (which: Which) => which.kind === "saved" || which.kind === "id" ? which.imageId : undefined;

export interface Sent {
  /** Absent for a price, when one of them isn't in the Library yet. */
  imageIds?: string[];
  added: { imageId: string; as?: AddedKind }[];
  /** For a price: how big the picture is that isn't in the Library yet. */
  size?: ImageSize;
  drawn?: Upload;
}
export function forPrice({ sources, added, size, drawn }: Named): Sent {
  const ids = sources.map(idOf).filter((id) => id !== undefined);
  return {
    ...(ids.length === sources.length ? { imageIds: ids } : {}), added: added.map(({ which, as }) => ({ imageId: idOf(which) ?? NOT_SENT, ...(as ? { as } : {}) })),
    ...(size ? { size } : {}), ...(drawn ? { drawn: { storageId: NOT_SENT, receiptId: NOT_SENT } } : {}),
  };
}

/** Everything in the Library, the drawing uploaded. One after the other: each is a paid order's one input. */
export async function sendPictures({ sources, added, drawn }: Named, on: PictureDeps): Promise<Sent & { imageIds: string[] } | { error: string }> {
  const imageIds: string[] = [], extra: Sent["added"] = [];
  for (const which of sources) {
    const kept = await libraryPicture(which, on);
    if (isError(kept)) return kept;
    imageIds.push(kept.imageId);
  }
  for (const { which, as } of added) {
    const kept = await libraryPicture(which, on);
    if (isError(kept)) return kept;
    extra.push({ imageId: kept.imageId, ...(as ? { as } : {}) });
  }
  const upload = drawn ? await uploadPicture(drawn, on) : undefined;
  return isError(upload) ? upload : { imageIds, added: extra, ...(upload ? { drawn: upload } : {}) };
}

/** What an order went out with, for sending it again: one of its numbers may mean a newer picture by now. */
export function sentBefore({ asked: { imageId, imageIds, added, mark, sketch } }: OrderRecord): Partial<Sent> {
  const ids = typeof imageId === "string" ? [imageId] : imageIds, drawn = mark ?? sketch;
  return {
    ...(Array.isArray(ids) ? { imageIds: ids as string[] } : {}), ...(Array.isArray(added) ? { added: added as Sent["added"] } : {}),
    ...(isRecord(drawn) ? { drawn: drawn as unknown as Upload } : {}),
  };
}

/** The folder here that already holds this picture, so its next version lands beside it. */
export const folderOf = (imageId: string | undefined, home: Home, cwd: string): string | undefined =>
  picturesOf(everyOrder(cwd, undefined, home)).find((picture) => picture.imageId === imageId)?.dir;
