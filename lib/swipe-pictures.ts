// The picture half of `exodus swipe image` and `swipe whole`: an ad's picture remade for the brand, ordered and saved
// like the pictures of `exodus image` (place-order.ts), with what changed on each one printed under its file.
import { createHash } from "node:crypto";
import type { ApiResponse } from "./client.js";
import { folderMark, savedOrders, saveRecord, type Home, type OrderFolder } from "./image-order-folder.js";
import { dollars, failed, heldTo, isGone, letGo, sentence, unreadable, type Answer, type Brand, type OrderKind, type OrderPicture, type OrderView } from "./image-order-wait.js";
import { notThere } from "./library-picture.js";
import { outsideLine } from "./outside-text.js";
import { collect, earlierOrder, otherOrder, placeOrder, priceOnly, type PictureOrder } from "./place-order.js";
import { cutOrFault, isRecord, postOnce, serverFault } from "./post-and-wait.js";
import type { SwipePlan } from "./swipe-ask.js";
import { errorLine, IMAGE_PATH, NO_SWIPE, readPicture, resolveAd, RUNS_PATH, type SwipeAdDeps, type SwipePicture, type SwipeRunView } from "./swipe-door.js";
import { isError } from "./text-flag.js";

const quoted = (words: string) => `"${outsideLine(words, 160)}"`;

/** Named by its closeness and its headline: the first of our lines longer than a name. */
function labelOf({ level, lines = [], label }: SwipePicture): string | null {
  if (!level) return label;
  const headline = lines.find(({ ours }) => ours && ours.trim().split(/\s+/).length > 2)?.ours;
  return `${level} ${headline ?? "swipe"}`;
}

type Levels = SwipePlan["levels"];
/** Closest first, then in order within the closeness: L1's pictures, then L2's. */
function placeOf({ level, n }: SwipePicture, levels: Levels | null | undefined): number | undefined {
  if (!level || !n || !levels) return undefined;
  return levels.reduce((sum, one) => one.level < level ? sum + one.count : sum, n);
}

function pictureOf(picture: SwipePicture, at: number, levels: Levels | null | undefined): OrderPicture {
  const { id, url, level, angle, lines = [], costCents } = picture;
  return {
    imageId: id ?? picture.label ?? String(at + 1), label: labelOf(picture), url, place: placeOf(picture, levels),
    about: {
      lines: [
        ...(angle ? [`Angle: ${outsideLine(angle, 200)}`] : []),
        ...lines.map(({ theirs, ours }) => `${quoted(theirs)} → ${ours === null ? "left out" : quoted(ours)}`),
      ],
      json: { level, angle, lines, costCents },
    },
  };
}

const inOrder = (a: SwipePicture, b: SwipePicture) => (a.level ?? "").localeCompare(b.level ?? "") || (a.n ?? 0) - (b.n ?? 0);

function orderOf(raw: unknown): OrderView {
  const { runId, status, isTerminal, total, error, partial, images, levels, costCents = null, neverStarted } = raw as SwipeRunView;
  const asked = total ?? images.length, done = images.length;
  return {
    orderId: runId, name: "swipe", status, isTerminal, asked, done, notes: [], costCents,
    runs: [{ runId, engine: "swipe", status, asked, done, error, note: partial, ...(neverStarted ? { runId: null, aspect: "as theirs", what: "pictures" } : {}) }],
    images: [...images].sort(inOrder).map((picture, at) => pictureOf(picture, at, levels)),
  };
}

export const SWIPES: OrderKind = {
  name: "swipe", path: IMAGE_PATH, at: (runId) => `${RUNS_PATH}/${encodeURIComponent(runId)}`, result: (runId) => `exodus swipe result ${runId}`,
  byRequestId: false, read: orderOf, work: "Making", older: NO_SWIPE,
  // A run that failed for good answers with its id too: its reason is on it, and asking again can't change it.
  idOf: ({ ok, status, data }) => isRecord(data) && typeof data.runId === "string" && (ok || status === 409) ? data.runId : null,
};

/** The same, and the run as the dashboard last gave it, for --json. */
function kept(): { kind: OrderKind; run: () => SwipeRunView | undefined } {
  let run: SwipeRunView | undefined;
  return { kind: { ...SWIPES, read: (raw) => orderOf(run = raw as unknown as SwipeRunView) }, run: () => run };
}

/** What an older dashboard would drop from the order without a word. */
function newer({ image = {}, order }: SwipePlan): string | null {
  const flag = (["mechanism", "person", "style"] as const).find((name) => image[name]);
  if (flag) return `can't take --${flag} on a picture`;
  if (image.aspectRatio === "4:5") return "can't make 4:5 swipes";
  return order.price ? "can't say what a swipe costs" : null;
}

