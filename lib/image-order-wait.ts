// Following an image order until its pictures are in the folder, and the sentences that end it. Never prints a file's
// address: pictures are saved to disk and named.
import path from "node:path";
import type { ApiResponse } from "./client.js";
import { formatApiError } from "./format.js";
import type { ReadWords } from "./image-order-args.js";
import {
  isLookedIn, notInFolder, numberOf, picturesThere, putBack, savePicture, saveRecord, type NotStarted, type OrderFolder, type OrderRecord, type Place,
} from "./image-order-folder.js";
import { UNCONFIRMED, unconfirmedIn } from "./mixed-parts.js";
import { outsideLine } from "./outside-text.js";
import { cutOrFault, isRecord, waitUntilDone, type PostAndWaitDeps, type Waited } from "./post-and-wait.js";
import { picturesEach } from "./template-constants.js";

/** The brand a command works on. Asked once, so every send, re-send and read of the command stays on it. */
export interface Brand { workspaceId: string; slug: string | null }
export interface ImageOrderDeps extends Pick<PostAndWaitDeps, "sleep" | "now">, ReadWords {
  /** With `brand`, the call goes to that brand, whichever one is active by then. */
  post: (path: string, body: object, brand?: Brand) => Promise<ApiResponse<unknown>>;
  get: (path: string, brand?: Brand) => Promise<ApiResponse<unknown>>;
  whose: () => Promise<Brand | { error: string }>;
  download: (url: string) => Promise<Uint8Array>;
  newId: () => string;
  /** Progress while the order runs: never part of the answer. */
  say: (line: string) => void;
  /** The folder the member works in. */
  cwd: string;
  /** Why nothing can be sent from here (no key, a wrong address), or null. */
  problem: () => string | null;
  dashboardUrl: string;
}
/** What the command prints, and its exit code. */
export interface Answer { code: number; lines: string[] }

/** `runId` is null for a line that never started. An older dashboard names neither the line nor the format. */
export interface OrderRun {
  runId: string | null; engine: string; aspect?: string | null; lineKey?: string | null; format?: string | null; status: string; asked: number; done: number; error: string | null; note: string | null;
  /** How many swipe-through stories its pictures are, on a run of those. */
  stories?: number;
  /** In an order of several kinds: which pictures these are, and the order on the dashboard they belong to. */
  what?: string; order?: string;
  /** Its pictures won't come, and `error` says why: not one that can still be started. */
  lost?: true;
}
export interface OrderView {
  orderId: string; name: string; status: string; isTerminal: boolean; asked: number; done: number;
  notes: string[];
  /** What drawing the pictures cost. The writing calls aren't in it. */
  costCents: number | null; runs: OrderRun[];
  images: OrderPicture[];
  /** How each part of it stands, for an order of several kinds: said under the headline, and the same for --json. */
  parts?: { lines: string[]; json: Record<string, unknown>[] };
}
export interface OrderPicture {
  imageId: string; label: string | null; url: string;
  runId?: string;
  /** Said above the first of its files. */
  heading?: string;
  /** Its place in the order, from 1, for a kind whose files are numbered by it. The others are numbered as they land. */
  place?: number;
  /** The places its line has, when any of them will do. */
  numbers?: Place;
  /** The page of a swipe-through story it is, and its place among its run's pictures. */
  story?: { number: number; page: number; place: number };
  /** Said under its file, and more of the same for --json. */
  about?: { lines: string[]; json: Record<string, unknown> };
  /** The picture it was made from, when it is that picture changed. */
  versionOf?: { imageId: string; label: string | null; url: string };
}

/** What sets one kind of picture order apart from another: its routes, its command and a few words. */
export interface OrderKind {
  /** On the record of every kind but the first. */
  name?: string;
  /** Where it is sent. */
  path: string;
  /** Where it is read. */
  at: (orderId: string) => string;
  /** The command that gets its pictures. */
  result: (orderId: string) => string;
  /** Whether that command takes the request id too. */
  byRequestId: boolean;
  /** The order's id in the answer to sending it, or null when it was turned down. */
  idOf: (res: ApiResponse<unknown>) => string | null;
  /** The server's answer as an order. */
  read: (answer: OrderView) => OrderView;
  /** How one picture gets its file, for a kind that doesn't number them from its own start. */
  save?: (folder: OrderFolder, picture: OrderPicture, bytes: Uint8Array, deps: ImageOrderDeps) => Promise<OrderFolder>;
  /** What the cost is for. */
  work: string;
  /** Said when the dashboard doesn't know this kind yet. */
  older: string;
  /** How a member gets a second set of the same, for a kind whose command takes neither --name nor --request. */
  second?: string;
  /** Its pictures are on a page that the command names itself, so no other one is named. */
  ownPage?: true;
}

