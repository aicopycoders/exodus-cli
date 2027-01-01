// What a member asked for on a page that makes new images, read by the code that reads the same options of `exodus image`.
// Everything that can be wrong without asking the dashboard is said here.
import { choicesOf, listOf, scriptOf, type ReadWords } from "../lib/image-order-args.js";
import { linesOf, ORDER_TYPES, orderType, type KindOrdered, type OrderType } from "../lib/image-order-lines.js";
import { readMix } from "../lib/mixed-ask.js";
import type { ReadOptions } from "../lib/strict-options.js";
import { isError } from "../lib/text-flag.js";

/** One kind as the server takes it: by its name, or by its id. */
export interface KindAsk { type: string; name: string; count: number }
/**
 * `kinds` in place of what is picked; `add` and `drop` go on from it. These two and `format` are as they were typed: a
 * name can have a comma in it, and only the lists know which. `withFormat` reads the kinds again with other names.
 */
export interface KindChange { kinds?: KindAsk[]; format?: string; withFormat: (format: string) => KindAsk[] | undefined | { error: string }; add: string[]; drop: string[] }
/** `left` is said when a script file held more than the words that are spoken. */
export interface NewAsk { picks: Record<string, unknown>; change?: KindChange; left?: string }

/** "a, b or c" */
export const oneOf = (all: readonly string[]) => all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} or ${all.at(-1)}`;

/** The commands that list the kinds of a type. */
export const LISTED_BY: Record<string, string> = {
  native: "exodus image natives", template: "exodus template ad-types", meme: "exodus image memes", "visual-format": "exodus image visual-formats",
};
/** The page shows each kind that is picked, so none is left for the dashboard to choose. */
export const unnamed = (type: OrderType) => ({ error: `Every ${type.replace("-", " ")} on the page is picked by its name, like --add "<name>=3". See them with: ${LISTED_BY[type]}` });
/** What an order says for a layout that nobody named. */
const ANY = ["auto", "auto-visual-format"];

/** Each kind once, in the order they were named. */
const eachOnce = (kinds: readonly KindAsk[]): KindAsk[] => kinds.reduce<KindAsk[]>((all, kind) => {
  const isIt = ({ type, name }: KindAsk) => type === kind.type && name === kind.name;
  return all.some(isIt) ? all.map((one) => isIt(one) ? { ...one, count: one.count + kind.count } : one) : [...all, kind];
}, []);

function kindsOf({ type, ...ordered }: KindOrdered): KindAsk[] {
  return linesOf({ type, ...ordered, aspects: ["1:1"] }).map(({ nativeKind, adType, memeFormat, count = 1 }) => {
    const plain = type === "copy-derived" ? type : "reptile", name = nativeKind ?? adType ?? memeFormat;
    return name === undefined ? { type: plain, name: plain, count } : { type, name, count };
  });
}

const FOR_KINDS = ["type", "format", "count", "make"];
/** The kinds that --type, --format, --count and --make say. The script is picked by itself, so other words stand in for it. */
function readKinds(values: Record<string, string>, read: ReadWords, cwd: string): KindAsk[] | undefined | { error: string } {
  const given = FOR_KINDS.filter((name) => values[name] !== undefined), { type, make } = values;
  if (!given.length) return undefined;
  if (given.length === 1 && make?.trim().toLowerCase() === "none") return [];
  if (type !== undefined && !orderType(type)) return { error: `--type is ${oneOf(ORDER_TYPES)}. "${type}" isn't one.` };
  const mix = readMix([...given.map((name) => `--${name}=${values[name]}`), "--ad=the script"], read, cwd);
  if (isError(mix)) return mix;
  const ordered = "kinds" in mix ? mix.kinds : [], kinds = ordered.map((kind) => ({ type: kind.type, asked: kindsOf(kind) }));
  const auto = kinds.find(({ asked }) => asked.some(({ name }) => ANY.includes(name)));
  return auto ? unnamed(auto.type) : eachOnce(kinds.flatMap(({ asked }) => asked));
}

/** "caught myself on camera=3": without a number it is one. */
export function countedName(typed: string): { name: string; count: number } {
  const [, name, count = "1"] = /^([^=]*?)\s*(?:=\s*(.*))?$/.exec(typed)!;
  return { name, count: /^\d{1,3}$/.test(count) ? Number(count) : 0 };
}

/** `values` are the options without the ones that were turned off with none. */
export function readNew(values: Record<string, string>, { many, on }: Pick<ReadOptions, "many" | "on">, read: ReadWords, cwd: string): NewAsk | { error: string } {
  if (on.has("realistic") && on.has("no-realistic")) return { error: "Use one of --realistic and --no-realistic, not both." };
  const said = scriptOf({ values }, read);
  if (isError(said)) return said;
  const { phone, style } = values, camera = phone === undefined ? undefined : choicesOf({ values: { phone, ...(style ? { style } : {}) }, on: new Set() }, read);
  if (isError(camera)) return camera;
  const withFormat = (format?: string) => readKinds({ ...values, ...(format ? { format } : {}) }, read, cwd), asTyped = withFormat(), names = listOf(values.format);
  // "Just me, up close" is one name and looks like two, so a number that is too low for the names is only said once the lists were asked.
  const kinds = isError(asTyped) && names.length > 1 ? withFormat(names[0]) : asTyped, { add = [], drop = [] } = many;
  if (isError(kinds)) return kinds;
  if (!add.flatMap(listOf).map(countedName).every(({ name, count }) => name && count)) return { error: '--add takes names with a number, like "caught myself on camera=3, testimonial=1".' };
  return {
    left: said?.left,
    picks: {
      ...(said ? { script: said.copy } : {}),
      // A style is a camera of its own, so the older phone takes the one off that a preset or the page has.
      ...(camera?.phone === "newer" ? { phone: "newer" } : camera ? { phone: null, style: null } : {}),
      ...(on.has("realistic") || on.has("no-realistic") ? { realistic: on.has("realistic") } : {}),
    },
    ...(kinds || add.length || drop.length ? { change: { kinds, format: values.format, withFormat, add, drop } } : {}),
  };
}
