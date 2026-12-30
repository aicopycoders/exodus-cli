// `exodus image --make "8 native, 2 meme" --script a.txt --script b.txt --swipe theirs.png`: several kinds, scripts and
// swipes as one order. One price and one yes for all of it, one folder, one numbering, one summary. How it is sent is
// lib/mixed-order.ts's.
import { createHash } from "node:crypto";
import type { KindOrdered } from "../lib/image-order-lines.js";
import { isPlainNative, linesOf } from "../lib/image-order-lines.js";
import { isWritten } from "../lib/image-order-args.js";
import { elsewhere, folderMark, type Home, type OrderFolder } from "../lib/image-order-folder.js";
import { failed, follow, heldTo, resultIn, sentence, type Answer, type Brand } from "../lib/image-order-wait.js";
import { readMix, type MixAsk } from "../lib/mixed-ask.js";
import { MIXED, quoteParts, readingParts, sendParts, type PartBody, type Quoted } from "../lib/mixed-order.js";
import { allOf, inList, numberParts, totalOf, type OrderPart } from "../lib/mixed-parts.js";
import { cantDraw } from "../lib/native-templates.js";
import { outsideLine } from "../lib/outside-text.js";
import { earlierOrder, fullPrice, needsYes, nextStep, otherOrder, placeOrder, SAME_AGAIN, withWriting, type PictureOrder } from "../lib/place-order.js";
import type { AdSource } from "../lib/swipe-ask.js";
import { readPicture, resolveAd, type SwipeAdDeps } from "../lib/swipe-door.js";
import { isError } from "../lib/text-flag.js";

