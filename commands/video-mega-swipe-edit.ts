/**
 * `exodus video mega-swipe pull` and `upload`: Claude Code edits the film of a swipe on the member's computer. Both are free.
 *
 * - `pull` saves the parts of the film in one folder. `edit.json` says what each file is, and is written new each time.
 *   A clip's file has a part of its content's name, so nothing else in the folder is overwritten.
 * - `upload` plays the whole film first and sends nothing that is broken. The server only reads the start of the file.
 *   The editing skill saves beside a film what it was made from (`film-1.cut.json`), so an old film never passes as a new one.
 */
import { createHash } from "node:crypto";
import path from "node:path";
import type { ApiResponse } from "../lib/client.js";
import { ffmpegLine, type Ffmpeg } from "../lib/ffmpeg.js";
import { FILM_HEAD_BYTES, FILM_TOO_LARGE, filmFacts, MOST_FILM_BYTES } from "../lib/mp4-facts.js";
import { outsideLine } from "../lib/outside-text.js";
import { requireLocalPath } from "../lib/read-bytes.js";
import type { FlowResult, VideoDeps } from "./video-job-deps.js";
import { shellWord } from "./video-job-ad.js";
import { one, type Parsed } from "./video-job-edit.js";
import { isRecord, safeNonEmpty } from "./video-job-upload.js";
import type { Tools } from "./video-mega-swipe-film.js";
import { COMMAND, commandOf, safeName, type SwipeView } from "./video-mega-swipe-show.js";
import type { SwipeScope } from "./video-mega-swipe-wait.js";

export const EDIT_FILE_USAGE = `  exodus video mega-swipe pull
    Saves the clips, their ad, the product's picture and edit.json in one folder, so that Claude can edit the film on this computer. Free.
  exodus video mega-swipe upload --file <film.mp4>
    Checks the film that Claude edited, and saves it as the next version of Edit. Free. An MP4 of 1 to 180 seconds, up to 100 MB.`;
export const EDIT_FILE_FLAGS = { pull: [], upload: ["file"] } as const;

type Deps = Pick<VideoDeps, "get" | "post" | "readFile" | "readFileBytes" | "statFile" | "uploadBytes" | "downloadToFile" | "mkdirp" | "writeFile"> & SwipeScope & {
  outputDir: (slug?: string) => string;
  findFfmpeg: () => Ffmpeg;
  decodeFault: (program: string, film: string) => string | null;
};

/** What the server answers (`EditParts` in `convex/megaSwipeEdit.ts`). The rest goes to `edit.json` as it came. */
interface Parts {
  swipeId: string;
  clipsId: string;
  theirAd: { url: string | null; seconds: number | null };
  script: object;
  clips: { id: string; url: string; sha256: string }[];
  product: { name: string; url: string | null; mime: string | null };
  film: object | null;
}

