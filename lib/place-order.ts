// Placing one paid order of pictures: `exodus image` for a script's, `exodus swipe image` for a remake of an ad. The
// record goes in the folder before the order goes out, so a command that was cut finds its order again instead of
// paying for a second one.
import type { ApiResponse } from "./client.js";
import { discardRefused, elsewhere, holdsAnother, openFolder, openingAlone, savedOrders, saveRecord, takeUp, type Home, type NotStarted, type OrderFolder, type OrderRecord } from "./image-order-folder.js";
import {
  CHECK_AGAIN, dollars, failed, follow, isGone, notStartedLine, olderDashboard, refusal, resultIn, sentence, unreadable, type Answer, type ImageOrderDeps, type OrderKind, type OrderView,
} from "./image-order-wait.js";
import { unconfirmedIn } from "./mixed-parts.js";
import { outsideLine } from "./outside-text.js";
import { cutOrFault, isRecord, postOnce, viewIn, type PostAndWaitDeps } from "./post-and-wait.js";

/** Above this the server asks for a yes. */
export const ASK_ABOVE_CENTS = 500;
/** A price before a script's pictures are made. The one at the end is the drawing alone, so this says it has the writing in it. */
export const withWriting = (cents: number) => `about ${dollars(cents)} with the writing`;
const RETRIES = "and retries can push it higher";
export const fullPrice = (cents: number) => `${withWriting(cents)}, ${RETRIES}`;

export const numberOr = (value: unknown) => typeof value === "number" ? value : null;
/** How many pictures the dashboard counted. */
export const tallied = ({ tally }: Record<string, unknown>) => (isRecord(tally) ? numberOr(tally.total) : null) ?? undefined;

export interface PictureOrder {
  kind: OrderKind;
  /** A request id of the member's own. */
  request?: string;
  out?: string;
  wait: boolean; timeoutMs: number;
  name: string;
  /** How many pictures, when the command knows before the dashboard has counted. */
  total?: number;
  /** What was asked, for the record. */
  asked: Record<string, unknown>;
  /** Tells this ask from every other one. */
  mark: string;
  /** What is sent, unless the order sends itself. */
  body?: (requestId: string) => unknown;
  /** Said when it starts, with what the server answered. */
  making?: (about: number | null, answer: Record<string, unknown>) => string;
  /** What else its record has from the start. An order of several kinds has the id it goes out under here. */
  record?: Partial<Pick<OrderRecord, "parts" | "places" | "requestId" | "wordsOpen">>;
  /** Sends such an order part by part, and answers as one door would. */
  send?: (deps: SendDeps) => Promise<ApiResponse<unknown>>;
  /** What was said about it already: said once. */
  told?: readonly string[];
  /** What is true when it can't have a folder, of an order that was sent before it got one. Without it nothing was made. */
  unsaved?: string;
  /** Told once the dashboard has taken the order, before its pictures are waited for. */
  started?: (folder: OrderFolder) => void;
  /** Goes on with the same order when another command opened it while this one was still looking things up. None when nothing had to be. */
  again?: (earlier: OrderFolder) => Promise<Answer>;
}

export interface SendDeps extends Pick<PostAndWaitDeps, "post" | "sleep"> {
  /** Writes what is known so far into the record. */
  keep: (change: Partial<OrderRecord>) => void;
}

/**
 * The order this command already started: the same request id, or the same ask while its pictures (or a whole ad's
 * words) haven't all been fetched. That has no time limit, since it may be made and paid for.
 */
export function earlierOrder(ask: Pick<PictureOrder, "kind" | "request" | "out" | "mark">, home: Home, deps: Pick<ImageOrderDeps, "cwd">): OrderFolder | undefined {
  return savedOrders(deps.cwd, ask.out, home, ask.kind.name).find(({ record }) => ask.request ? record.requestId === ask.request
    : (!record.finishedAt || record.wordsOpen) && record.fingerprint === ask.mark);
}

/**
 * An order that is in is looked at before it is sent again: one that is gone on the dashboard would be made, and paid
 * for, anew. Null when it is there, else what the dashboard said.
 */
export const notThereNow = async (get: ImageOrderDeps["get"], path: string): Promise<ApiResponse<unknown> | null> => {
  const res = await get(path).catch(() => null);
  if (viewIn(res)) return null;
  return res && !res.ok ? res : { ok: false, status: 0, data: {} };
};

/** How a member asks for a second set. Every kind takes --request; a picture changed, or made from others, has no --name. */
const apart = (kind: OrderKind) => kind.second ?? (kind.name ? "add --request with a new id of your own" : "give it its own --name");

