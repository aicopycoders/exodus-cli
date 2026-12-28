// A picture a member named, as an id in their Library. One from outside (a file, a link) is checked by its first bytes
// here, uploaded, and saved there first; the same bytes twice are the same picture.
import path from "node:path";
import type { ApiResponse } from "./client.js";
import { olderDashboard, refusal } from "./image-order-wait.js";
import { BRAND_IMAGE_MAX_BYTES, sniffImageType } from "./image-sniff.js";
import { MemberFileError } from "./member-file.js";
import { isRecord, postOnce } from "./post-and-wait.js";
import { requireLocalPath } from "./read-bytes.js";
import type { SwipeAdDeps } from "./swipe-door.js";
import { isError, whyNot } from "./text-flag.js";
import type { Which } from "./which-picture.js";

export const PICTURES_PATH = "/api/v2/image/pictures";
export const PICTURE_UPLOAD_PATH = "/api/v2/image/pictures/upload-url";
/** Everything a picture order needs, and a member's own files, held to one brand. */
export type PictureDeps = SwipeAdDeps;

interface Picture { bytes: Uint8Array; mime: string }
/** An upload the dashboard can use once: the receipt ties it to the brand it was made for. */
export interface Upload { storageId: string; receiptId: string }

const OLDER = "This dashboard can't take a picture from the command line yet. Change it on the dashboard for now.";
const AD_LIBRARY = /^https?:\/\/(?:[\w-]+\.)*facebook\.com\/ads\/library\b/i;

function sized(bytes: Uint8Array, name: string): Picture | { error: string } {
  const type = sniffImageType(bytes);
  if (!type) return { error: `${name} isn't a picture (.png, .jpg or .webp).` };
  const megabytes = bytes.byteLength / 1024 / 1024;
  return bytes.byteLength > BRAND_IMAGE_MAX_BYTES ? { error: `${name} is ${megabytes.toFixed(1)} MB. The most is 15 MB.` } : { bytes, mime: type.mime };
}

/** A file's bytes when it is a picture: by what is in it, not by its name. Nothing is sent. */
export function pictureFile(file: string, on: Pick<PictureDeps, "readBytes">): Picture | { error: string } {
  try {
    return sized(on.readBytes(requireLocalPath(file)), path.basename(file));
  } catch (error) {
    const missing = error instanceof MemberFileError && error.reason === "missing";
    return { error: missing ? `There's no file ${file} here.` : `Can't read ${file}${whyNot(error) || "."}` };
  }
}

async function pictureBehind(url: string, on: Pick<PictureDeps, "download">): Promise<Picture | { error: string }> {
  try {
    const bytes = await on.download(url);
    return sniffImageType(bytes) ? sized(bytes, "That picture") : { error: "That link opens a page, not a picture. Save the picture to a file and use the file." };
  } catch {
    return { error: "The picture behind that link didn't download. Save it to a file and use the file." };
  }
}

const said = (res: ApiResponse<unknown>) => ({ error: olderDashboard(res) ? OLDER : refusal(res) });

export async function uploadPicture({ bytes, mime }: Picture, on: PictureDeps): Promise<Upload | { error: string }> {
  const res = await postOnce(on, PICTURE_UPLOAD_PATH, {});
  if (!res.ok || !isRecord(res.data) || typeof res.data.uploadUrl !== "string" || typeof res.data.receiptId !== "string") return said(res);
  try {
    return { storageId: await on.upload(res.data.uploadUrl, bytes, mime), receiptId: res.data.receiptId };
  } catch {
    return { error: "The picture didn't upload. Try again in a minute." };
  }
}

/** What only the dashboard can find: an id, or the link of an ad. */
const byName = (which: Which) => which.kind === "id" ? which.imageId : which.kind === "link" && AD_LIBRARY.test(which.url) ? which.url : null;

/** Why there is no picture or ad `named`, before a price is said. Nothing is copied. */
export async function notThere(named: string, on: Pick<PictureDeps, "post" | "sleep">): Promise<{ error: string } | null> {
  const res = await postOnce(on, PICTURES_PATH, { picture: named, look: true });
  return res.ok ? null : said(res);
}

/** The same of the first one that isn't there. A file, and a picture an order saved, were found on this computer. */
export async function firstMissing(pictures: readonly Which[], on: PictureDeps): Promise<{ error: string } | null> {
  for (const named of new Set(pictures.map(byName))) {
    const missing = named === null ? null : await notThere(named, on);
    if (missing) return missing;
  }
  return null;
}

/** The Library id of `which`. `on` is held to one brand; a picture of another brand is refused by the dashboard. */
export async function libraryPicture(which: Which, on: PictureDeps): Promise<{ imageId: string } | { error: string }> {
  if (which.kind === "saved") return { imageId: which.imageId };
  let ask: Record<string, unknown> = { picture: byName(which) };
  if (which.kind === "file" || (which.kind === "link" && ask.picture === null)) {
    const picture = which.kind === "file" ? pictureFile(which.file, on) : await pictureBehind(which.url, on);
    if (isError(picture)) return picture;
    const upload = await uploadPicture(picture, on);
    if (isError(upload)) return upload;
    ask = { ...upload, title: path.parse(which.kind === "file" ? which.file : decoded(which.url)).name.slice(0, 120) || "picture" };
  }
  const res = await postOnce(on, PICTURES_PATH, ask);
  return res.ok && isRecord(res.data) && typeof res.data.imageId === "string" ? { imageId: res.data.imageId } : said(res);
}

function decoded(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname);
  } catch {
    return "";
  }
}
