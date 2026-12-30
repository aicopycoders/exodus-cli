// An order of several kinds, as the parts it is sent in: each script's pictures are one order at the order door, each
// ad's swipes one swipe. Every picture has its number before anything is sent, so a part that comes in first, late or
// not at all moves nobody else's. Here: those numbers, and the parts read back as one order.
import { createHash } from "node:crypto";
import { linesOf, type KindOrdered, type OrderType } from "./image-order-lines.js";
import type { OrderPicture, OrderRun, OrderView } from "./image-order-wait.js";

export type Levels = { level: string; count: number }[];
/** The numbers of one line in one shape: `count` of them, from `from`, which counts from 1. */
export interface Slot { key: string; aspect: string; kind: OrderType | "swipe"; from: number; count: number }
export interface OrderPart {
  /** What it goes out under. Sent again under the same id, it is the same order. */
  id: string;
  /** The script or the ad, as the member knows it. */
  title: string;
  slots: Slot[];
  /** None until it is sent, or when it was turned down. "sent" got no clear answer, so it may be made and paid for. */
  state?: "sent" | "started" | "taken";
  /** The price the dashboard gave when it started. A record from before this was kept only has the whole order's. */
  cents?: number;
  /** Their ad in the swipe library, and the run that remakes it once the dashboard has named one. */
  swipe?: { adId: string; levels: Levels; aspect?: string; runId?: string };
}

const MANY: Record<Slot["kind"], string> = {
  native: "native pictures", "copy-derived": "copy-derived pictures", template: "templates", meme: "memes", "visual-format": "visual formats", swipe: "swipes",
};
/** After a number in a list: "8 native, 2 memes". */
export const inList = (kind: Slot["kind"], count: number) =>
  `${count} ${kind === "native" || kind === "copy-derived" ? kind : count === 1 ? MANY[kind].slice(0, -1) : MANY[kind]}`;
export const totalOf = ({ slots }: Pick<OrderPart, "slots">) => slots.reduce((sum, { count }) => sum + count, 0);
export const allOf = (parts: readonly OrderPart[]) => parts.reduce((sum, part) => sum + totalOf(part), 0);

/** The longest request id the dashboard takes. */
const LONGEST_ID = 100;
/** The id of the nth part, always the same one. A long id is cut short, with a mark of the whole of it. */
function idOf(baseId: string, n: number): string {
  const id = n === 1 ? baseId : `${baseId}-${n}`;
  return id.length <= LONGEST_ID ? id : `${baseId.slice(0, 60)}-${createHash("sha256").update(baseId).digest("hex").slice(0, 24)}-${n}`;
}

/** Every picture gets its number, one part after another. */
export function numbered(parts: readonly OrderPart[]): OrderPart[] {
  let next = 1;
  const take = (count: number) => { const from = next; next += count; return from; };
  return parts.map((part) => ({ ...part, slots: part.slots.map((slot) => ({ ...slot, from: take(slot.count) })) }));
}

/**
 * The parts of an order, every picture numbered: a script's kinds in the order they were asked for, then the swipes. A
 * kind without a count holds none yet: the dashboard says how many when it is asked for the price.
 */
export function numberParts(
  baseId: string, scripts: readonly { title: string }[], kinds: readonly KindOrdered[],
  swipes: readonly { title: string; adId: string; levels: Levels; aspect?: string }[], aspects: string[],
): OrderPart[] {
  let sent = 0;
  const id = () => idOf(baseId, ++sent);
  return numbered([
    ...scripts.map(({ title }) => ({ id: id(), title, slots: kinds.flatMap((kind) => linesOf({ ...kind, aspects }).flatMap(({ key, count = 0, aspects: shapes }) =>
      shapes.map((aspect) => ({ key, aspect, kind: kind.type, from: 0, count })))) })),
    ...swipes.map(({ title, ...swipe }) => {
      const count = swipe.levels.reduce((sum, level) => sum + level.count, 0);
      return { id: id(), title, slots: [{ key: "swipe", aspect: swipe.aspect ?? "as theirs", kind: "swipe" as const, from: 0, count }], swipe };
    }),
  ]);
}

/** Which pictures a slot holds: "memes", "native pictures for ad-2.txt", "swipes of their-ad.png". */
export function whatIs({ title, swipe }: OrderPart, { kind, count }: Pick<Slot, "kind" | "count">, parts: readonly OrderPart[]): string {
  if (swipe) return `${count === 1 ? "swipe" : "swipes"} of ${title}`;
  return parts.filter((part) => !part.swipe).length > 1 ? `${MANY[kind]} for ${title}` : MANY[kind];
}
/** The pictures that may be made and paid for already, though the dashboard never said so. */
export const unconfirmedIn = (parts: readonly OrderPart[] = []): string[] => [...new Set(parts.filter(({ state }) => state === "sent")
  .flatMap((part) => part.slots.map((slot) => `The dashboard hasn't confirmed the ${whatIs(part, slot, parts)} yet.`)))];
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
/** A line's name in the whole order: two scripts have the same lines. */
export const keyIn = ({ id }: OrderPart, key: string) => `${id}/${key}`;

/** One part as the dashboard told it, null when it never started or isn't confirmed, or why its pictures won't come. */
export type PartView = OrderView | { lost: string } | null;
export const isLost = (view: PartView): view is { lost: string } => view !== null && "lost" in view;
/** The status of a part that got no clear answer, and of an order that has nothing else left to wait for. */
export const UNCONFIRMED = "unconfirmed";
interface Seen { part: OrderPart; slot: Slot; runs: OrderRun[]; images: OrderPicture[] }