/** The swipe itself: their picture by what is in it, whatever its file is called. */
function contentOf({ kind, source, levels, text, image }: SwipePlan, picture?: Uint8Array): string {
  return createHash("sha256").update(JSON.stringify([kind, picture ? { ...source, image: undefined } : source, levels, text, image])).update(picture ?? "").digest("hex");
}

function nameOf({ source, order }: SwipePlan): string {
  if (order.name) return order.name;
  const { headline, brandName, body, transcript } = source.kind === "paste" ? source.fields : {};
  return ["swipe", ...(headline ?? brandName ?? body ?? transcript ?? "").trim().split(/\s+/).slice(0, 5)].join(" ").trim();
}

export const totalOf = (levels: Levels) => levels.reduce((sum, { count }) => sum + count, 0);

/** The pictures of an order in words. `unsaid` stands in for the shape when neither the member nor the server named one. */
function inWords({ levels, image }: SwipePlan, brand: Brand): (answer: unknown, unsaid: string) => string {
  const total = totalOf(levels);
  const each = [...levels].sort((a, b) => a.level.localeCompare(b.level)).map(({ level, count }) => `${count} at ${level}`).join(", ");
  return (answer, unsaid) => {
    const theirs = isRecord(answer) && typeof answer.aspectRatio === "string" ? `${outsideLine(answer.aspectRatio)} like their ad` : unsaid;
    return `${total} picture${total === 1 ? "" : "s"} from this ad (${each}), ${image?.aspectRatio ?? theirs}${brand.slug ? `, for ${outsideLine(brand.slug)}` : ""}`;
  };
}

/** What a second try has to send again just as it was. */
export interface Ids { swipeAdId: string; wholeAdId?: string; wordsId?: string }
function idsOf(earlier: OrderFolder | undefined): Ids | null {
  const asked = earlier?.record.asked;
  return asked && typeof asked.swipeAdId === "string" ? asked as unknown as Ids : null;
}

export interface Pictures {
  answer: Answer;
  /** null = nothing got as far as an ad. */
  ids: Ids | null;
  /** The run as the dashboard last gave it, when it was waited for. */
  run?: SwipeRunView;
}

/** Notes that the words of a whole ad have a run, or were read to their end. Until they were read the same command is still this order. */
export function wordsAre(folder: OrderFolder, now: "started" | "read"): void {
  try {
    // Words that were read once aren't open again because they are asked for again.
    saveRecord(folder, { wordsOpen: now === "started" && folder.record.wordsOpen ? now : undefined });
  } catch {
    // The folder is gone by now: the words are printed all the same.
  }
}

/** Orders the pictures of a swipe and waits for them. `started` is told once the order is in, for a whole ad's words. */
export async function swipePictures(plan: SwipePlan, deps: SwipeAdDeps, started?: (ids: Ids, on: SwipeAdDeps, folder: OrderFolder) => void): Promise<Pictures> {
  const { json, order: ask, levels } = plan, image = plan.image ?? {};
  const stop = (why: string): Pictures => ({ answer: failed(json, `${why} Nothing was made.`), ids: null });
  const problem = deps.problem();
  if (problem) return stop(problem);
  const picture = plan.source.kind === "paste" && plan.source.image ? readPicture(plan.source.image, deps) : null;
  if (picture && isError(picture)) return stop(sentence(picture.error));
  const brand = await deps.whose();
  if (isError(brand)) return stop(brand.error);
  const on: SwipeAdDeps = heldTo(deps, brand);
  const cannot = newer(plan);
  if (cannot) {
    const res = await on.get(IMAGE_PATH).catch(() => null);
    if (!res || cutOrFault(res)) return stop("The dashboard didn't answer. Try again in a minute.");
    if (!isRecord(res.data) || !Array.isArray(res.data.takes)) return stop(res.status === 401 ? errorLine(res) : `This dashboard ${cannot} yet.`);
  }

  const total = totalOf(levels), pictures = inWords(plan, brand);
  // With no shape named the server takes the nearest to theirs, and says which.
  const drawn = { ...image, ...(image.aspectRatio ? {} : { matchShape: true }) };
  if (ask.price) {
    const missing = plan.source.kind === "top" ? await notThere(plan.source.topAd, on) : null;
    if (missing) return stop(sentence(missing.error));
    const saved = plan.source.kind === "id" ? { swipeAdId: plan.source.swipeAdId } : {};
    const res = await postOnce(on, IMAGE_PATH, { ...saved, ...drawn, levels, preview: true }, cutOrFault);
    return { answer: priceOnly(res, () => pictures(res.data, "in their ad's shape"), total, json, NO_SWIPE), ids: null };
  }

  const home: Home = { dashboard: deps.dashboardUrl, workspaceId: brand.workspaceId };
  const content = contentOf(plan, picture?.bytes), { kind, run } = kept();
  const placed = { kind, request: ask.request, out: ask.out, mark: `${content} ${JSON.stringify([ask.name, folderMark(on.cwd, ask.out)])}` };
  const earlier = earlierOrder(placed, home, on);
  if (earlier && !earlier.record.fingerprint.startsWith(content)) {
    return { answer: otherOrder(earlier.record.requestId, placed, json), ids: null };
  }
  const ids = idsOf(earlier) ?? await newIds(plan, on);
  if (isError(ids)) return stop(sentence(ids.error));
  let since: Pictures | undefined;
  const order: PictureOrder = {
    ...placed, wait: plan.wait, timeoutMs: plan.timeoutMs, name: nameOf(plan), total, asked: { ...ids, levels, ...image },
    body: (requestId) => ({
      swipeAdId: ids.swipeAdId, levels, ...drawn, ...(ids.wholeAdId ? { wholeAdId: ids.wholeAdId } : {}), confirm: ask.yes, idempotencyKey: requestId,
    }),
    making: (about, answer) => `Making ${pictures(answer, "1:1")}.${about === null ? "" : ` ${total === 1 ? "It costs" : "They cost"} about ${dollars(about)}.`}`,
    ...(plan.kind === "whole" ? { record: { wordsOpen: true } } : {}),
    started: (folder) => started?.(ids, on, folder),
    again: async () => (since = await swipePictures(plan, deps, started)).answer,
  };
  const answer = await placeOrder(order, earlier, home, json, on);
  return since ?? { answer, ids, run: run() };
}

