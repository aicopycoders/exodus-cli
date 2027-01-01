// One press that makes pictures of a page, the same for `exodus image page make` and `more`: the price first, then the
// order at that price, waited for and saved like those of `exodus swipe image` and `exodus image` (lib/place-order.ts).
import path from "node:path";
import type { ApiResponse } from "../lib/client.js";
import { canOpen, everyOrder, holdsAnother, ordersIn, savedOrders, savePicture, type Home, type OrderFolder } from "../lib/image-order-folder.js";
import { dollars, failed, heldTo, refusal, typed, type Answer, type OrderKind } from "../lib/image-order-wait.js";
import { isRefusal, needsYes, noFolder, placeOrder, priceOnly, SAME_AGAIN, saidNotes } from "../lib/place-order.js";
import { EDITS } from "../lib/picture-edits-order.js";
import { cutOrFault, isRecord, postOnce } from "../lib/post-and-wait.js";
import { isLocalPath } from "../lib/read-bytes.js";
import type { ReadOptions } from "../lib/strict-options.js";
import { isError } from "../lib/text-flag.js";
import { NO_ID, tooMany } from "./image-page-ask.js";
import { noWork, pageOf, workIn, workPath, withWork, type PageDeps } from "./image-page-door.js";
import { amountOrdered, notesOn, several, type Amount, type WorkOrder, type WorkView } from "./image-page-lines.js";

const WAIT_MS = 20 * 60_000;
/** The options of a press beside its own. */
export const PRESS_OPTIONS = { takes: ["out", "quote"], switches: ["price", "yes", "no-wait", "json"] };

/** What is pressed. */
export interface Press {
  /** The door, and what it is asked beside the price. */
  door: "make" | "more"; ask?: object;
  /** What it makes with the picks of the page as it was read. */
  amount: Amount;
  /** How its orders are read. */
  kind: OrderKind;
  /** Said with every price, beside the dashboard's own notes. */
  note?: string;
  /** Said when the price was for something else. */
  changed: string;
  /** The price in words, and the same once it is being made. */
  costs: (cents: number) => string; paid: (cents: number) => string;
}

/** The dashboard's price. `quote` is short for the picks it is for and `seen` is the door's own count of its orders: the two
 *  together are one order for ever, whoever started it. `words`: the member's own direction that is in it. `making`: that
 *  order is being made now, so its price gets its pictures, and starts what never started of it. `notes`: what a pick won't reach. */
interface Price { count: number; maxCents: number; needsYes: boolean; quote: string; seen: number; words: string | null; making?: true; brandCap?: number; notes?: string[] }
function priceIn({ data }: ApiResponse<unknown>): Price | undefined {
  if (!isRecord(data) || data.state !== "price") return undefined;
  const price = data as unknown as Price;
  return price.making ? { ...price, needsYes: false } : price;
}

/** The work as it is on the page now. */
type Look = () => Promise<WorkView | null>;
/** One press on one page. `command` is the one that comes back here, without its price. */
interface Here { command: string; work: WorkView; press: Press; out?: string; json: boolean; look: Look }

const askDoor = (on: Parameters<typeof postOnce>[0], { work, press }: Here, body: object) => postOnce(on, `${workPath(work.id)}/${press.door}`, { ...press.ask, ...body }, cutOrFault);

const saidQuote = ({ quote, seen }: Price) => `${quote}-${seen}`;
function readQuote(said: string): { quote: string; seen: number } | null {
  const [, quote, seen] = /^(\w+)-(\d+)$/.exec(said) ?? [];
  return quote ? { quote, seen: Number(seen) } : null;
}
/** The command that makes the pictures at one price. */
const commandAt = (price: Price, { command, out }: Here, cwd: string) =>
  `${command} --quote ${saidQuote(price)}${price.needsYes ? " --yes" : ""}${out === undefined ? "" : ` --out ${typed(path.resolve(cwd, out), cwd)}`}`;

const noted = (price: Price, { note }: Press): Price => note ? { ...price, notes: [...(price.notes ?? []), note] } : price;
const inWords = ({ total, words }: Amount) => `${several(total)}, ${words}`;
const beingMade = (next: string) => `already being made, so there's nothing new to order. A second set needs a new price once this one is in. To get this one, and make anything of it that couldn't start, run: ${next}`;

