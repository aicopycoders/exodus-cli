// `exodus image from`: a saved template with its dog, words, product or person swapped and the rest left alone. All
// swaps go in one order that starts from the template's own picture.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { folderMark, savePicture, type Home } from "../lib/image-order-folder.js";
import { print } from "../lib/image-order-live.js";
import { dollars, failed, heldTo, sentence, type Answer, type OrderKind } from "../lib/image-order-wait.js";
import type { PictureDeps } from "../lib/library-picture.js";
import { forPrice, namePictures, sendPictures, type Named, type Sent } from "../lib/named-pictures.js";
import { outsideLine } from "../lib/outside-text.js";
import { MAX_VERSIONS } from "../lib/picture-change.js";
import { EDITS } from "../lib/picture-edits-order.js";
import { SWAPPABLE, swapProblem, type Swappable } from "../lib/picture-swaps.js";
import { placeOrder, priceOnly, type PictureOrder } from "../lib/place-order.js";
import { cutOrFault, postOnce } from "../lib/post-and-wait.js";
import { sameOrder } from "../lib/same-order.js";
import { leftEmpty, readOptions } from "../lib/strict-options.js";
import { defaultSwipeAdDeps } from "../lib/swipe-door.js";
import { isError } from "../lib/text-flag.js";
import { takenLine, whichPicture } from "../lib/which-picture.js";

const OLDER = "This dashboard can't change a saved template from the command line yet.";
/** Every picture gets a folder of its own order: none of them is a version of a picture in another one. */
export const FROM_TEMPLATE: OrderKind = {
  ...EDITS, name: "from", path: "/api/v2/image/from", older: OLDER,
  save: async (folder, { imageId, place }, bytes) => savePicture(folder, imageId, folder.record.name, bytes, place),
};
const MINUTES = 30;

export const imageFromHelp = `
exodus image from "<template>" --swap dog|text|product|person "<new>" [--swap ...] [options]

Changes something on a saved template and leaves the rest of the picture the same. See your templates with
exodus image saved, and save one with exodus image save <picture> --as template --name "<name>".

  --swap dog "a black pug"             In words, or a picture of it: a file, an id, a link, or its number in
  --swap dog photos/nico.jpg           the last order
  --swap text "Dinner, minus the dishes."          The new headline
  --swap text "50% off => 40% off"                 Only those words, wherever they stand
  --swap product "Beef Recipe"         A saved product by its name, or a photo of it
  --swap person "a woman of 60 in a denim shirt"   In words, a picture, or a name from exodus image people

  --count N             How many versions, 1 to ${MAX_VERSIONS} (default 1)
  --price               Only say about what it costs
  --yes                 Go ahead above $5 (the member said yes)
  --name "<label>"      Name of the order and its folder
  --out <folder>        Save the pictures there instead
  --no-wait             Send the order and stop
  --timeout <minutes>   How long to wait, 1 to 120 (default ${MINUTES})
  --request <id>        Your own id for the order: the same id never pays twice
  --json                One JSON answer

Put every change in one command: each one starts from the template again, so nothing wears off.
`.trim();

interface Typed { what: Swappable; to: string }
interface FromAsk {
  template: string; swaps: Typed[]; count: number; price: boolean; yes: boolean; json: boolean; wait: boolean; timeoutMs: number;
  name?: string; out?: string; request?: string;
}

const HOW = `Say what to swap and the new one: --swap dog "a black pug". It can be ${SWAPPABLE.join(", ")}.`;

