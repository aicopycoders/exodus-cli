// The doors of an order of several kinds: its price asked for every part before anything is made, the parts sent one
// after another, and the whole of it read back. The dashboard knows a script's order and a swipe; that they belong
// together is in the record in the member's folder.
import type { ApiResponse } from "./client.js";
import type { OrderRecord } from "./image-order-folder.js";
import { IMAGE_ORDERS, isGone, refusal, resultCommand, type OrderKind, type OrderView } from "./image-order-wait.js";
import { notThere } from "./library-picture.js";
import { allOf, asOneOrder, isLost, keyIn, numbered, whatIs, type OrderPart, type PartView } from "./mixed-parts.js";
import { isRefusal, notThereNow, numberOr, OTHER_ORDER, saidNotes, tallied, type SendDeps } from "./place-order.js";
import { cutOrFault, isRecord, postOnce, viewIn } from "./post-and-wait.js";
import { resolveAd, IMAGE_PATH, type SwipeAdDeps } from "./swipe-door.js";
import type { AdSource } from "./swipe-ask.js";
import { SWIPES } from "./swipe-pictures.js";
import { isError } from "./text-flag.js";

export type PartBody = (part: OrderPart, how: { preview?: true }) => Record<string, unknown>;
const doorOf = (part: OrderPart): OrderKind => part.swipe ? SWIPES : IMAGE_ORDERS;
/** Where a part that started is read. */
const placeOf = (part: OrderPart) => doorOf(part).at(part.swipe ? part.swipe.runId! : part.id);
const NO_ANSWER = "The dashboard didn't answer";

const MIXED_PATH = "mixed/";
/** One order for the member. `at` is no address: `readingParts` answers it. */
export const MIXED: OrderKind = {
  name: "mixed", path: MIXED_PATH, at: (orderId) => `${MIXED_PATH}${orderId}`, result: resultCommand, byRequestId: true, work: "Drawing", older: IMAGE_ORDERS.older,
  read: (view) => view, idOf: IMAGE_ORDERS.idOf,
};

const GONE = "The dashboard doesn't have this any more";

async function readPart(part: OrderPart, on: Pick<SwipeAdDeps, "get">): Promise<PartView | { bad: ApiResponse<unknown> }> {
  if (part.state === "taken") return { lost: `The request id ${part.id} already belongs to a different order, so these weren't made. Order them again with another --request id.` };
  if (part.state !== "started") return null;
  const res = await on.get(placeOf(part)).catch(() => null);
  if (!res) return { bad: { ok: false, status: 0, data: { error: NO_ANSWER } } };
  if (isGone(res)) return { lost: GONE };
  const view = viewIn<OrderView>(res);
  return view ? doorOf(part).read(view) : { bad: res };
}

/** The same deps, with the whole of a mixed order at its own address. A part that is done is read once. */
export function readingParts<T extends SwipeAdDeps>(on: T, orderId: string, name: string, partsNow: () => readonly OrderPart[]): T {
  const done = new Map<string, OrderView>();
  return { ...on, get: async (path: string) => {
    if (path !== MIXED.at(orderId)) return on.get(path);
    const parts = partsNow(), views: PartView[] = [];
    for (const part of parts) {
      const view = done.get(part.id) ?? await readPart(part, on);
      if (view && "bad" in view) return view.bad;
      if (view && !isLost(view) && view.isTerminal) done.set(part.id, view);
      views.push(view);
    }
    if (parts.every(({ state }) => state !== "sent") && views.every((view) => !view || isLost(view)) && views.some((view) => view && isLost(view) && view.lost === GONE)) {
      return { ok: false, status: 404, data: { error: "The dashboard doesn't have this order any more" } };
    }
    return { ok: true, status: 200, data: asOneOrder(orderId, name, parts, views) };
  } };
}

export interface Quoted { parts: OrderPart[]; cents: number; total: number; notes: string[]; /** The brand's own limit on one order, when it set one. */ brandCap?: number }