/** What is picked, without the addresses of its pictures: those are new on every read. */
const picksOf = ({ picks }: WorkView) => JSON.stringify(picks, (key, value: unknown) => key === "url" ? undefined : value);
/** The price of what is picked, with the page as it was read after it. `isIts`: that page still has the picks it is for. */
interface Asked { res: ApiResponse<unknown>; price?: Price; after: WorkView | null; isIts: boolean }
/** Asked once more when something else was clicked around it. */
async function askPrice(here: Here, on: PageDeps, work = here.work, asks = 2): Promise<Asked> {
  const res = await askDoor(on, here, {}), price = priceIn(res), after = await here.look();
  // What `more` makes is in its own command.
  const isIts = !price || !after || here.press.door === "more" || (picksOf(work) === picksOf(after) && price.words === after.picks.direction);
  return isIts || asks === 1 ? { res, price, after, isIts } : askPrice(here, on, after, asks - 1);
}
/** A price, and the command that goes with it. `now` is what is pressed on the page as it was read after it. */
function priced({ res, price, isIts }: Asked, now: Press, here: Here, cwd: string): Answer {
  const { amount, kind, costs } = now, asked = (count: number) => !isIts ? `${several(count)}, before the picks changed` : amount.total === count ? inWords(amount) : several(count);
  if (price?.making) {
    return { code: 0, lines: [here.json ? JSON.stringify({ ok: true, preview: true, making: true, asked: price.count, needsYes: false }) : `${asked(price.count)}: ${beingMade(commandAt(price, here, cwd))}`] };
  }
  return priceOnly(price && isIts ? { ...res, data: noted(price, now) } : res, asked, price?.count, here.json, kind.older, costs, price && commandAt(price, here, cwd));
}

/** `isOnce`: the press was sent one time, so no other try of it can be in. */
function question(price: Price, now: Press, here: Here, quote: string, isOnce: boolean, cwd: string): Answer {
  const { count, maxCents, brandCap } = price, next = commandAt(price, here, cwd), notes = saidNotes({ ...noted(price, now) });
  const costs = `${count === 1 ? "costs" : "cost"} ${now.costs(maxCents)}.`, changed = `${now.changed}, ${isOnce ? "so nothing was made" : "and an earlier try may have started the pictures it was for"}.`;
  if (price.making) return failed(here.json, `${changed} What is picked now is ${beingMade(next)}`, { making: true, needsYes: false, asked: count, quote: saidQuote(price), next });
  const why = quote !== price.quote ? `${changed} ${several(count)} now ${costs}`
    : `${several(count)} ${costs} That is ${needsYes(maxCents, count, brandCap) ?? "above the limit"}, so nothing was made.`;
  const { code, lines } = failed(here.json, `${why} If the price is fine, run: ${next}`, { needsYes: price.needsYes, asked: count, maxCents, quote: saidQuote(price), next, ...(notes.length ? { notes } : {}) });
  return { code, lines: here.json ? lines : [...lines, ...notes] };
}

/** The numbers that the page gives to these orders. The picture that is changed is number 1. */
const numbersIn = (orders: WorkOrder[], { goal }: WorkView) => orders.reduce((sum, { total }) => sum + total, goal === "change" ? 1 : 0);
const isMaking = ({ status }: WorkOrder) => status === "waiting" || status === "running";

const LOOKS = 3;
/** The number each picture has on the page, asked again for one that came in since and when no answer came. */
function pageNumbers(look: Look, sleep: PageDeps["sleep"]): (imageId: string) => Promise<number> {
  let numbers = new Map<string, number>();
  return async (imageId) => {
    for (let looks = 0; !numbers.has(imageId); looks++) {
      // Not saved, which the command says at its end: under another number "change 3" would be another picture than the page's 3.
      if (looks === LOOKS) throw Error("The page didn't say its number.");
      if (looks) await sleep(2000 * looks);
      numbers = new Map((await look())?.orders.flatMap(({ pictures }) => pictures.map((picture) => [picture.id, picture.no] as const)));
    }
    return numbers.get(imageId)!;
  };
}
/** The door answers with the order's id, also for a run that failed for good, which is there to be read. */
const startedId: OrderKind["idOf"] = ({ ok, status, data }) => {
  const id = isRecord(data) && (ok || status === 409) ? data.id ?? data.runId : null;
  return typeof id === "string" ? id : null;
};

/** The press's own kind of order, on the page: files keep the page's numbers, and only this command knows those. */
function onPage({ command, press, look }: Here, again: string, sleep: PageDeps["sleep"]): OrderKind {
  const numberOf = pageNumbers(look, sleep);
  return {
    ...press.kind, idOf: startedId, second: `run ${command} when this one is in`, ownPage: true, byRequestId: false, result: () => again,
    save: async (folder, { imageId, label }, bytes) =>
      savePicture(folder, imageId, label, bytes, { from: await numberOf(imageId) - (folder.record.numbersFrom ?? 1) + 1, count: 1 }),
  };
}