/** `--swap <what> "<new>"` takes two words and can be there more than once, which no other option does. */
function takeSwaps(args: readonly string[]): { rest: string[]; swaps: Typed[] } | { error: string } {
  const rest: string[] = [], swaps: Typed[] = [];
  for (let i = 0; i < args.length; i++) {
    const [, inline] = /^--swap(?:=([\s\S]*))?$/.exec(args[i]) ?? [null];
    if (!/^--swap(=|$)/.test(args[i])) {
      rest.push(args[i]);
      continue;
    }
    const [, what, joined] = /^([a-z]+)(?:=([\s\S]+))?$/i.exec(inline ?? args[++i] ?? "") ?? [];
    const kind = SWAPPABLE.find((one) => one === what?.toLowerCase());
    if (!kind) return { error: HOW };
    const to = joined ?? (args[i + 1]?.startsWith("--") ? undefined : args[++i]);
    if (!to?.trim()) return { error: `--swap ${kind} needs the new one after it: --swap ${kind} "<new>".` };
    swaps.push({ what: kind, to: to.trim() });
  }
  return { rest, swaps };
}

const whole = (typed: string | undefined, usual: number, most: number) => {
  const number = Number(typed ?? usual);
  return Number.isInteger(number) && number >= 1 && number <= most ? number : null;
};

function readFrom(args: readonly string[]): FromAsk | { error: string } {
  const takes = ["count", "name", "out", "timeout", "request"], taken = leftEmpty(args, takes) ?? takeSwaps(args);
  if (isError(taken)) return taken;
  const options = readOptions(taken.rest, {
    takes, switches: ["price", "yes", "no-wait", "json"],
    alsoCalled: { versions: "count", variations: "count", template: "swap", dog: "swap", text: "swap", product: "swap", person: "swap" }, help: "exodus image from --help",
  });
  if (isError(options)) return options;
  const { values, on, words } = options;
  if (!words.length) return { error: `Which template? Give its name: exodus image from "<name>" --swap dog "a black pug". See them with: exodus image saved` };
  if (words.length > 1) return { error: `One template at a time. Put names and new words in quotes, like --swap text "50% off => 40% off".` };
  const count = whole(values.count, 1, MAX_VERSIONS), minutes = whole(values.timeout, MINUTES, 120);
  if (!count) return { error: `--count takes a whole number, 1 to ${MAX_VERSIONS}.` };
  if (!minutes) return { error: "--timeout takes whole minutes, 1 to 120." };
  return {
    template: words[0].trim(), swaps: taken.swaps, count, price: on.has("price"), yes: on.has("yes"), json: on.has("json"), wait: !on.has("no-wait"), timeoutMs: minutes * 60_000,
    name: values.name?.trim(), out: values.out, request: values.request,
  };
}

/** What only names a picture: a number, also behind a folder, a link, a path or a file name. */
const LIKE_A_PICTURE = /^(\S+[\\/])?#?\d+(-v\d+)?$|^https?:\/\/|^[.~]?[\\/]|^[\w-]+:\\|\.(png|jpe?g|webp|gif|heic|avif)$/i;

/** Whether a picture shows the new one, or a sentence when it means a picture that isn't there. */
function isPictured({ what, to }: Typed, home: Home, where: { cwd: string; without?: string }): boolean | { error: string } {
  if (what === "text") return false;
  const which = whichPicture(to, home, where);
  if (!isError(which)) return true;
  const inFolder = /[\\/]/.test(to) && fs.existsSync(path.resolve(where.cwd, path.dirname(to)));
  // Any other words that find none say what it looks like.
  return inFolder || LIKE_A_PICTURE.test(to) ? which : false;
}

/** What is new, for the name of the folder and its pictures. */
const inShort = ({ what, to }: Typed, pictured: boolean) => (what === "text" ? to.split(/\s*[=-]>\s*/).at(-1)! : pictured ? what : to);

const quoted = (words: string) => `"${outsideLine(words)}"`;