export const ORDERS = "/api/v2/image/orders";
export const orderPath = (orderId: string) => `${ORDERS}/${encodeURIComponent(orderId)}`;
export const resultCommand = (orderId: string) => `exodus image result ${orderId}`;
/** A folder as it is typed in a command. */
export function typed(dir: string, cwd: string): string {
  const near = path.relative(cwd, dir), name = !near || near.startsWith("..") || path.isAbsolute(near) ? dir : near.startsWith("-") ? `.${path.sep}${near}` : near;
  if (/^[\p{L}\p{N}_./:-]+$/u.test(name)) return name;
  return process.platform === "win32" ? `"${name}"` : `'${name.replaceAll("'", "'\\''")}'`;
}
/** The command that gets the pictures of an order. It names the folder when that isn't one it looks in by itself. */
export const resultIn = ({ dir }: OrderFolder, orderId: string, kind: OrderKind, cwd: string): string =>
  `${kind.result(orderId)}${isLookedIn(dir, cwd) ? "" : ` --out ${typed(dir, cwd)}`}`;
/** The pages of a story come in as they are drawn, so in an order with stories every line has its numbers from the start: its stories' first, then its other pictures'. */
function numberStories(view: OrderView): OrderView {
  if (!view.runs.some(({ stories }) => stories)) return view;
  const images = view.images.map((image) => {
    const { story } = image, at = view.runs.findIndex(({ runId }) => runId === image.runId);
    const from = view.runs.slice(0, Math.max(0, at)).reduce((next, { asked }) => next + asked, 1);
    if (story) return { ...image, place: from + story.place - 1, about: { lines: [], json: { story: story.number, page: story.page } } };
    const { asked = 0, stories = 0 } = view.runs[at] ?? {}, pages = stories * picturesEach("swipe-story");
    return { ...image, numbers: { from: from + pages, count: asked - pages } };
  });
  return { ...view, images };
}
export const IMAGE_ORDERS: OrderKind = {
  path: ORDERS, at: orderPath, result: resultCommand, byRequestId: true, work: "Drawing",
  read: numberStories,
  idOf: (res) => res.ok && isRecord(res.data) && typeof res.data.orderId === "string" ? res.data.orderId : null,
  older: `This dashboard doesn't have image orders yet. Start the pictures with exodus creative native --ad "<the ad's words>", or make them on the dashboard.`,
};
const AT_ONCE = 5;
const MOST_LINKS = 3;

/** Rounded up to the next cent. */
export const dollars = (cents: number) => `$${(Math.ceil(cents - 1e-6) / 100).toFixed(2)}`;
export const sentence = (text: string) => /[.!?]$/.test(text) ? text : `${text}.`;

/** A refusal can say itself that nothing was made, and every command adds it. */
const saidOnce = (error: string) => error.replace(/(\bNothing was made[^.]*\.) Nothing was made\./, "$1");

export function failed(json: boolean, said: string, extra: Record<string, unknown> = {}): Answer {
  const error = saidOnce(said);
  return { code: 1, lines: [json ? JSON.stringify({ ok: false, error, ...extra }) : error] };
}

/** The same deps with every call held to one brand: by its name, and by its id for a server that checks it. */
export const heldTo = <T extends Pick<ImageOrderDeps, "post" | "get">>(deps: T, brand: Brand): T => ({
  ...deps,
  post: (path: string, body: object) => deps.post(path, { ...body, workspaceId: brand.workspaceId }, brand),
  get: (path: string) => deps.get(`${path}${path.includes("?") ? "&" : "?"}workspaceId=${encodeURIComponent(brand.workspaceId)}`, brand),
});

/** The client marks an answer that isn't JSON with `httpStatus`. */
export const unreadable = (res: ApiResponse<unknown>) => isRecord(res.data) && typeof res.data.httpStatus === "number";
/** An older dashboard answers a route it doesn't have with a web page. */
export const olderDashboard = (res: ApiResponse<unknown>) =>
  unreadable(res) && (res.status === 404 || (res.status < 400 && /text\/html/.test(String((res.data as { contentType?: unknown }).contentType))));

