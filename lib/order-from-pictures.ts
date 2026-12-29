// A paid order that starts from pictures the member named: a change to one (`exodus image edit`), or new ones like it
// (`exodus image like`). Every picture is found and looked at first, then priced, then sent, then ordered.
import { createHash } from "node:crypto";
import type { Home } from "./image-order-folder.js";
import { dollars, failed, heldTo, refusal, sentence, type Answer, type OrderKind } from "./image-order-wait.js";
import { firstMissing, type PictureDeps } from "./library-picture.js";
import { folderOf, forPrice, namePictures, sendPictures, sentBefore, type Named, type Sent } from "./named-pictures.js";
import type { PictureChoices } from "./picture-ask.js";
import { placeOrder, priceOnly, type PictureOrder } from "./place-order.js";
import { cutOrFault, isRecord, postOnce } from "./post-and-wait.js";
import { sameOrder } from "./same-order.js";
import { isError } from "./text-flag.js";
import { takenLine } from "./which-picture.js";

export interface FromPictures {
  kind: OrderKind;
  ask: PictureChoices;
  /** What has to be changed, or matched. */
  pictures: string[];
  /** Said before each of them: "Picture", "Like". */
  as: string;
  /** A file with something drawn on it. */
  drawn?: string;
  /** Everything that decides the pictures. The same again is the same order. */
  decides: object;
  body: (sent: Sent, more: object) => object;
  name: string;
  total: number;
  /** "3 new versions, for wagmore". */
  what: (total: number, brand?: string | null) => string;
  /** The price in words, where a plain "about" isn't right. */
  costs?: (cents: number) => string;
  /** Said before it is ordered. */
  aside?: string;
  /** They go in the folder of the picture they start from. */
  beside?: boolean;
  /** A choice that only a newer dashboard takes, and what to say on one that would leave it out without a word. */
  needs?: { field: string; without: string };
}

/** Why this dashboard can't make the order as it was asked, or null. */
async function tooOld({ kind, needs }: FromPictures, on: PictureDeps): Promise<string | null> {
  if (!needs) return null;
  const res = await on.get(kind.path).catch(() => null);
  if (!res || cutOrFault(res)) return "The dashboard didn't answer. Try again in a minute.";
  if (!isRecord(res.data) || !Array.isArray(res.data.takes)) return refusal(res, kind.older);
  return res.data.takes.includes(needs.field) ? null : needs.without;
}

export async function orderFromPictures(order: FromPictures, json: boolean, deps: PictureDeps): Promise<Answer> {
  const { kind, ask, total, body, what, costs, beside = false } = order, { request, added } = ask;
  const stop = (why: string) => failed(json, `${sentence(why)} Nothing was made.`);
  const problem = deps.problem();
  if (problem) return failed(json, problem);
  const brand = await deps.whose();
  if (isError(brand)) return stop(brand.error);
  const on = heldTo(deps, brand), home: Home = { dashboard: deps.dashboardUrl, workspaceId: brand.workspaceId };
  const old = await tooOld(order, on);
  if (old) return stop(old);
  const name = (without?: string) => namePictures({ pictures: order.pictures, added, drawn: order.drawn }, home, on, without);
  const say = ({ sources, added: extra }: Named) => {
    for (const line of [...sources.map((which) => takenLine(which, on.cwd, order.as)), ...extra.map(({ which }) => takenLine(which, on.cwd, "Goes in"))]) if (line) on.say(line);
  };
  if (ask.price) {
    const named = name();
    if (isError(named)) return stop(named.error);
    const missing = await firstMissing([...named.sources, ...named.added.map(({ which }) => which)], on);
    if (missing) return stop(missing.error);
    say(named);
    const res = await postOnce(on, kind.path, body(forPrice(named), { preview: true }), cutOrFault);
    return priceOnly(res, what, total, json, kind.older, costs);
  }

  const found = sameOrder((without) => {
    const named = name(without);
    if (isError(named)) return named;
    const [source] = named.sources, mark = createHash("sha256").update(JSON.stringify([order.decides, added.map(({ as }) => as ?? null), named.mark])).digest("hex");
    return { named, placed: { kind, request, out: ask.out ?? (beside && source.kind === "saved" ? source.dir : undefined), mark } };
  }, { kind, request, out: ask.out }, home, on);
  if (isError(found)) return stop(found.error);
  const { named, placed, earlier } = found, same = earlier?.record.fingerprint === placed.mark;
  if (!earlier) say(named);
  if (order.aside) on.say(order.aside);
  // An order that is in needs none of its pictures again.
  const ready = earlier?.record.orderId && !request ? { imageIds: [], added: [] } : await sendPictures(named, on);
  if (isError(ready)) return stop(ready.error);
  const before = same ? sentBefore(earlier.record) : {}, sent = { ...ready, ...before, drawn: ready.drawn ?? before.drawn };
  const paid: PictureOrder = {
    ...placed, out: placed.out ?? (beside ? folderOf(sent.imageIds[0], home, on.cwd) : undefined), wait: ask.wait, timeoutMs: ask.timeoutMs, name: order.name, total,
    asked: { ...body(sent, {}), ...(order.pictures.length === 1 ? { picture: order.pictures[0] } : { pictures: order.pictures }) },
    body: (idempotencyKey) => body(sent, { idempotencyKey }),
    making: (about) => `Making ${what(total, brand.slug)}.${about === null ? "" : ` ${total === 1 ? "It costs" : "They cost"} ${costs?.(about) ?? `about ${dollars(about)}`}.`}`,
    again: () => orderFromPictures({ ...order, aside: undefined }, json, deps),
  };
  return placeOrder(paid, earlier, home, json, on);
}