function seenIn(part: OrderPart, told: PartView, parts: readonly OrderPart[]): Seen[] {
  const lost = isLost(told) ? told.lost : null, view = isLost(told) ? null : told;
  return part.slots.map((slot) => {
    const what = whatIs(part, slot, parts), lineKey = keyIn(part, slot.key), about = { [part.swipe ? "ad" : "script"]: part.title, kind: slot.kind };
    const mine = (view?.runs ?? []).filter((run) => part.swipe || (run.lineKey === slot.key && run.aspect === slot.aspect));
    const labelled = (text: string | null) => text && `${capital(what)}: ${text}`;
    const runs: OrderRun[] = mine.length ? mine.map((run) => ({ ...run, status: view!.isTerminal || !part.swipe ? run.status : "running", aspect: slot.aspect, lineKey, what, order: part.id, error: labelled(run.error), note: labelled(run.note) }))
      : [{ runId: null, engine: slot.kind, aspect: slot.aspect, lineKey, status: part.state === "sent" ? UNCONFIRMED : "failed", asked: slot.count, done: 0, error: labelled(lost), note: null, what, order: part.id, ...(lost ? { lost: true } : {}) }];
    const images = (view?.images ?? []).filter(({ runId }) => part.swipe || mine.some((run) => run.runId === runId)).map((image) => ({
      ...image, heading: `${capital(what)}:`, numbers: image.story ? slot.from + image.story.place - 1 : slot, about: { lines: linesUnder(part, image), json: { ...about, ...image.about?.json } },
    }));
    return { part, slot, runs, images };
  });
}

/** What changed on every line of a swipe is in --json: under the files of a long list only its angle is said. */
const linesUnder = ({ swipe }: OrderPart, { about }: OrderPicture) => (about?.lines ?? []).filter((line) => !swipe || /^Angle: /.test(line));

function stands(seen: readonly Seen[]): { kind: Slot["kind"]; asked: number; done: number; coming: number; notStarted: number; unconfirmed: number }[] {
  return [...new Set(seen.map(({ slot }) => slot.kind))].map((kind) => {
    const mine = seen.filter(({ slot }) => slot.kind === kind), runs = mine.flatMap((one) => one.runs);
    const sum = (some: OrderRun[], count: (run: OrderRun) => number) => some.reduce((all, run) => all + count(run), 0);
    return {
      kind, asked: mine.reduce((all, { slot }) => all + slot.count, 0), done: mine.reduce((all, { images }) => all + images.length, 0),
      coming: sum(runs.filter(({ runId, status }) => runId !== null && status === "running"), ({ asked, done }) => Math.max(0, asked - done)),
      notStarted: sum(runs.filter(({ runId, lost, status }) => runId === null && !lost && status !== UNCONFIRMED), ({ asked }) => asked),
      unconfirmed: sum(runs.filter(({ status }) => status === UNCONFIRMED), ({ asked }) => asked),
    };
  });
}

function standing({ kind, asked, done, coming, notStarted, unconfirmed }: ReturnType<typeof stands>[number]): string {
  const failed = asked - done - coming - notStarted - unconfirmed;
  const why = [...(coming ? [`${coming} still coming`] : []), ...(failed > 0 ? [`${failed} failed`] : []), ...(notStarted ? [`${notStarted} not started`] : []), ...(unconfirmed ? [`${unconfirmed} not confirmed yet`] : [])];
  return `${done} of ${inList(kind, asked)}${why.length ? ` (${why.join(", ")})` : ""}`;
}

function statusOf(known: readonly OrderView[], seen: readonly Seen[]): string {
  if (known.some(({ isTerminal }) => !isTerminal)) return "running";
  if (seen.some(({ part }) => part.state === "sent")) return UNCONFIRMED;
  const waits = seen.some(({ runs }) => runs.some(({ runId, lost }) => runId === null && !lost));
  if (known.length && !waits && known.every(({ status }) => status === "cancelled")) return "cancelled";
  return seen.some(({ images }) => images.length) ? "completed" : "failed";
}

/** The parts as one order, numbered and named as the member asked for them. */
export function asOneOrder(orderId: string, name: string, parts: readonly OrderPart[], views: readonly PartView[]): OrderView {
  const seen = parts.map((part, at) => seenIn(part, views[at], parts)), all = seen.flat();
  const there = views.filter((view): view is OrderView => view !== null && !isLost(view)), status = statusOf(there, all);
  const costs = there.flatMap(({ costCents }) => costCents ?? []), alone = parts.length === 1;
  // What holds for every part is said once, without naming one.
  const told = views.map((view) => view && !isLost(view) ? view.notes ?? [] : []), forAll = (note: string) => told.every((notes) => notes.includes(note));
  const said = seen.map((mine, at) => ({ part: parts[at], kinds: stands(mine) }));
  return {
    orderId, name, status, isTerminal: status !== "running", asked: allOf(parts), done: all.reduce((sum, { images }) => sum + images.length, 0),
    notes: [...new Set(parts.flatMap((part, at) => told[at].map((note) => part.swipe && !forAll(note) ? `${capital(whatIs(part, part.slots[0], parts))}: ${note}` : note)))],
    costCents: costs.length ? costs.reduce((sum, cents) => sum + cents, 0) : null,
    runs: all.flatMap(({ runs }) => runs), images: all.flatMap(({ images }) => images),
    parts: {
      lines: said.map(({ part, kinds }) => `${alone ? "" : `${part.swipe ? "Swiped from " : ""}${part.title}: `}${kinds.map(standing).join(", ")}`),
      json: said.flatMap(({ part, kinds }) => kinds.map(({ coming, unconfirmed, ...kind }) => ({ [part.swipe ? "ad" : "script"]: part.title, ...kind, stillComing: coming, ...(unconfirmed ? { unconfirmed } : {}) }))),
    },
  };
}