/** The dashboard's own word that nothing is there: deleted. An older one without the route answers with a web page. */
export const isGone = (res: ApiResponse<unknown>) => res.status === 404 && !unreadable(res);
/** An order that is gone is over, so the same command starts a new one, unless it names this one's id. What to say then, or nothing for any other answer. */
export function letGo(res: ApiResponse<unknown>, folder: OrderFolder | undefined, now: number): string {
  if (!folder || !isGone(res)) return "";
  saveRecord(folder, { finishedAt: new Date(now).toISOString(), wordsOpen: undefined });
  return ` To make the pictures again, run the command that ordered them${folder.record.ownId ? " with another --request id, or without one" : ""}.`;
}

/** Why the server said no: its own words, except where they'd mean nothing to a member. */
export function refusal(res: ApiResponse<unknown>, older = IMAGE_ORDERS.older): string {
  const data = isRecord(res.data) ? res.data : {};
  if (res.status === 401) return "Your Exodus key wasn't accepted. Run exodus doctor to see what to fix.";
  if (olderDashboard(res)) return older;
  if (unreadable(res)) return `The dashboard gave an answer this command can't read (${res.status}). Try again in a minute.`;
  return sentence(typeof data.error === "string" ? outsideLine(data.error, 600) : formatApiError(res));
}

/** Saves what the order shows and the folder doesn't have. A picture that won't download is left for the next look. */
async function saveNew(folder: OrderFolder, view: OrderView, deps: ImageOrderDeps, { save }: OrderKind): Promise<OrderFolder> {
  const missing = notInFolder(folder, view.images);
  let filled = folder;
  for (let i = 0; i < missing.length; i += AT_ONCE) {
    const batch = missing.slice(i, i + AT_ONCE);
    const files = await Promise.all(batch.map(({ url }) => deps.download(url).catch(() => null)));
    for (const [at, bytes] of files.entries()) {
      const picture = batch[at];
      try {
        if (bytes) {
          filled = putBack(filled, picture.imageId, bytes) ?? (save ? await save(filled, picture, bytes, deps)
            : savePicture(filled, picture.imageId, picture.label, bytes, picture.numbers ?? picture.place));
        }
      } catch {
        // Not a picture, or no room for it: counted as not saved at the end.
      }
    }
  }
  return filled;
}

/**
 * Waits for the order, saving pictures as they come. `timeoutMs` 0 takes one look. `told` was said when it started.
 * `first` is a look that was taken already: it counts as one, so a finished order isn't read a second time.
 */
export async function follow(
  orderId: string, start: OrderFolder, timeoutMs: number, json: boolean, deps: ImageOrderDeps, kind: OrderKind = IMAGE_ORDERS, told: readonly string[] = [], first?: OrderView,
): Promise<Answer> {
  let folder = start, view: OrderView | undefined;
  const look = async (answer: OrderView) => {
    // A dashboard that only counts the shapes that started would call half an order complete.
    const seen = { ...answer, asked: Math.max(answer.asked, start.record.ordered ?? 0) };
    view = seen;
    const before = picturesThere(folder).length;
    folder = await saveNew(folder, seen, deps, kind);
    const saved = picturesThere(folder).length;
    if (saved > before) deps.say(`${saved} of ${seen.asked} pictures are in the folder.`);
  };
  if (first) await look(first);
  const waited: Waited<OrderView> = first?.isTerminal ? { view: first } : first && !timeoutMs ? { stopped: "timeout" }
    : await waitUntilDone<OrderView>(deps, kind.at(orderId), deps.now() + timeoutMs, (raw) => look(kind.read(raw)), cutOrFault);
  if ("view" in waited && view) {
    if (notInFolder(folder, view.images).length) folder = await saveNew(folder, view, deps, kind);
    return ending(view, folder, json, deps, kind, told);
  }
  const saved = picturesThere(folder).length;
  const soFar = saved ? `${saved} of ${view?.asked ?? "the"} pictures are in the folder. ` : "";
  const timedOut = "stopped" in waited && waited.stopped === "timeout";
  const why = "refused" in waited ? refusal(waited.refused, kind.older)
    : timedOut && view ? "The order is still being made, and goes on without this command."
    : `The dashboard ${timedOut ? "didn't answer" : "stopped answering"}. The order goes on without this command.`;
  const over = "refused" in waited ? letGo(waited.refused, folder, deps.now()) : "";
  const next = resultIn(folder, orderId, kind, deps.cwd), unsure = unconfirmedIn(folder.record.parts);
  const error = [`${soFar}${why}${over || ` Get the pictures with: ${next}`}`, ...(unsure.length ? [...unsure, CHECK_AGAIN] : [])].join(" ");
  const looked = !timeoutMs && timedOut && view && !unsure.length;
  const answer = { orderId, status: view?.status, asked: view?.asked, done: view?.done, ...partsJson(view), folder: folder.dir, pictures: saidPictures(folder, view), ...(told.length ? { notes: [...new Set(told)] } : {}) };
  return { code: looked ? 0 : 1, lines: json ? [JSON.stringify(looked ? { ok: true, ...answer, next } : { ok: false, error, ...answer })]
    : [error, ...(view?.parts?.lines ?? []), ...(saved ? fileLines(folder, view) : [])] };
}