const folderOf = (deps: Deps, swipeId: string): string => path.join(deps.outputDir(deps.brand?.activeBrandOverride), "swipes", safeName(swipeId), "edit");
/** A path as cmd, PowerShell and zsh all read it: Windows takes `/` too, and double quotes hold a space and an apostrophe. */
export function pathWord(file: string, windows: boolean = path.sep === "\\"): string {
  const plain = windows ? file.replaceAll("\\", "/") : file;
  const word = shellWord(plain);
  return word === plain || (!windows && /["$`\\!]/.test(plain)) ? word : `"${plain}"`;
}
const PICTURES: Readonly<Record<string, string>> = { "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };

export async function pullEdit(p: Parsed, deps: Deps, { url, named, answer, refused }: Pick<Tools<Deps>, "url" | "named" | "answer" | "refused">): Promise<FlowResult> {
  const res = await deps.get(url("/pull", named(p)));
  if (!res.ok) return refused(p, res);
  const { swipeId, clipsId, theirAd: { url: adUrl, ...theirAd }, script, clips, product, film } = res.data as Parts;
  const folder = folderOf(deps, swipeId);
  const files: { from: string; name: string }[] = [];
  /** The name of a file in the folder, or null for one that Exodus does not have any more. */
  const file = (from: string | null, name: string): string | null => (from ? (files.push({ from, name }), name) : null);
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
    // A download is renamed to its place when it is whole, so a file that is there is whole.
    if (deps.statFile(to)) continue;
    try {
      await deps.downloadToFile(from, to);
    } catch {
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
const causeOf = (sent: { status: number; body?: string }): string => `${sent.status} ${outsideLine(sent.body ?? "", 200)}`.trim();

/** The film's place in the store. One more try with the same link, and then the real cause. */
async function send(deps: Deps, to: string, bytes: Uint8Array): Promise<{ storageId: string } | { cause: string }> {
  let cause = "";
  for (let tries = 0; tries < 2; tries++) {
    try {
      const sent = await deps.uploadBytes(to, "video/mp4", bytes);
      if (sent.ok && sent.storageId) return { storageId: sent.storageId };
      cause = causeOf(sent);
    } catch (error) {
      cause = outsideLine((error as Error).message, 200);
    }
  }
  return { cause };
}

interface MadeFrom { swipeId: string; clipsId: string }
const ID = /^[\w-]+$/;
/** The swipe and the clips that a file names: `edit.json` of the last pull, or the record beside a film. */
function madeFrom(deps: Deps, file: string): MadeFrom | null {
  try {
    const read = JSON.parse(deps.readFile(file)) as unknown;
    const [swipeId, clipsId] = isRecord(read) ? [safeNonEmpty(read.swipeId), safeNonEmpty(read.clipsId)] : [];
    return swipeId && clipsId && ID.test(swipeId) ? { swipeId, clipsId } : null;
  } catch {
    return null;
  }
}

/** The film's bytes, or why it is not one that can be sent. */
function filmIn(deps: Deps, file: string): { bytes: Uint8Array } | { fault: string } {
  let bytes: Uint8Array;
  try {
    const size = deps.statFile(requireLocalPath(file))?.size;
    if (size === undefined) return { fault: "--file is not a file on this computer." };
    if (size > MOST_FILM_BYTES) return { fault: FILM_TOO_LARGE };
    bytes = deps.readFileBytes(file);
  } catch {
    return { fault: "--file could not be read. Choose the film on this computer." };
  }
  const facts = filmFacts(bytes.subarray(0, FILM_HEAD_BYTES), bytes.length);
  return "fault" in facts ? facts : { bytes };
}

export async function uploadEdit(p: Parsed, deps: Deps, { path: route, url, named, bad, answer, refused }: Pick<Tools<Deps>, "path" | "url" | "named" | "bad" | "answer" | "refused">): Promise<FlowResult> {
  const file = one(p, "file");
  if (!file) return bad(`${COMMAND} upload needs --file <film.mp4>: the film that was edited.`);
  const no = (why: string): FlowResult => answer(p, 1, [why], { error: why });
  const film = filmIn(deps, file);
  if ("fault" in film) return no(`${film.fault} ${NOT_SENT}`);
  let { swipeId } = named(p);
  if (swipeId && !ID.test(swipeId)) return bad("--swipe is not the id of a swipe.");
  const record = madeFrom(deps, file.replace(/\.\w+$/, ".cut.json"));
  // A film of another editor can lie in the folder of a pull, or in `out` there.
  const near = record ? undefined : [".", ".."].map((up) => path.join(path.dirname(file), up, "edit.json")).find((at) => madeFrom(deps, at));
  const place = record ?? (near ? madeFrom(deps, near) : null);
  if (place && swipeId && place.swipeId !== swipeId) return no(`This film was made for swipe ${place.swipeId}, not for ${swipeId}. ${NOT_SENT}`);
  swipeId ??= place?.swipeId;
  if (!swipeId) {
    const res = await deps.get(url("", {}));
    if (!res.ok) return refused(p, res);
    ({ swipeId } = (res.data as { view: SwipeView }).view);
  }
  const pulled = near ?? path.join(folderOf(deps, swipeId), "edit.json");
  const clipsId = (place ?? madeFrom(deps, pulled))?.clipsId;
  if (!clipsId) return no(`The parts of this swipe are not on this computer. ${NOT_SENT} Get them first: ${commandOf("pull", { swipeId })}`);
  if (!record && (deps.statFile(file)?.mtimeMs ?? 0) < (deps.statFile(pulled)?.mtimeMs ?? 0)) {
    return no(`This film is older than the last pull, and nothing beside it says which clips it was made from. ${NOT_SENT} Make the film again from the clips that are here now, and send that one.`);
  }
  const ffmpeg = deps.findFfmpeg();
  // To play a film any FFmpeg will do.
  const player = ffmpeg.path ?? ffmpeg.decoder;
  if (!player) return no(`${ffmpegLine(ffmpeg)} ${NOT_SENT}`);
  const broken = deps.decodeFault(player, file);
  if (broken) return no(`This film does not play to its end: ${broken}. ${NOT_SENT} Make the film again.`);

  const given = await deps.post(`${route}/upload-url`, {});
  if (!given.ok) return refused(p, given);
  const to = isRecord(given.data) ? { url: safeNonEmpty(given.data.url), receiptId: safeNonEmpty(given.data.receiptId) } : null;
  if (!to?.url || !to.receiptId) return no(`Exodus gave no place for the film. ${NOT_SENT} Run the same command again.`);
  const sent = await send(deps, to.url, film.bytes);
  if ("cause" in sent) return no(`The film could not be uploaded: ${sent.cause}. Nothing changed. Run the same command again.`);
  // The server takes a stored file only from someone who has its bytes.
  const body = { swipeId, clipsId, storageId: sent.storageId, receiptId: to.receiptId, sha256: createHash("sha256").update(film.bytes).digest("hex") };
  const land = (): Promise<ApiResponse<unknown>> => deps.post(`${route}/edit-file`, body);
  let res = await land();
  // The same file is one version, also when only the answer was lost.
  if (!res.ok && (res.status === 0 || res.status >= 500)) res = await land();
  if (!res.ok) return refused(p, res);
  const { version, seconds } = res.data as { version: number; seconds: number };
  const command = commandOf("show edit", { swipeId });
  const guess = record ? [] : [`This film does not say what it was made from, so it goes to swipe ${swipeId}, with the clips of the last pull.`];
  return answer(p, 0, [...guess, `The film is saved as version ${version} of Edit, ${seconds.toFixed(1)} s long.`, `See it: ${command}`], { swipeId, version, seconds, command });
}