/** A part's refusal says whose it is when there are several. */
const about = (part: OrderPart, parts: readonly OrderPart[], why: string) => parts.length === 1 ? why : `${part.title}: ${why}`;

/** With the dashboard's count of the templates: a script can hold several ads, and a swipe-through story is five pictures. */
function countedIn(part: OrderPart, { tally }: Record<string, unknown>): OrderPart {
  const lines = isRecord(tally) && Array.isArray(tally.perLine) ? tally.perLine.filter(isRecord) : [];
  return { ...part, slots: part.slots.map((slot) => slot.kind !== "template" ? slot : { ...slot, count: numberOr(lines.find(({ key }) => key === slot.key)?.images) ?? slot.count }) };
}

/**
 * Asks what every part costs, which also checks every name and key in it. The first that can't be made stops them all.
 * With `priceOnly` nothing is made on the dashboard, not even their ad in the swipe library.
 */
export async function quoteParts(parts: readonly OrderPart[], body: PartBody, on: SwipeAdDeps, ads: ReadonlyMap<string, AdSource>, priceOnly: boolean): Promise<Quoted | { error: string }> {
  if (parts.some(({ swipe }) => swipe)) {
    // A dashboard from before swipes had a price would start one here.
    const res = await on.get(IMAGE_PATH).catch(() => null);
    if (!res || cutOrFault(res)) return { error: `${NO_ANSWER}. Try again in a minute.` };
    if (!isRecord(res.data) || !Array.isArray(res.data.takes)) return { error: res.status === 401 ? refusal(res) : "This dashboard can't take swipes in an order yet. Leave --swipe out, or swipe one ad at a time with: exodus swipe image" };
  }
  const quoted: Quoted = { parts: [], cents: 0, total: 0, notes: [] }, looked = new Set<AdSource>();
  const missingIn = async (source: AdSource, id: string) => {
    if (looked.has(source)) return null;
    looked.add(source);
    return notThere(id, on);
  };
  for (const asked of parts) {
    const source = ads.get(asked.id);
    // An order has opened its Top ads by now. A price only looks for them, once each.
    if (source?.kind === "top" && !asked.swipe!.adId) {
      const missing = await missingIn(source, source.topAd);
      if (missing) return { error: about(asked, parts, missing.error) };
    }
    const door = doorOf(asked), ask = (part: OrderPart) => postOnce(on, door.path, body(part, { preview: true }), cutOrFault);
    let part = asked, res = await ask(part);
    // An id is of the swipe library or of Top ads, and only the dashboard knows which.
    if (res.status === 403 && source?.kind === "id" && priceOnly) {
      const missing = await missingIn(source, source.swipeAdId);
      if (missing) return { error: about(part, parts, missing.error) };
      res = await ask({ ...part, swipe: { ...part.swipe!, adId: "" } });
    } else if (res.status === 403 && source?.kind === "id") {
      const found = await resolveAd({ kind: "top", topAd: source.swipeAdId }, on);
      if (isError(found)) return { error: `There's no ad ${source.swipeAdId} in your swipe library or in Top ads.` };
      part = { ...part, swipe: { ...part.swipe!, adId: found.swipeAdId } };
      res = await ask(part);
    }
    if (cutOrFault(res)) return { error: `${NO_ANSWER}. Try again in a minute.` };
    const data = isRecord(res.data) ? res.data : {}, cents = numberOr(data.maxCents);
    if (!res.ok || cents === null) return { error: about(part, parts, refusal(res, door.older)) };
    quoted.parts.push(countedIn(part, data));
    quoted.cents += cents;
    quoted.total += tallied(data) ?? numberOr(data.total) ?? 0;
    quoted.notes.push(...saidNotes(data));
    quoted.brandCap ??= numberOr(data.brandCap) ?? undefined;
  }
  return { ...quoted, parts: numbered(quoted.parts), notes: [...new Set(quoted.notes)] };
}

