// New pictures made from winners (`exodus image more`, `exodus image blend`), as `exodus image` waits for them: each one
// says which picture it came from, by its file here when it has one.
import { everyOrder } from "./image-order-folder.js";
import type { ImageOrderDeps, OrderKind, OrderView } from "./image-order-wait.js";
import { outsideLine } from "./outside-text.js";
import { LIKES } from "./picture-edits-order.js";
import { picturesOf } from "./picture-versions.js";
import type { WinnerOrder } from "./winner-orders.js";

/** src/lib/creative-suite/loopback/run-view.ts's answer. */
interface WinnerRunView {
  orderId: string; kind: WinnerOrder; name: string; status: string; isTerminal: boolean; asked: number; done: number;
  error: string | null; note: string | null; costCents: number | null; workspaceId: string;
  /** Every picture it started from. */
  from: { imageId: string; label: string | null }[];
  images: { imageId: string; url: string; label: string | null; costCents: number | null; from: string[] }[];
}

const and = (names: string[]) => names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];

function orderOf(raw: unknown, { cwd, dashboardUrl }: Pick<ImageOrderDeps, "cwd" | "dashboardUrl">): OrderView {
  const { orderId, name, status, isTerminal, asked, done, error, note, costCents, workspaceId, from, images } = raw as WinnerRunView;
  const here = images.length ? picturesOf(everyOrder(cwd, undefined, { dashboard: dashboardUrl, workspaceId })) : [];
  const fileOf = (imageId: string) => here.find((picture) => picture.imageId === imageId)?.file ?? null;
  const called = (imageId: string) => fileOf(imageId) ?? (outsideLine(from.find((picture) => picture.imageId === imageId)?.label ?? "", 80) || imageId);
  return {
    orderId, name, status, isTerminal, asked, done, notes: [], costCents, runs: [{ runId: orderId, engine: "edit", status, asked, done, error, note }],
    images: images.map(({ imageId, url, label, costCents: cents, from: winners }) => ({
      imageId, url, label,
      about: {
        lines: [`From ${and(winners.map(called))}`],
        json: { from: winners.map((id) => ({ imageId: id, file: fileOf(id) })), costCents: cents },
      },
    })),
  };
}

/** They have numbers of their own, after the last one in the folder of the picture they came from. */
export const winnerPictures = (name: WinnerOrder, on: Pick<ImageOrderDeps, "cwd" | "dashboardUrl">): OrderKind => ({
  ...LIKES, name, path: "/api/v2/image/loopback", read: (answer) => orderOf(answer, on), work: "Making",
  older: "This dashboard can't make new pictures from winners on the command line yet. Use Loopback on the dashboard for now.",
});