function pickedUp(folder: OrderFolder, { request, kind, out }: PictureOrder, now: number, cwd: string): string {
  const { record } = folder, where = elsewhere(folder, cwd, out);
  const minutes = Math.round((now - Date.parse(record.startedAt)) / 60_000);
  const when = minutes < 1 ? "just now" : minutes < 120 ? `${minutes} minute${minutes === 1 ? "" : "s"} ago`
    : minutes < 48 * 60 ? `${Math.round(minutes / 60)} hours ago` : `${Math.round(minutes / 60 / 24)} days ago`;
  return `Picked up the order you started ${when}, so it's not made or paid for twice.` +
    `${record.notStarted?.length ? " Only what never started is started now." : ""}${where ? ` ${where}` : ""} For a second set, ${request ? "use another --request id" : apart(kind)}.`;
}

/** Sends the order, or picks up `before`, waits, and leaves its pictures in the folder. `on` is held to one brand. */
export async function placeOrder(order: PictureOrder, before: OrderFolder | undefined, home: Home, json: boolean, on: ImageOrderDeps): Promise<Answer> {
  const { kind, request, out, total, told = [], unsaved = "Nothing was made." } = order;
  if (!before && holdsAnother(on.cwd, out, home)) return failed(json, `${anotherBrands(out!)} ${unsaved}`);
  let folder: OrderFolder, earlier = before;
  try {
    folder = openingAlone(on.cwd, () => (earlier ??= earlierOrder(order, home, on)) ?? openFolder(on.cwd, out, {
      ...home, ...(kind.name ? { kind: kind.name } : {}), orderId: null, requestId: request ?? on.newId(), ...(request ? { ownId: true } : {}), ...order.record, name: order.name, asked: order.asked, ordered: total,
      fingerprint: order.mark, maxCents: null, startedAt: new Date(on.now()).toISOString(), finishedAt: null, pictures: [],
    }, on.now()));
    if (earlier) folder = earlier = takeUp(earlier);
  } catch {
    return failed(json, `${noFolder(out ?? on.cwd)} ${unsaved}`);
  }
  if (!before && earlier && order.again) return order.again(earlier);
  const getWith = (id: string) => resultIn(folder, id, kind, on.cwd);
  const again = earlier && pickedUp(earlier, order, on.now(), on.cwd);
  // With --request the server may still say the id is another order's.
  if (again && !request) on.say(again);
  const known = folder.record.orderId, noWords = folder.record.wordsOpen === true;
  let notes: string[] = [], isIn = !!known && !folder.record.notTaken;
  // Sending a known order again starts only what never started or was never confirmed, and is refused when it is another order now.
  // Before a whole ad's words are started for it, it says whether its pictures are still coming.
  if (!known || request || noWords || folder.record.unconfirmed || folder.record.notStarted?.length) {
    let sends = 0;
    const post = (path: string, body: unknown) => {
      sends++;
      return on.post(path, body as object);
    };
    const keep = (change: Partial<OrderRecord>) => void (folder = saveRecord(folder, change));
    const res = order.send ? await order.send({ post, sleep: on.sleep, keep })
      : (known && await notThereNow(on.get, kind.at(known))) || await postOnce({ post, sleep: on.sleep }, kind.path, order.body?.(folder.record.requestId), cutOrFault);
    const data = isRecord(res.data) ? res.data : {};
    const orderId = kind.idOf(res);
    if (known && !orderId && data.code !== OTHER_ORDER) {
      const why = cutOrFault(res) ? "The dashboard didn't answer." : refusal(res, kind.older);
      // Under an id of the member's own, what was asked now can be something else than what that order made.
      if (request && folder.record.fingerprint !== order.mark) {
        return failed(json, `${why} Nothing was made. The request id ${request} is of an order you made before, so give this one another --request id. The pictures of that order: ${getWith(known)}`, { requestId: request });
      }
      on.say(`Nothing more was started: ${why}`);
      // Nobody pays for the words of pictures that are gone.
      if (noWords && isGone(res)) isIn = false;
    } else if (!orderId) {
      // Only a refusal of the one time it was sent says that nothing was made. Anything else leaves that open.
      const clear = isRefusal(res), only = clear && !earlier && sends === 1 && discardRefused(folder);
      if (data.code === OTHER_ORDER) return otherOrder(folder.record.requestId, order, json, earlier && getWith);
      return clear && (only || data.code === "needs_yes") ? refused(res, data, order, json) : unclear(res, data, folder.record.requestId, order, json, getWith);
    } else {
      const notStarted = whatFailed(data);
      const ordered = total ?? tallied(data) ?? folder.record.ordered;
      // A run that failed for good answers with its id too, to be read: nothing more is started for it, and only words that have a run are waited for.
      isIn = res.ok || (isIn && !noWords);
      folder = saveRecord(folder, { ...home, orderId, maxCents: numberOr(data.maxCents) ?? folder.record.maxCents, ordered, notStarted, unconfirmed: data.unconfirmed === true || undefined, finishedAt: null, notTaken: !isIn || undefined, ...(isIn ? {} : { wordsOpen: undefined }) });
      if (again && request) on.say(again);
      if (!known && order.making) on.say(order.making(folder.record.maxCents, data));
      notes = saidNotes(data);
      for (const line of [...saidOnce(notStarted), ...unconfirmedIn(folder.record.parts), ...notes.filter((note) => !told.includes(note))]) on.say(line);
    }
  }
  const orderId = folder.record.orderId!;
  if (isIn) order.started?.(folder);
  if (!order.wait && isIn) return underWay(orderId, folder, notes, getWith(orderId), json);
  on.say(`Folder: ${folder.dir}`);
  on.say(`If this stops early nothing is lost. Get the pictures with: ${getWith(orderId)}`);
  return follow(orderId, folder, order.timeoutMs, json, on, kind, [...told, ...notes]);
}