const partsJson = (view?: OrderView) => view?.parts ? { parts: view.parts.json } : {};
export const notStartedLine = ({ aspect, reason, some, what }: NotStarted) =>
  `${some ? "Some of the" : "The"} ${what ?? `${outsideLine(aspect)} pictures`} ${reason ? `couldn't start: ${sentence(outsideLine(reason, 300))}` : "never started."}`;
/** The same command sends an unconfirmed part again under the id it had. */
export const CHECK_AGAIN = "Run the same command again: it finishes checking, makes only what is missing, and never pays twice.";

type Line = { aspect?: string | null; lineKey?: string | null };
/** One line in one shape. Without a line's name on both sides, the shape is all there is to go by. */
export const sameLine = (a: Line, b: Line) => a.aspect === b.aspect && (!a.lineKey || !b.lineKey || a.lineKey === b.lineKey);

/** What no picture was tried for. The record knows why from when it was sent; the view knows what has started since. */
function neverStarted(view: OrderView, { notStarted = [] }: OrderRecord): NotStarted[] {
  const told = notStarted.filter((one) => {
    const run = view.runs.find((made) => sameLine(made, one));
    return !run?.lost && (!run?.runId || (run.status === "failed" && !run.done));
  });
  const listed = view.runs.flatMap(({ runId, aspect, lineKey, what, lost, status }) =>
    runId === null && aspect && !lost && status !== UNCONFIRMED ? { aspect, reason: "", ...(lineKey ? { lineKey } : {}), ...(what ? { what } : {}) } : []);
  const waiting = [...told, ...listed.filter((one) => !told.some((said) => sameLine(said, one)))];
  const started = view.runs.filter((run) => run.runId !== null && !waiting.some((one) => sameLine(one, run)));
  return waiting.map((one) => ({ ...one, some: started.some(({ aspect, what }) => one.what ? what === one.what : aspect === one.aspect) }));
}

/** Where the pictures are on the dashboard. A picture run's page shows every one of its order; a template run's only itself. */
function onDashboard({ runs }: OrderView, url: string): string[] {
  const made = runs.filter((run): run is OrderRun & { runId: string } => run.runId !== null), pictures = made.filter(({ engine }) => engine !== "template");
  const pages = pictures.filter(({ order }, at) => pictures.findIndex((run) => run.order === order) === at).map(({ runId }) => `${url}/creative-suite/runs/${encodeURIComponent(runId)}`);
  const templates = made.filter(({ engine }) => engine === "template").map(({ runId }) => `${url}/runs/${encodeURIComponent(runId)}`);
  const few = (links: string[]) => links.length > MOST_LINKS ? [`${url}/runs`] : links;
  return [...new Set([...few(pages), ...few(templates)])];
}
const aboutPicture = (imageId: string, view?: OrderView) => view?.images.find((one) => one.imageId === imageId)?.about;
const byNumber = (folder: OrderFolder) => picturesThere(folder).sort((a, b) => numberOf(a.file) - numberOf(b.file) || (a.version ?? 1) - (b.version ?? 1));
const saidPictures = (folder: OrderFolder, view?: OrderView) => byNumber(folder).map(({ file, imageId, label }) =>
  ({ file: path.join(folder.dir, file), imageId, label, ...aboutPicture(imageId, view)?.json }));
function fileLines(folder: OrderFolder, view?: OrderView): string[] {
  let above: string | undefined;
  return [`Folder: ${folder.dir}`, ...byNumber(folder).flatMap(({ file, imageId }) => {
    const heading = view?.images.find((one) => one.imageId === imageId)?.heading, fresh = heading && heading !== above ? [heading] : [];
    above = heading ?? above;
    return [...fresh, `  ${file}`, ...(aboutPicture(imageId, view)?.lines ?? []).map((line) => `    ${line}`)];
  })];
}

