// The facts of a finished film, read from the first bytes of its MP4. The server reads them before it takes a film from a
// member, and the CLI before it sends one. Nothing is decoded. The member controls every byte, so each size in the file
// is checked against the bytes that are there, and against the size of the whole file.

/** A film can be this large. The upload of a file must end in 2 minutes, so a slow line sends much less. */
export const MOST_FILM_BYTES = 100_000_000;
/** How much of the film is read. The index of 3 minutes is some hundred thousand bytes. */
export const FILM_HEAD_BYTES = 1_000_000;
const SECONDS = { least: 1, most: 180, swipe: 360 };
const SIDE = { least: 240, most: 2160 };

export interface FilmFacts { seconds: number; width: number; height: number }
export type FilmRead = FilmFacts | { fault: string };

export const FILM_TOO_LARGE = "This film is over 100 MB. Make a smaller MP4.";
const NOT_MP4 = "This file is not an MP4 film that we can read.";
const INDEX_LAST = "The index of this MP4 is not at its start. Make it again with FFmpeg's -movflags +faststart.";
const CUT_SHORT = "This MP4 is not whole. Make the film again.";
const NOT_H264 = "The film needs one H.264 picture track, and no other one.";
const BAD_SIDES = `Each side of the film must be ${SIDE.least} to ${SIDE.most} pixels.`;

class Fault extends Error {}
const stop = (why: string): never => { throw new Fault(why); };

/** A part of the file: where its content starts and where it ends. */
interface Box { type: string; at: number; end: number }

/** The box that starts at `at`. Its end can be past the bytes that are here, and never past `limit`. */
function boxAt(view: DataView, at: number, limit: number): Box {
  if (at + 8 > Math.min(limit, view.byteLength)) stop(CUT_SHORT);
  const type = String.fromCharCode(...[4, 5, 6, 7].map((i) => view.getUint8(at + i)));
  const short = view.getUint32(at);
  if (short === 1 && at + 16 > Math.min(limit, view.byteLength)) stop(CUT_SHORT);
  const head = short === 1 ? 16 : 8;
  const size = short === 1 ? Number(view.getBigUint64(at + 8)) : short === 0 ? limit - at : short;
  if (size < head || at + size > limit) stop(CUT_SHORT);
  return { type, at: at + head, end: at + size };
}

/** The boxes inside a box. All of it must be here. */
function inside(view: DataView, { at, end }: Pick<Box, "at" | "end">): Box[] {
  if (end > view.byteLength) stop(CUT_SHORT);
  const boxes: Box[] = [];
  for (let next = at; next < end; next = boxes.at(-1)!.end) boxes.push(boxAt(view, next, end));
  return boxes;
}
function one(view: DataView, box: Box, ...path: string[]): Box {
  return path.reduce((from, type) => inside(view, from).find((child) => child.type === type) ?? stop(NOT_MP4), box);
}

/** The length in an `mvhd` or `mdhd` box: both start with a version, two dates, a clock and the length on that clock. */
function secondsOf(view: DataView, { at, end }: Box): number {
  const long = at < end && view.getUint8(at) === 1;
  const clock = at + (long ? 20 : 12);
  if (clock + (long ? 12 : 8) > end) stop(CUT_SHORT);
  return (long ? Number(view.getBigUint64(clock + 4)) : view.getUint32(clock + 4)) / view.getUint32(clock);
}

/** The width and height of the one kind of picture that a track has. */
function sidesOf(view: DataView, track: Box): { width: number; height: number } {
  const { at, end } = one(view, track, "mdia", "minf", "stbl", "stsd");
  if (at + 8 > end) stop(CUT_SHORT);
  const kind = boxAt(view, at + 8, end);
  if (view.getUint32(at + 4) !== 1 || kind.type !== "avc1") stop(NOT_H264);
  if (kind.at + 28 > kind.end) stop(CUT_SHORT);
  return { width: view.getUint16(kind.at + 24), height: view.getUint16(kind.at + 26) };
}

function read(view: DataView, fileBytes: number, maxSeconds: number): FilmFacts {
  const first = boxAt(view, 0, fileBytes);
  if (first.type !== "ftyp") stop(NOT_MP4);
  let index: Box | undefined;
  let next = first;
  // The picture data comes last, and only its size is read.
  while (next.type !== "mdat") {
    next = boxAt(view, next.end, fileBytes);
    if (next.type === "moov") index = next;
  }
  if (next.at === next.end) stop(CUT_SHORT);
  if (!index) return stop(INDEX_LAST);
  const tracks = inside(view, index).filter(({ type }) => type === "trak");
  const pictures = tracks.filter((track) => {
    const { at, end } = one(view, track, "mdia", "hdlr");
    return at + 12 <= end && view.getUint32(at + 8) === 0x76696465; // "vide"
  });
  if (pictures.length !== 1) stop(NOT_H264);
  const { width, height } = sidesOf(view, pictures[0]);
  const seconds = secondsOf(view, one(view, index, "mvhd"));
  const isLength = (length: number) => length >= SECONDS.least && length <= maxSeconds;
  if (![seconds, secondsOf(view, one(view, pictures[0], "mdia", "mdhd"))].every(isLength))
    stop(`The film must be ${SECONDS.least} to ${maxSeconds} seconds long.`);
  if (![width, height].every((side) => side >= SIDE.least && side <= SIDE.most)) stop(BAD_SIDES);
  return { seconds, width, height };
}

/** `head`: the first bytes of the film. `fileBytes`: the size of the whole file, as the store or the disk knows it. */
export function filmFacts(head: Uint8Array, fileBytes: number, workflow?: "video-swipe"): FilmRead {
  if (fileBytes > MOST_FILM_BYTES) return { fault: FILM_TOO_LARGE };
  try {
    return read(new DataView(head.buffer, head.byteOffset, head.byteLength), fileBytes,
      workflow === "video-swipe" ? SECONDS.swipe : SECONDS.most);
  } catch (error) {
    if (error instanceof Fault) return { fault: error.message };
    throw error;
  }
}