/** Gets the pictures of an order made earlier, into its own folder or a new one. `view` is the first look at it; `timeoutMs` 0 takes no other. */
export async function collect(
  view: OrderView, saved: OrderFolder[], out: string | undefined, home: Home, timeoutMs: number, json: boolean, on: ImageOrderDeps, kind: OrderKind,
): Promise<Answer> {
  const { orderId } = view, now = on.now();
  let folder = saved.find(({ record }) => (record.orderId ?? record.requestId) === orderId);
  if (!folder && holdsAnother(on.cwd, out, home)) return failed(json, anotherBrands(out!));
  try {
    folder = folder ? saveRecord(folder, { ...home, orderId }) : openFolder(on.cwd, out, {
      ...home, ...(kind.name ? { kind: kind.name } : {}), orderId, requestId: orderId, name: outsideLine(view.name) || "pictures", asked: { count: view.asked },
      fingerprint: "", maxCents: null, startedAt: new Date(now).toISOString(), finishedAt: null, pictures: [],
    }, now);
  } catch {
    return failed(json, noFolder(out ?? on.cwd));
  }
  const where = elsewhere(folder, on.cwd, out);
  if (where) on.say(where);
  return follow(orderId, folder, timeoutMs, json, on, kind, [], view);
}

export const anotherBrands = (out: string) => `${out} already holds another brand's pictures. Choose another folder with --out <folder>.`;
export const noFolder = (where: string) => `Can't make a folder for the pictures in ${where}. Choose another one with --out <folder>.`;

/** The server's word for a request id that already made a different order. */
export const OTHER_ORDER = "other_order";
/** `getWith` is the command that gets an order's pictures, when the folder of that order is known. */
export function otherOrder(requestId: string, { request, kind }: Pick<PictureOrder, "request" | "kind">, json: boolean, getWith = kind.result): Answer {
  return failed(json, `The request id ${requestId} already belongs to a different order, so nothing was started. ` +
    `${request ? "Use another --request id, or leave it out." : kind.name ? "Add --request with a new id of your own." : "Give this one its own --name."}${kind.byRequestId ? ` The pictures of that order: ${getWith(requestId)}` : ""}`,
    { code: OTHER_ORDER, requestId });
}

function underWay(orderId: string, folder: OrderFolder, notes: string[], next: string, json: boolean): Answer {
  const missing = saidOnce(folder.record.notStarted), unsure = unconfirmedIn(folder.record.parts), error = [...unsure, ...(unsure.length ? [CHECK_AGAIN] : [])].join(" ");
  return { code: error ? 1 : 0, lines: json ? [JSON.stringify({ ok: !error, ...(error ? { error } : {}), orderId, status: "running", asked: folder.record.ordered, folder: folder.dir, maxCents: folder.record.maxCents, next,
    ...(missing.length ? { missing } : {}), ...(notes.length ? { notes } : {}) })]
    : [`The pictures are being made. Get them with: ${next}`, `They go in: ${folder.dir}`, ...(error ? [error] : [])] };
}

/** Why an order needs a yes, or null. `brandCap` is the brand's own limit on one order, when it set one. */
export function needsYes(cents: number, count: number, brandCap?: number | null): string | null {
  const over = [
    ...(cents > ASK_ABOVE_CENTS ? [`over ${dollars(ASK_ABOVE_CENTS)}`] : []),
    ...(brandCap != null && count > brandCap ? [`more than the ${brandCap} pictures this brand makes at once`] : []),
  ];
  return over.join(" and ") || null;
}
/** `command` makes them at this price, for a kind that has one. */
export function nextStep(over: string | null, command?: string): string {
  if (over) return `It needs a yes, because that is ${over}: if the price is fine, ${command ? `run: ${command}` : "run it with --yes in place of --price."}`;
  return command ? `To make them, run: ${command}` : "Run it without --price to make them.";
}