function ending(view: OrderView, saved: OrderFolder, json: boolean, deps: ImageOrderDeps, kind: OrderKind, told: readonly string[]): Answer {
  const left = notInFolder(saved, view.images).length, ready = view.images.length;
  const waiting = neverStarted(view, saved.record), unsure = unconfirmedIn(saved.record.parts);
  // Left unfinished while a shape can still be started or confirmed, so the same command sends this order again and not a new one.
  // What the dashboard's clean-up closed since it was sent goes in the record: only a line in there is sent again.
  const folder = waiting.length ? saveRecord(saved, { notStarted: waiting })
    : left || unsure.length ? saved : saveRecord(saved, { finishedAt: new Date(deps.now()).toISOString() });
  const dashboard = kind.ownPage ? [] : onDashboard(view, deps.dashboardUrl);
  const again = unsure.length ? [CHECK_AGAIN] : !waiting.length ? [] : folder.record.fingerprint ? ["Run the same command again to start only those."]
    : kind.byRequestId ? [`Start only those with the same command and --request ${view.orderId}`] : [];
  const notes = [...new Set([...view.notes, ...view.runs.flatMap(({ note }) => note ?? [])].map((note) => sentence(outsideLine(note, 600)))), ...again];
  const tried = view.runs.filter((run) => (run.runId !== null || run.lost) && !waiting.some((one) => sameLine(one, run)));
  const why = [...new Set([...unsure, ...waiting.map(notStartedLine), ...tried.flatMap(({ error }) => error ? sentence(outsideLine(error, 600)) : [])])];
  // A swipe's run says the whole sentence itself, so it is the headline.
  const summed = ready ? undefined : why.find((reason) => reason.startsWith("None of the pictures came out"));
  const reasons = why.filter((reason) => reason !== summed);
  const lost = left ? `${left === 1 ? "1 picture" : `${left} pictures`} couldn't be saved here. Get ${left === 1 ? "it" : "them"} with: ${resultIn(folder, view.orderId, kind, deps.cwd)}` : null;
  const code = ready && !left && !unsure.length ? 0 : 1;
  if (json) {
    return { code, lines: [JSON.stringify({
      ok: code === 0, ...(code ? { error: lost ?? [headline(view, ready, kind, summed), ...reasons].join(" ") } : reasons.length ? { missing: reasons } : {}),
      orderId: view.orderId, name: view.name, status: view.status, asked: view.asked, done: ready, ...partsJson(view), folder: folder.dir, pictures: saidPictures(folder, view),
      notes: [...new Set([...told, ...notes])], maxCents: folder.record.maxCents, picturesCostCents: view.costCents, dashboard,
      runs: view.runs.map(({ runId, engine, format, aspect, status, asked, done, error }) => ({ runId, engine, format, aspect, status, asked, done, error })),
    })] };
  }
  return { code, lines: [
    headline(view, ready, kind, summed), ...(view.parts?.lines ?? []), ...(ready ? fileLines(folder, view) : []), ...(lost ? [lost] : []),
    ...reasons.map((reason) => `Why${ready ? " some are missing" : ""}: ${reason}`), ...notes.filter((note) => !told.includes(note)),
    ...(dashboard.length > 1 ? ["On the dashboard:", ...dashboard.map((page) => `  ${page}`)] : dashboard.map((page) => `On the dashboard: ${page}`)),
  ] };
}

function headline({ status, asked, costCents }: OrderView, ready: number, { work }: OrderKind, summed?: string): string {
  const cost = costCents ? ` ${work} ${asked === 1 ? "it" : "them"} cost ${dollars(costCents)}.` : "";
  if (!ready) {
    if (status === "cancelled") return `The order was cancelled before a picture was made.${cost}`;
    if (status === UNCONFIRMED) return `None of the ${asked} pictures are ready yet.${cost}`;
    return `${summed ?? (asked === 1 ? "The picture couldn't be made." : `None of the ${asked} pictures could be made.`)}${cost}`;
  }
  const count = asked === 1 ? "The picture is ready." : `${ready} of ${asked} pictures are ready.`;
  return `${status === "cancelled" ? "The order was cancelled. " : ""}${count}${cost}`;
}