const listed = (all: readonly string[]) => all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`;
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 32);

/** Named after its first script, and how many more there are. */
function nameOf({ name, scripts, ads }: MixAsk): string {
  if (name) return name;
  const [first] = scripts;
  if (!first) return ads.length === 1 ? `swipe ${ads[0].title}` : `swipes of ${ads.length} ads`;
  return `${first.copy.split(/\s+/).slice(0, 6).join(" ").slice(0, 60)}${scripts.length > 1 ? ` and ${scripts.length - 1} more` : ""}`;
}

const pictures = (count: number) => `${count} ${count === 1 ? "picture" : "pictures"}`;

/** "2 swipes, 1 of each ad": how close they stay is said when --levels was. */
function swiped({ ads, aspects, levels, levelsNamed }: MixAsk, swipes: readonly OrderPart[]): string {
  const total = allOf(swipes), shaped = swipes[0].swipe!.aspect;
  const closeness = levels.map(({ level, count }) => `${count} at ${level}`).join(", ") + (shaped && aspects.length > 1 ? " in each shape" : "");
  return `${inList("swipe", total)}${ads.length === 1 ? ` of ${ads[0].title}` : `, ${total / ads.length} of each ad`}${levelsNamed ? ` (${closeness})` : ""}, ${
    shaped ? listed(aspects) : `in ${ads.length === 1 ? "its" : "their"} own shape`}`;
}

/** "4 for each of 3 scripts (2 native, 2 memes), 1:1". Of templates that nobody counted, one script can get more than another. */
function scripted({ scripts, kinds, aspects }: MixAsk, parts: readonly OrderPart[]): string {
  const each = parts.map(totalOf), least = Math.min(...each), most = Math.max(...each);
  if (least !== most) return `${inList(kinds[0].type, allOf(parts))} for ${scripts.length} scripts, ${least} to ${most} each, ${listed(aspects)}`;
  const made = listed(kinds.map(({ type }) => inList(type, totalOf({ slots: parts[0].slots.filter(({ kind }) => kind === type) }))));
  return `${scripts.length > 1 ? `${most} for each of ${scripts.length} scripts (${made})` : made}, ${listed(aspects)}`;
}

/** "12 pictures for test-wagmore: 4 for each of 3 scripts (2 native, 2 memes), 1:1". */
function inWords(ask: MixAsk, parts: readonly OrderPart[], brand: string | null): string {
  const swipes = parts.filter(({ swipe }) => swipe), written = parts.filter(({ swipe }) => !swipe);
  const both = [...(written.length ? [scripted(ask, written)] : []), ...(swipes.length ? [swiped(ask, swipes)] : [])];
  return `${pictures(allOf(parts))}${brand ? ` for ${outsideLine(brand)}` : ""}: ${both.join(", and ")}`;
}

/** What each part sends. A choice no kind of a script's order takes is left off it, because the swipes beside it do. */
function bodies(ask: MixAsk, parts: readonly OrderPart[], name: string): PartBody {
  const { scripts, kinds, ads, person, style, phone, model, realistic, yes } = ask;
  const persona = !ads.length || !kinds.every(isPlainNative) ? ask.persona : undefined;
  const mechanism = !ads.length || kinds.some(({ type }) => !isWritten(type)) ? ask.mechanism : undefined;
  const lines = kinds.flatMap((kind: KindOrdered) => linesOf({ ...kind, aspects: ask.aspects }).map((line) => isPlainNative(kind) ? line : { ...line, steering: ask.direction }));
  return (part, { preview }) => JSON.parse(JSON.stringify(part.swipe ? {
    swipeAdId: part.swipe.adId || undefined, levels: part.swipe.levels, persona: ask.persona, mechanism: ask.mechanism, person, style, model, direction: ask.direction,
    referenceImageIds: ask.refs, includeBrandContext: ask.brandless ? false : undefined,
    ...(part.swipe.aspect ? { aspectRatio: part.swipe.aspect } : { matchShape: true }), ...(preview ? { preview } : { confirm: yes, idempotencyKey: part.id }),
  } : {
    name: scripts.length > 1 ? `${name}: ${part.title}` : name, adCopy: scripts[parts.findIndex(({ id }) => id === part.id)].copy, persona, mechanism, person,
    phone, realistic: realistic || undefined, plan: { model, confirmLargeRun: yes || undefined, lines }, ...(preview ? { preview } : { confirm: yes || undefined, idempotencyKey: part.id }),
  })) as Record<string, unknown>;
}

export async function imageMix(args: readonly string[], deps: SwipeAdDeps): Promise<Answer> {
  const json = args.includes("--json"), stop = (why: string, more?: Record<string, unknown>) => failed(json, `${sentence(why)} Nothing was made.`, more);
  const ask = readMix(args, deps, deps.cwd);
  if (isError(ask)) return failed(json, ask.error);
  if ("which" in ask) return json ? failed(json, ask.which.lines[0], { scripts: ask.which.json }) : { code: 1, lines: ask.which.lines };
  // Their pictures are looked at before the dashboard is asked anything.
  const files: string[] = [];
  for (const { source } of ask.ads) {
    const file = source.kind === "paste" && source.image ? readPicture(source.image, deps) : null;
    if (file && isError(file)) return stop(file.error);
    files.push(file ? createHash("sha256").update(file.bytes).digest("hex") : JSON.stringify(source));
  }
  const problem = deps.problem();
  if (problem) return failed(json, problem);
  const brand = await deps.whose();
  if (isError(brand)) return stop(brand.error);
  const on = heldTo(deps, brand), home: Home = { dashboard: deps.dashboardUrl, workspaceId: brand.workspaceId };

  const { scripts, kinds, levels, aspects, request, out } = ask, name = nameOf(ask);
  // With no shape named a swipe follows their ad's, which is another picture than the 1:1 a script gets by default.
  const shaped = ask.ads.length > 0 && args.some((arg) => /^--aspect(?:=|$)/.test(arg));
  const content = hash([brand.slug, scripts.map(({ copy, title }) => [copy, title]), kinds, files, levels, aspects, ask.style, ask.person, ask.persona, ask.mechanism, ask.model, ask.direction, ask.realistic, ask.refs, ask.brandless, ...(shaped ? ["shaped"] : []), ...(ask.phone ? [{ phone: ask.phone }] : [])]);
  const mark = `${content}-${hash([ask.name, folderMark(deps.cwd, out)])}`, earlier = ask.price ? undefined : earlierOrder({ kind: MIXED, request, out, mark }, home, deps);
  const again = (started: OrderFolder) => sameAgain(ask, started, { content, mark, name, home }, json, on);
  if (earlier) return again(earlier);
  const cant = await cantDraw(ask, on);
  if (cant) return stop(cant);

  const swipes = ask.ads.flatMap((ad) => (shaped ? aspects : [undefined]).map((aspect) => ({ ad, title: ad.title, adId: "", levels, aspect })));
  const requestId = request ?? deps.newId(), unnamed = numberParts(requestId, scripts, kinds, swipes, aspects);
  const sources = new Map<string, AdSource>(unnamed.filter(({ swipe }) => swipe).map((part, at) => [part.id, swipes[at].ad.source]));
  const parts = await withAds(unnamed, sources, ask.price, on);
  if (isError(parts)) return stop(parts.error);
  const quoted = await quoteParts(parts, bodies(ask, parts, name), on, sources, ask.price);
  if (isError(quoted)) return stop(quoted.error);

  const words = inWords(ask, quoted.parts, brand.slug), over = needsYes(quoted.cents, quoted.total, quoted.brandCap), left = scripts.flatMap((script) => script.left ?? []);
  const notes = [...new Set([...left, ...ask.notes, ...quoted.notes])], cost = quoted.total === 1 ? "It costs" : "They cost";
  if (ask.price) return priced(quoted, words, notes, over, brand, json);
  if (over && !ask.yes) {
    return failed(json, `${words}. ${cost} ${fullPrice(quoted.cents)}. That is ${over}, so nothing was made. To make them, run the same command with --yes.`, { needsYes: true, asked: quoted.total, maxCents: quoted.cents });
  }
  for (const line of [`Making ${words}. ${cost} ${withWriting(quoted.cents)}.`, ...notes]) on.say(line);
  return send(ask, quoted.parts, undefined, { mark, name, home, told: notes, again }, json, on);
}

interface Placing extends Pick<PictureOrder, "again"> { mark: string; name: string; home: Home; /** What was said before it was sent. */ told?: string[] }

/** Sends every part, or sends them again for an order that was cut, and follows them as one. */
async function send(ask: MixAsk, parts: OrderPart[], earlier: OrderFolder | undefined, { mark, name, home, told, again }: Placing, json: boolean, on: SwipeAdDeps): Promise<Answer> {
  const { id } = parts[0], total = allOf(parts);
  let now = parts;
  const order: PictureOrder = {
    kind: MIXED, request: ask.request, out: ask.out, wait: ask.wait, timeoutMs: ask.timeoutMs, name, total, mark, told, again, asked: askedRecord(ask), record: { parts, places: total, requestId: id },
    send: (deps) => sendParts(id, parts, bodies(ask, parts, name), { ...deps, get: on.get, keep: (change) => {
      now = change.parts ?? now;
      deps.keep(change);
    } }, earlier?.record),
  };
  return placeOrder(order, earlier, home, json, readingParts(on, id, name, () => now));
}

/** The order this command started before: its own parts, so it can't become a second one. */
async function sameAgain(ask: MixAsk, earlier: OrderFolder, { content, mark, name, home }: Placing & { content: string }, json: boolean, on: SwipeAdDeps): Promise<Answer> {
  const { parts, requestId, fingerprint } = earlier.record;
  if (!parts?.length || !fingerprint.startsWith(content)) return otherOrder(requestId, { request: ask.request, kind: MIXED }, json, (id) => resultIn(earlier, id, MIXED, on.cwd));
  return send(ask, parts, earlier, { mark, name, home }, json, on);
}

/** Their ads as swipe-library ids, which is free. A price needs none. */
async function withAds(parts: OrderPart[], sources: ReadonlyMap<string, AdSource>, priceOnly: boolean, on: SwipeAdDeps): Promise<OrderPart[] | { error: string }> {
  const made = new Map<AdSource, string>(), named: OrderPart[] = [];
  for (const part of parts) {
    const source = sources.get(part.id);
    if (!part.swipe || !source || (priceOnly && source.kind !== "id")) {
      named.push(part);
      continue;
    }
    if (!made.has(source)) {
      const ad = await resolveAd(source, on);
      if (isError(ad)) return { error: `${part.title}: ${ad.error}` };
      made.set(source, ad.swipeAdId);
    }
    named.push({ ...part, swipe: { ...part.swipe, adId: made.get(source)! } });
  }
  return named;
}

const askedRecord = ({ scripts, kinds, ads, levels, aspects, direction, style, phone, person, persona, mechanism, model, realistic, refs, brandless }: MixAsk) => JSON.parse(JSON.stringify({
  make: kinds.map(({ type, count, formats }) => ({ type, count, ...(formats.length ? { formats } : {}) })), scripts: scripts.map(({ title }) => title), aspects,
  ...(ads.length ? { swipes: ads.map(({ title }) => title), levels, refs, withoutBrand: brandless || undefined } : {}), direction, style, phone, person, persona, mechanism, model, realistic: realistic || undefined,
})) as Record<string, unknown>;

function priced({ total, cents }: Quoted, words: string, notes: string[], over: string | null, brand: Brand, json: boolean): Answer {
  if (json) return { code: 0, lines: [JSON.stringify({ ok: true, preview: true, brand: brand.slug, asked: total, maxCents: cents, needsYes: over !== null, ...(notes.length ? { notes } : {}) })] };
  return { code: 0, lines: [`${words}: ${fullPrice(cents)}. Nothing was made. ${nextStep(over)}`, ...notes] };
}

/** `exodus image result` for such an order: every part of it, and what is still to come. `timeoutMs` 0 takes one look. */
export function mixedResult(folder: OrderFolder, out: string | undefined, timeoutMs: number, json: boolean, on: SwipeAdDeps): Promise<Answer> {
  const { requestId, name, parts = [] } = folder.record, where = elsewhere(folder, on.cwd, out);
  if (parts.every(({ state }) => !state || state === "sent")) return Promise.resolve(failed(json, `The dashboard hasn't confirmed this order yet, so there is nothing to get. ${SAME_AGAIN}`, { requestId }));
  if (where) on.say(where);
  return follow(requestId, folder, timeoutMs, json, readingParts(on, requestId, name, () => parts), MIXED);
}