async function newIds(plan: SwipePlan, on: SwipeAdDeps): Promise<Ids | { error: string }> {
  const ad = await resolveAd(plan.source, on);
  if (isError(ad)) return ad;
  return { swipeAdId: ad.swipeAdId, ...(plan.kind === "whole" ? { wholeAdId: on.newId(), wordsId: on.newId() } : {}) };
}

/** The swipes of this brand saved here. */
async function swipesHere(out: string | undefined, deps: SwipeAdDeps): Promise<OrderFolder[]> {
  const brand = await deps.whose();
  return isError(brand) ? [] : savedOrders(deps.cwd, out, { dashboard: deps.dashboardUrl, workspaceId: brand.workspaceId }, SWIPES.name);
}

/** The words of a whole ad, read by themselves: its order is told. */
export async function wordsReadAlone({ isTerminal, wholeAdId }: SwipeRunView, out: string | undefined, deps: SwipeAdDeps): Promise<void> {
  if (!isTerminal || !wholeAdId) return;
  (await swipesHere(out, deps)).filter(({ record }) => record.wordsOpen && record.asked.wholeAdId === wholeAdId).forEach((folder) => wordsAre(folder, "read"));
}

/** Why a swipe couldn't be read. Only one that is gone on the dashboard is let go. */
export async function notRead(res: ApiResponse<unknown>, runId: string, out: string | undefined, deps: SwipeAdDeps): Promise<string> {
  if (res.ok || (serverFault(res) && unreadable(res))) return "The dashboard didn't answer. The swipe goes on without it. Try again in a minute.";
  const why = errorLine(res), saved = isGone(res) ? (await swipesHere(out, deps)).find(({ record }) => record.orderId === runId) : undefined;
  return saved ? `${sentence(why)}${letGo(res, saved, deps.now())}` : why;
}

/**
 * Saves the pictures of a swipe made earlier. `timeoutMs` 0 takes one look. --json is the run as the dashboard gives it,
 * read well whatever became of it: `error` is the run's own, and `problem` is what went wrong here.
 */
export async function savePictures(first: SwipeRunView, out: string | undefined, timeoutMs: number, json: boolean, deps: SwipeAdDeps): Promise<Answer> {
  const brand = await deps.whose();
  if (isError(brand)) return json ? { code: 0, lines: [JSON.stringify({ ...first, ok: false, problem: brand.error })] } : failed(json, brand.error);
  const { kind, run } = kept();
  const home: Home = { dashboard: deps.dashboardUrl, workspaceId: brand.workspaceId };
  const answer = await collect(orderOf(first), savedOrders(deps.cwd, out, home, SWIPES.name), out, home, timeoutMs, json, heldTo(deps, brand), kind);
  if (!json) return answer;
  const { error: problem, ...said } = JSON.parse(answer.lines[0]) as Record<string, unknown>, now = run() ?? first;
  return { code: 0, lines: [JSON.stringify({ ...now, ...said, error: now.error, problem })] };
}
