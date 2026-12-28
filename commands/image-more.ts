// `exodus image more <picture>...`: new ideas that keep what works in one or more pictures. `exodus image blend
// <picture> <picture>...`: several fused into one. The dashboard's Loopback, in one go.
import { failed, type Answer } from "../lib/image-order-wait.js";
import { waiting } from "../lib/image-order-args.js";
import type { PictureDeps } from "../lib/library-picture.js";
import type { Sent } from "../lib/named-pictures.js";
import { orderFromPictures } from "../lib/order-from-pictures.js";
import { outsideLine } from "../lib/outside-text.js";
import type { PictureChoices } from "../lib/picture-ask.js";
import { PICTURE_SHAPES } from "../lib/picture-change.js";
import { readOptions, type OptionRules } from "../lib/strict-options.js";
import { isError } from "../lib/text-flag.js";
import { WINNER_ORDERS, wrongNumber, type WinnerOrder } from "../lib/winner-orders.js";
import { winnerPictures } from "../lib/winner-pictures.js";

const SHARED_OPTIONS = `
  --aspect 1:1|4:5|9:16|16:9    Their shape (default: the first picture's own)
  --price                       Only say about what it costs
  --yes                         Go ahead above $5 (the member said yes)
  --out <folder>                Save them there instead
  --no-wait, --timeout <minutes>, --request <id>, --json   As in exodus image

They land beside the picture they came from, with new numbers. <picture> is its number in the last order (7), a file, an id or a link.`;

export const imageMoreHelp = `
exodus image more <picture> [<picture>...]

New ideas from pictures that already work. Exodus reads what makes them work, then draws other scenes that work the same way, for the
same product. Name one picture, or a few of one brand's winners to read them together.

  --count N                     New ideas in all, 1 to ${WINNER_ORDERS.more.most} (default ${WINNER_ORDERS.more.usual})${SHARED_OPTIONS}

They come out as casual phone photos. For another look: exodus image edit <picture> --style "<name>"
The whole reading, with the ideas that weren't drawn, is on the dashboard under Scale → Learn from winners.
To keep a picture's own look and layout and say what's on it, use exodus image like. To fuse a few into one: exodus image blend.
`.trim();

export const imageBlendHelp = `
exodus image blend <picture> <picture> [<picture>...]

One new picture out of ${WINNER_ORDERS.blend.from.least} to ${WINNER_ORDERS.blend.from.most} others: the scene of one, the light of another, in one photo.

  --count N                     How many different blends, 1 to ${WINNER_ORDERS.blend.most} (default ${WINNER_ORDERS.blend.usual})${SHARED_OPTIONS}
`.trim();

const RULES = {
  takes: ["count", "aspect", "request", "out", "timeout"], switches: ["price", "yes", "wait", "no-wait", "json"],
  alsoCalled: { variations: "count", ideas: "count", n: "count", number: "count", size: "aspect", ratio: "aspect", shape: "aspect", folder: "out", output: "out", cost: "price", quote: "price", "dry-run": "price" },
} satisfies Omit<OptionRules, "help">;
/** What `exodus image like` takes. */
const DIRECTIONS = /^--(say|script|ad|add|style|person|persona|mechanism|direction|steer|prompt)(?==|$)/;

/** What to do about too many or too few. */
const HOW_MANY: Record<WinnerOrder, (pictures: number) => string> = {
  more: (pictures) => pictures ? "" : "Give a number in the order (7), a file, an id or a link: exodus image more 7",
  blend: (pictures) => pictures > 1 ? "" : "For new ideas from one picture, use exodus image more.",
};

interface WinnerAsk extends PictureChoices { pictures: string[] }

function readAsk(kind: WinnerOrder, args: readonly string[]): WinnerAsk | { error: string } {
  const direction = args.map((arg) => DIRECTIONS.exec(arg)?.[0]).find(Boolean);
  if (direction) {
    return { error: `${direction} isn't for this: the ideas come from the pictures themselves. To say what a new picture shows, use exodus image like <picture> --say "<what ours has to show>".` };
  }
  const options = readOptions(args, { ...RULES, help: `exodus image ${kind} --help` });
  if (isError(options)) return options;
  const { values, on } = options, { most, usual } = WINNER_ORDERS[kind], pictures = [...new Set(options.words)];
  const wrong = wrongNumber(kind, pictures.length);
  if (wrong) return { error: [wrong, HOW_MANY[kind](pictures.length)].filter(Boolean).join(" ") };
  const count = Number(values.count ?? usual);
  if (!Number.isInteger(count) || count < 1 || count > most) return { error: `--count is how many new pictures to make, 1 to ${most}.` };
  const { aspect, request } = values;
  if (aspect && !(PICTURE_SHAPES as readonly string[]).includes(aspect)) {
    return { error: `--aspect takes one of ${PICTURE_SHAPES.slice(0, -1).join(", ")} or ${PICTURE_SHAPES.at(-1)}. "${aspect}" isn't one.` };
  }
  if (request && !/^[\w-]{8,100}$/.test(request)) return { error: "--request takes 8 to 100 letters, numbers, - or _." };
  const how = waiting(values, on);
  if ("error" in how) return how;
  return { pictures, added: [], aspectRatio: aspect, count, request, ...how, price: on.has("price"), yes: on.has("yes") };
}

const several = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const SAID: Record<WinnerOrder, { name: string; what: (count: number, pictures: number) => string; aside: (pictures: number) => string }> = {
  more: {
    name: "new ideas", what: (count, pictures) => `${several(count, "new idea")} from ${several(pictures, "picture")}`,
    aside: (pictures) => `First it reads what makes the picture${pictures === 1 ? "" : "s"} work, about 45 seconds. Then it draws the new ideas, a minute or two for all of them.`,
  },
  blend: {
    name: "blend", what: (count, pictures) => `${several(count, "blend")} of ${several(pictures, "picture")}`,
    aside: () => "The pictures go straight to the drawing. It takes a minute or two.",
  },
};

async function fromWinners(kind: WinnerOrder, args: readonly string[], deps: PictureDeps): Promise<Answer> {
  const json = args.includes("--json"), ask = readAsk(kind, args);
  if (isError(ask)) return failed(json, ask.error);
  const { pictures, count, aspectRatio, yes } = ask, { name, what, aside } = SAID[kind], from = pictures.length;
  // For a price, how many go in is enough: they needn't be in the Library yet.
  const body = ({ imageIds }: Sent, more: object): object =>
    JSON.parse(JSON.stringify({ kind, imageIds, ...(imageIds ? {} : { pictures: from }), count, aspectRatio, confirm: yes || undefined, ...more }));
  return orderFromPictures({
    kind: winnerPictures(kind, deps), ask, pictures, as: "From", decides: { kind, count, aspectRatio }, body, name, total: count, beside: true, aside: aside(from),
    what: (total, brand) => `${what(total, from)}${brand ? `, for ${outsideLine(brand)}` : ""}`,
  }, json, deps);
}

export const imageMore = (args: readonly string[], deps: PictureDeps): Promise<Answer> => fromWinners("more", args, deps);
export const imageBlend = (args: readonly string[], deps: PictureDeps): Promise<Answer> => fromWinners("blend", args, deps);