export async function imageFrom(args: readonly string[], deps: PictureDeps): Promise<Answer> {
  const json = args.includes("--json"), stop = (why: string) => failed(json, `${sentence(why)} Nothing was made.`);
  const ask = readFrom(args);
  if (isError(ask)) return stop(ask.error);
  const { template, count, out, request } = ask;
  const problem = swapProblem(ask.swaps) ?? deps.problem();
  if (problem) return stop(problem);
  const brand = await deps.whose();
  if (isError(brand)) return stop(brand.error);
  const on = heldTo(deps, brand), home: Home = { dashboard: deps.dashboardUrl, workspaceId: brand.workspaceId };

  /** Which of the new things are a picture, and which picture. `without`: an order whose pictures don't count. */
  const read = (without?: string): Named & { pictured: Typed[] } | { error: string } => {
    const pictured: Typed[] = [];
    for (const swap of ask.swaps) {
      const shown = isPictured(swap, home, { cwd: on.cwd, without });
      if (isError(shown)) return shown;
      if (shown) pictured.push(swap);
    }
    const named = namePictures({ pictures: [], added: pictured.map(({ to }) => ({ picture: to })) }, home, on, without);
    return isError(named) ? named : { ...named, pictured };
  };
  const what = [...new Set(ask.swaps.map((swap) => swap.what))].join(", ");
  const news = [...new Set(ask.swaps.map((swap) => (swap.what === "text" ? "new words" : `another ${swap.what}`)))].join(", ");
  const askedOf = (pictured: Typed[], { added }: Sent) => ({
    template, count, swaps: ask.swaps.map((swap) => (pictured.includes(swap) ? { what: swap.what, picture: added[pictured.indexOf(swap)].imageId } : swap)),
  });
  if (ask.price) {
    const named = read();
    if (isError(named)) return stop(named.error);
    const res = await postOnce(on, FROM_TEMPLATE.path, { ...askedOf(named.pictured, forPrice(named)), preview: true }, cutOrFault);
    return priceOnly(res, (total, slug) => `${total} version${total === 1 ? "" : "s"} of ${quoted(template)} with ${news}${slug ? `, for ${outsideLine(slug)}` : ""}`, count, json, OLDER);
  }

  const found = sameOrder((without) => {
    const named = read(without);
    if (isError(named)) return named;
    const words = ask.swaps.map((swap) => (named.pictured.includes(swap) ? swap.what : swap));
    const mark = createHash("sha256").update(JSON.stringify([FROM_TEMPLATE.path, template, words, named.mark, count, ask.name, folderMark(on.cwd, out)])).digest("hex");
    return { named, placed: { kind: FROM_TEMPLATE, request, out, mark } };
  }, { kind: FROM_TEMPLATE, request, out }, home, on);
  if (isError(found)) return stop(found.error);
  const { named, placed, earlier } = found, { pictured } = named;
  for (const [i, { which }] of named.added.entries()) {
    const taken = earlier ? null : takenLine(which, on.cwd, `The new ${pictured[i].what}`);
    if (taken) on.say(taken);
  }
  // An order that is in needs none of its pictures again.
  const sent = earlier?.record.orderId && !request ? forPrice(named) : await sendPictures(named, on);
  if (isError(sent)) return stop(sent.error);
  // The same order goes out with the pictures it went out with: a number may mean a newer one by now.
  const asked = earlier?.record.fingerprint === placed.mark ? earlier.record.asked : askedOf(pictured, sent);
  const order: PictureOrder = {
    ...placed, wait: ask.wait, timeoutMs: ask.timeoutMs, name: ask.name || [template, ...ask.swaps.map((swap) => inShort(swap, pictured.includes(swap)))].join(" "), total: count, asked,
    body: (idempotencyKey) => ({ ...asked, confirm: ask.yes, idempotencyKey }),
    making: (about) => `Changing the ${what} on ${quoted(template)}${brand.slug ? ` for ${outsideLine(brand.slug)}` : ""}${count > 1 ? `, ${count} versions` : ""}.${
      about === null ? "" : ` That costs about ${dollars(about)}.`}`,
    again: () => imageFrom(args, deps),
  };
  return placeOrder(order, earlier, home, json, on);
}

export async function printImageFrom(args: readonly string[]): Promise<void> {
  print(await imageFrom(args, defaultSwipeAdDeps()), args.includes("--json"));
}