const notStarted = (part: OrderPart, parts: readonly OrderPart[], reason: string) =>
  part.slots.map((slot) => ({ aspect: slot.aspect, lineKey: keyIn(part, slot.key), what: whatIs(part, slot, parts), reason }));

/**
 * Sends the parts one after another and answers as one door would. Each goes out under its own id, so sending them all
 * again starts only what never started. Nothing after the first is sent when that one is refused, and nothing after one
 * that got no answer. That one is marked before it goes out: only a refusal of the one time it was sent clears it. A part
 * that had started, and isn't confirmed now, stays as `before` had it: what it is missing, and its price.
 */
export async function sendParts(orderId: string, asked: readonly OrderPart[], body: PartBody, { post, get, sleep, keep }: SendDeps & Pick<SwipeAdDeps, "get">, before: Partial<OrderRecord> = {}): Promise<ApiResponse<unknown>> {
  let parts = [...asked], silent = false, unconfirmed = false;
  const mark = (id: string, change: Partial<OrderPart>) => {
    parts = parts.map((one) => one.id === id ? { ...one, ...change } : one);
    keep({ parts });
  };
  const runs: object[] = [], failed: object[] = [], notes: string[] = [];
  const started = (part: OrderPart, missing: readonly { lineKey?: unknown; aspect?: unknown; reason?: unknown }[]) => {
    for (const slot of part.slots) {
      const lineKey = keyIn(part, slot.key), miss = missing.find((line) => line.lineKey === lineKey && line.aspect === slot.aspect);
      (miss ? failed : runs).push({ aspect: slot.aspect, lineKey, what: whatIs(part, slot, parts), ...(miss ? { reason: miss.reason } : {}) });
    }
  };
  const missed = (at: number, why: string, gone = false) => {
    const { state } = parts[at];
    unconfirmed ||= state === "sent" || (state === "started" && !gone && before.unconfirmed === true);
    if (state === "sent" && !silent) notes.push(why);
    if (state === "started") started(parts[at], gone ? [] : before.notStarted ?? []);
    if (!state || state === "taken") failed.push(...notStarted(parts[at], parts, why));
  };
  for (const [at, part] of asked.entries()) {
    if (silent) {
      missed(at, NO_ANSWER);
      continue;
    }
    let sends = 0;
    if (!part.state) mark(part.id, { state: "sent" });
    const once = (path: string, sent: unknown) => (sends++, post(path, sent));
    const door = doorOf(part), res = (part.state === "started" && await notThereNow(get, placeOf(part))) || await postOnce({ post: once, sleep }, door.path, body(part, {}), cutOrFault);
    const id = door.idOf(res), gone = !sends && isGone(res);
    if (!id) {
      if (at === 0 && !gone) return res;
      silent = cutOrFault(res);
      if (isRecord(res.data) && res.data.code === OTHER_ORDER) mark(part.id, { state: "taken" });
      else if (!part.state && sends === 1 && isRefusal(res)) mark(part.id, { state: undefined });
      missed(at, silent ? NO_ANSWER : refusal(res, door.older), gone);
      continue;
    }
    const data = isRecord(res.data) ? res.data : {};
    mark(part.id, { state: "started", cents: numberOr(data.maxCents) ?? part.cents, ...(part.swipe ? { swipe: { ...part.swipe, runId: id } } : {}) });
    unconfirmed ||= data.unconfirmed === true;
    notes.push(...saidNotes(data));
    started(part, (Array.isArray(data.failed) ? data.failed : []).filter(isRecord).map((line) => ({ ...line, lineKey: keyIn(part, String(line.lineKey)) })));
  }
  const cents = parts.reduce((sum, part) => part.state === "started" ? sum + (part.cents ?? 0) : sum, 0);
  return { ok: true, status: 201, data: { orderId, runs, failed, tally: { total: allOf(parts) }, maxCents: Math.max(cents, before.maxCents ?? 0), ...(unconfirmed ? { unconfirmed } : {}), ...(notes.length ? { notes: [...new Set(notes)] } : {}) } };
}