/** One folder for a page, so every order's files go on from the last one's numbers, as they do on the page. */
const folderOf = ({ out, work }: Here, home: Home, cwd: string) => out ?? everyOrder(cwd, undefined, home).find(({ record }) => record.asked.workId === work.id)?.dir;
/** Whether its pictures have numbers that a page's would get. A change keeps the number of the picture it was made from. */
const isNotOf = (workId: string) => ({ record: { kind, from, asked } }: OrderFolder) => asked.workId !== workId && (kind !== EDITS.name || from !== undefined);
/** Why the pictures can't go in their folder, or null: looked at before anything is sent. */
function noRoom(here: Here, home: Home, cwd: string): string | null {
  const dir = folderOf(here, home, cwd);
  if (dir !== undefined && (ordersIn(path.resolve(cwd, dir)).some(isNotOf(here.work.id)) || holdsAnother(cwd, dir, home))) return `${here.out ?? path.relative(cwd, dir)} already holds other pictures. Choose another folder with --out <folder>.`;
  return canOpen(cwd, dir) ? null : noFolder(here.out ?? cwd);
}

interface Go { quote: string; seen: number; yes: boolean; wait: boolean; home: Home }
const markOf = ({ work }: Here, { quote, seen }: Go) => `${work.id} ${quote}-${seen}`;
/** The order that a press at this price was, on the page. */
const ownOf = ({ orders }: WorkView, { quote, seen }: Go) => orders.find(({ presses }) => presses.includes(`${seen}-${quote}`));
const elsewhereWith = ({ command }: Here, { quote, seen }: Go) => `The order went through: its pictures are made on the page. Get them with: ${command} --quote ${quote}-${seen} --out <folder>`;
/** `orderId` is the page's name for what was made, or null when nothing was. */
async function order(here: Here, now: (work: WorkView) => Press, go: Go, on: PageDeps): Promise<{ answer: Answer; orderId: string | null }> {
  const { command, work, press, json, look } = here, { id, name } = work, { quote, seen, yes, wait, home } = go, mark = markOf(here, go);
  let sends = 0;
  const post: PageDeps["post"] = (...asked) => { sends++; return on.post(...asked); };
  const answered = await askDoor({ ...on, post }, here, { confirm: yes, quote, seen }), after = (await look()) ?? work, own = ownOf(after, go);
  // The answer to an earlier try can be lost and this one a refusal: the page knows the order all the same.
  const res = own && startedId(answered) === null ? { ok: true, status: 200, data: { id: own.id } } : answered, price = priceIn(res);
  if (price) return { answer: question(price, now(after), here, quote, sends === 1, on.cwd), orderId: null };
  const kind = onPage(here, `${command} --quote ${quote}-${seen}`, on.sleep), orderId = kind.idOf(res), saved = savedOrders(on.cwd, here.out, home, kind.name);
  // The dashboard knows the order of every price that was ever pressed. The record is found by it, or by the press when no answer comes.
  const before = saved.find(({ record }) => orderId !== null && record.orderId === orderId) ?? saved.find(({ record }) => record.fingerprint === mark);
  if (!before && isRefusal(res) && orderId === null) {
    const why = refusal(res, kind.older);
    return { answer: sends === 1 ? failed(json, `${why} Nothing was made.`) : failed(json, `${why} An earlier try may have started. ${SAME_AGAIN}`, { mayHaveStarted: true }), orderId };
  }

  const { orders } = after, at = orders.findIndex((one) => one.id === (orderId ?? before?.record.orderId)), there = at < 0 ? undefined : orders[at];
  const pictures = there ? amountOrdered(there) : press.amount, wasThere = work.orders.some((one) => one.id === orderId), { count, maxCents } = isRecord(res.data) ? res.data : {};
  // The door says how many only when it started something: here what the queue didn't take before.
  const isRest = wasThere && count !== undefined;
  if (isRest) on.say(`Making the rest of ${inWords(pictures)}: ${press.paid(Number(maxCents))} for all of them.`);
  const answer = await placeOrder({
    // What is made already is fetched at once.
    kind, out: folderOf(here, home, on.cwd), mark, timeoutMs: WAIT_MS, name, asked: { workId: id }, wait: wait || (there !== undefined && !isMaking(there)),
    unsaved: orderId !== null ? elsewhereWith(here, go) : "The order may have started. Run the same command with another folder: it picks up the same order and never pays twice.",
    send: async ({ keep }) => {
      keep({ numbersFrom: 1 + numbersIn(there ? orders.slice(0, at) : work.orders, work), places: pictures.total, ordered: pictures.total });
      return res;
    },
    making: isRest ? undefined : (about) => {
      const said = inWords(pictures);
      if (before || !wasThere || !there) return `Making ${said}${about === null ? "" : `, for ${press.paid(about)}`}.`;
      const already = isMaking(there) ? "already being made" : there.status === "done" ? "made already" : "ordered already";
      return `${said}, ${there.total === 1 ? "was" : "were"} ${already}${sends === 1 ? ", so nothing more was started or paid for" : ""}. For a second set, run ${command}${isMaking(there) ? " once this one is in" : ""}.`;
    },
  }, before, home, json, on);
  return { answer, orderId };
}

