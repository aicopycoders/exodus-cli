// The two kinds of order that start from a finished picture, as `exodus image` waits for them: a change to it, which
// stands beside it as its next version, and new pictures made like it.
import type { OrderKind, OrderPicture, OrderView } from "./image-order-wait.js";
import { outsideLine } from "./outside-text.js";
import { isRecord } from "./post-and-wait.js";
import { saveVersion } from "./picture-versions.js";

/** Where both are read back. */
export const PICTURE_RUNS_PATH = "/api/v2/image/runs";

interface FromPicture { imageId: string; label: string | null; url: string }
interface MadePicture {
  imageId: string; url: string; label: string | null; place: number | null;
  lines: { theirs: string; ours: string | null }[]; costCents: number | null;
  from: FromPicture | null;
}
/** src/lib/creative-suite/image-edits/run-view.ts's answer. */
export interface PictureRunView {
  orderId: string; kind: "edit" | "like"; name: string; status: string; isTerminal: boolean; asked: number; done: number;
  error: string | null; note: string | null; costCents: number | null; images: MadePicture[];
  /** What it started from. */
  from: FromPicture[];
}

const quoted = (words: string) => `"${outsideLine(words, 160)}"`;

function pictureOf({ imageId, url, label, place, lines, costCents, from }: MadePicture, isVersion: boolean): OrderPicture {
  const changed = lines.filter(({ theirs, ours }) => theirs !== ours);
  return {
    imageId, url, label, ...(place ? { place } : {}), ...(isVersion && from ? { versionOf: from } : {}),
    about: {
      lines: changed.map(({ theirs, ours }) => `${quoted(theirs)} → ${ours === null ? "left out" : quoted(ours)}`),
      json: { madeFrom: from?.imageId ?? null, lines: changed, costCents },
    },
  };
}

function orderOf(raw: unknown): OrderView {
  const { orderId, kind, name, status, isTerminal, asked, done, error, note, costCents, images } = raw as PictureRunView;
  return {
    orderId, name, status, isTerminal, asked, done, notes: [], costCents,
    runs: [{ runId: orderId, engine: kind === "edit" ? "edit" : "ref-match", status, asked, done, error, note }],
    images: images.map((picture) => pictureOf(picture, kind === "edit")),
  };
}

export const EDITS: OrderKind = {
  name: "edit", path: "/api/v2/image/edits", at: (runId) => `${PICTURE_RUNS_PATH}/${encodeURIComponent(runId)}`, result: (runId) => `exodus image result ${runId}`,
  byRequestId: false, read: orderOf, save: saveVersion, work: "Changing",
  older: "This dashboard can't change a picture from the command line yet. Change it on the dashboard for now.",
  idOf: ({ ok, data }) => ok && isRecord(data) && typeof data.runId === "string" ? data.runId : null,
};
/** New pictures: they have numbers of their own, in a folder of their own. */
export const LIKES: OrderKind = {
  ...EDITS, name: "like", path: "/api/v2/image/references", save: undefined, work: "Drawing", older: "This dashboard can't match a picture from the command line yet. Use Reference on the dashboard for now.",
};