/** What a preview answered. `asked` names the pictures, given how many and for which brand. `costs` says the price. */
export function priceOnly(res: ApiResponse<unknown>, asked: (total: number, brand: string | null) => string, total: number | undefined, json: boolean, older?: string,
  costs = (cents: number) => `about ${dollars(cents)}, ${RETRIES}`, command?: string): Answer {
  const data = isRecord(res.data) ? res.data : {};
  const maxCents = numberOr(data.maxCents);
  if (cutOrFault(res)) return failed(json, "The dashboard didn't answer. Nothing was made. Try again in a minute.");
  if (!res.ok || maxCents === null) return failed(json, `${refusal(res, older)} Nothing was made.`);
  const count = tallied(data) ?? total ?? 0;
  const notes = saidNotes(data);
  const brand = typeof data.brand === "string" ? data.brand : null;
  // The dashboard's own word on that goes first, where it gives one.
  const over = data.needsYes === false ? null : needsYes(maxCents, count, numberOr(data.brandCap)) ?? (data.needsYes ? "above the limit" : null);
  if (json) return { code: 0, lines: [JSON.stringify({ ok: true, preview: true, brand, asked: count, maxCents, needsYes: over !== null, ...(notes.length ? { notes } : {}) })] };
  return { code: 0, lines: [`${asked(count, brand)}: ${costs(maxCents)}. Nothing was made. ${nextStep(over, command)}`, ...notes] };
}

/** The lines that didn't start. `some`: others of that shape did. */
function whatFailed({ failed: lines, runs }: Record<string, unknown>): NotStarted[] {
  const started = Array.isArray(runs) ? runs.filter(isRecord) : [];
  return (Array.isArray(lines) ? lines.filter(isRecord) : []).map(({ aspect, reason, lineKey, what }) => ({
    aspect: String(aspect), reason: String(reason), ...(typeof lineKey === "string" ? { lineKey } : {}), ...(typeof what === "string" ? { what } : {}),
    ...(started.some((run) => typeof what === "string" ? run.what === what : run.aspect === aspect) ? { some: true } : {}),
  }));
}
const saidOnce = (notStarted: NotStarted[] = []) => [...new Set(notStarted.map(notStartedLine))];

export const saidNotes = ({ notes }: Record<string, unknown>) => Array.isArray(notes) ? notes.map((note) => sentence(outsideLine(note, 600))) : [];

function refused(res: ApiResponse<unknown>, data: Record<string, unknown>, { total, kind }: PictureOrder, json: boolean): Answer {
  const maxCents = numberOr(data.maxCents);
  if (data.code !== "needs_yes" || maxCents === null) return failed(json, `${refusal(res, kind.older)} Nothing was made.`);
  return failed(json, [`${refusal(res, kind.older)} To do that, run the same command with --yes.`, ...saidNotes(data)].join(" "), { needsYes: true, asked: total ?? tallied(data), maxCents });
}

/** A refusal in words the command could read. */
export const isRefusal = (res: ApiResponse<unknown>) => olderDashboard(res) || (!res.ok && !cutOrFault(res) && !unreadable(res));

export const SAME_AGAIN = "Run the same command again: it picks up the same order and never pays twice.";
/** No answer, one that can't be read, or a fault on the server: the order may be in, so the record stays and the same command finds it. */
function unclear(res: ApiResponse<unknown>, data: Record<string, unknown>, requestId: string, { kind, send }: PictureOrder, json: boolean, getWith: (id: string) => string): Answer {
  const line = Array.isArray(data.failed) ? data.failed.find(isRecord) : undefined;
  const said = line?.reason ?? (res.status >= 500 && !unreadable(res) ? data.error : undefined);
  if (typeof said === "string") return failed(json, `${sentence(outsideLine(said, 600))} ${SAME_AGAIN}`, { requestId });
  const why = cutOrFault(res) ? "The dashboard didn't answer, so the order may have started."
    : isRefusal(res) ? `${refusal(res, kind.older)} An earlier try may have started.`
    : "The dashboard's answer couldn't be read, so the order may have started.";
  return failed(json, `${why} ${SAME_AGAIN}${kind.byRequestId && !send ? ` Or get its pictures with: ${getWith(requestId)}` : ""}`, { mayHaveStarted: true, requestId });
}