/**
 * Says the price, or makes the pictures at the one that was said. `own` is what the command has beside the page's id and
 * PRESS_OPTIONS, as it is typed, and `pressOf` what it means on this page.
 */
export async function pressOn(
  options: ReadOptions, verb: Press["door"], own: string, pressOf: (work: WorkView, on: PageDeps) => Press | { error: string }, json: boolean, deps: PageDeps,
): Promise<Answer> {
  const { values: { out, quote: said }, on: flags, words: [id, extra] } = options, command = `exodus image page ${verb} ${id}${own}`;
  if (!id) return failed(json, NO_ID);
  if (extra !== undefined) return failed(json, tooMany(extra));
  if (out !== undefined && !isLocalPath(out)) return failed(json, "--out takes a folder on this computer.");
  if (flags.has("yes") && said === undefined) return failed(json, `--yes is for a price that was said, so it goes with --quote. For the price and the whole command: ${command}`);
  const quoted = said === undefined ? undefined : readQuote(said);
  if (quoted === null) return failed(json, `"${said}" isn't a whole price. For one, and the command that makes them at it: ${command}`);
  const brand = await deps.whose();
  if (isError(brand)) return failed(json, brand.error);
  const read = () => deps.get(workPath(id), brand).catch(() => null), look = async () => workIn(await read()), first = await read(), work = workIn(first);
  if (!work) return noWork(first, json);
  // The page's own door knows the brand from the key, and takes nothing it doesn't know.
  const on: PageDeps = { ...heldTo(deps, brand), post: (to, body) => deps.post(to, body, brand) };
  const press = pressOf(work, on), page = pageOf(deps, id);
  if (isError(press)) return failed(json, press.error);
  const here: Here = { command, work, press, out, json, look }, home = { dashboard: on.dashboardUrl, workspaceId: brand.workspaceId };
  const go = quoted && { ...quoted, yes: flags.has("yes"), wait: !flags.has("no-wait"), home };
  // An order that has its folder already goes on in that one.
  const isKnown = go && savedOrders(deps.cwd, out, home, press.kind.name).some(({ record }) => record.fingerprint === markOf(here, go));
  const full = isKnown ? null : noRoom(here, home, deps.cwd);
  if (full) return failed(json, `${full} ${go && ownOf(work, go) ? elsewhereWith(here, go) : "Nothing was made."}`);
  // A page keeps its goal, so what could be pressed on it still can.
  const now = (after: WorkView) => { const next = pressOf(after, on); return isError(next) ? press : next; };
  if (!go || flags.has("price")) {
    const asked = await askPrice(here, on), { price, after } = asked;
    // Only the page as it is after the price has the picks it is for.
    if (!after) return noWork(null, json);
    return withWork(priced(asked, now(after), here, deps.cwd), after, page, json, { quote: price && saidQuote(price), next: price && commandAt(price, here, deps.cwd), ...(asked.isIts ? {} : { picksChanged: true }) });
  }
  const { answer, orderId } = await order(here, now, go, on);
  const end = (await look()) ?? work, made = end.orders.find((one) => one.id === orderId);
  // What the order's own answer didn't say already.
  const without = json || !made ? [] : notesOn(made).filter((note) => !answer.lines.includes(note));
  return withWork({ ...answer, lines: [...answer.lines, ...without] }, end, page, json);
}

/** What a price is called where nothing is written first. */
export const PLAIN_PRICE: Pick<Press, "costs" | "paid"> = { costs: (cents) => `about ${dollars(cents)}, and retries can push it higher`, paid: (cents) => `about ${dollars(cents)}` };
