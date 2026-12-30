// What a member typed after `exodus image`, read into one order. Everything that can be wrong is said here, in a
// sentence, before anything is sent.
import path from "node:path";
import { isPlainNative, orderType, type OrderType } from "./image-order-lines.js";
import { isLocalPath } from "./read-bytes.js";
import { spokenWords } from "./script-words.js";
import { readOptions, type OptionRules, type ReadOptions } from "./strict-options.js";
import { isError, textOf, whyNot } from "./text-flag.js";

/** One kind of picture, and how many of it. */
export interface KindAsk {
  type: OrderType;
  /** In each shape. None on a template order when nobody said: the dashboard makes one for each pasted ad, 4 at least. */
  count?: number;
  /** The native templates, templates, memes or visual formats asked for by name. None means the dashboard picks. */
  formats: string[];
  /** Templates only: the realistic finish. */
  realistic: boolean;
}
/** What holds for the whole order, whatever is in it. */
export interface OrderChoices {
  direction?: string;
  aspects: string[];
  style?: string; person?: string; persona?: string; mechanism?: string; model?: string; name?: string; out?: string;
  /** Which phone the native and copy-derived pictures look taken with. Nobody said: the older one. */
  phone?: string;
  /** A request id of the member's own, to get back to an order. */
  request?: string;
  wait: boolean; timeoutMs: number; price: boolean; yes: boolean;
}
/** A script as it goes in. */
export interface ScriptWords {
  copy: string;
  /** The file it came from, as typed. */
  file?: string;
  /** Said when a file held more than the words that are spoken. */
  left?: string;
}
/** `copy` is the ad's words, or undefined when a direction alone is the brief. */
export interface ImageAsk extends KindAsk, OrderChoices, Partial<ScriptWords> {}
export interface ReadWords { readText: (file: string) => string; readStdin: () => string }

const ASPECTS = ["1:1", "4:5", "9:16"];
const MAX_COUNT = 50;
const HELP = "exodus image --help";
const WAITING = { takes: ["out", "timeout"], switches: ["wait", "no-wait", "json"] };
const ORDER: OptionRules = {
  takes: ["script", "ad", "input", "type", "format", "count", "variations", "aspect", "style", "phone", "person", "persona", "mechanism", "model", "name",
    "steer", "direction", "realism", "request", "from", "make", "swipe", "levels", "refs", ...WAITING.takes],
  repeats: ["script", "swipe"],
  switches: ["realistic", "price", "yes", "no-brand-info", ...WAITING.switches],
  alsoCalled: {
    size: "aspect", ratio: "aspect", shape: "aspect", number: "count", n: "count", images: "count", pictures: "count",
    look: "style", actor: "person", character: "person", buyer: "persona", avatar: "persona", audience: "persona",
    idea: "mechanism", angle: "mechanism", formats: "format", template: "format", templates: "format", layout: "format", "ad-type": "format", "ad-types": "format",
    file: "script", copy: "script", text: "script", brief: "ad", quote: "price", cost: "price", "dry-run": "price",
    folder: "out", output: "out", label: "name", engine: "type", mix: "make", kinds: "make", types: "make", scripts: "script", swipes: "swipe", level: "levels", closeness: "levels",
  },
  help: HELP,
};
const RESULT: OptionRules = { ...WAITING, alsoCalled: { folder: "out", output: "out" }, help: HELP };
/** What only a swipe of their ad takes, as typed. */
export const swipeOnly = ({ values, on }: Pick<ReadOptions, "values" | "on">): string | null => values.refs ? "--refs" : on.has("no-brand-info") ? "--no-brand-info" : null;

export const NO_COPY: Record<OrderType, string> = {
  native: `Which script are the pictures for? Use --script <file>, or --ad "<the ad's words>".`,
  "copy-derived": `copy-derived pictures need the ad copy: --script <file> or --ad "<the ad's words>".`,
  template: `Templates need the ad copy: --script <file> or --ad "<the ad's words>".`,
  meme: `What are the memes for? Give the ad copy or a brief with --script <file>, or --ad "<the words>".`,
  "visual-format": `What are the visual formats for? Give the ad copy or a brief with --script <file>, or --ad "<the words>".`,
};
/** Of each shape, when nobody says. The formats a member names are one each. */
const usualCount = (type: OrderType, named: number): number | undefined =>
  type === "template" ? undefined : named || (isWritten(type) ? 10 : 4);

/** Minutes to wait and the folder to save in, for an order and for `image result`. */
export function waiting(values: Record<string, string>, on: Set<string>): { wait: boolean; timeoutMs: number; out?: string } | { error: string } {
  const minutes = Number(values.timeout ?? 30);
  if (!(minutes >= 1 && minutes <= 120)) return { error: "--timeout takes minutes, 1 to 120." };
  if (values.out && !isLocalPath(values.out)) return { error: "--out takes a folder on this computer." };
  return { wait: !on.has("no-wait"), timeoutMs: minutes * 60_000, out: values.out };
}

export const listOf = (typed = "") => [...new Set(typed.split(",").map((one) => one.trim()).filter(Boolean))];

const nameOf = (file: string) => {
  const name = path.basename(file.replace(/\s+/g, " "));
  return name.length > 80 ? `${name.slice(0, 80)}…` : name;
};

/** What a script file says, without the notes around it. */
function fromFile(text: string, file?: string): ScriptWords {
  const { words, left, ads } = spokenWords(text), name = file ? nameOf(file) : "the script";
  const without = left.length > 1 ? `${left.slice(0, -1).join(", ")} and ${left.at(-1)}` : left[0];
  const said = ads ? `${name} holds ${ads} ads. To give each its own pictures, put each in a file of its own.`
    : without && `From ${name} only the words that are spoken go in, without ${without}.`;
  return { copy: words, ...(file ? { file } : {}), ...(said ? { left: said } : {}) };
}

/** A script as a file, as words, or piped in. */
export function wordsOf(flag: "script" | "ad" | "input", value: string, read: ReadWords): ScriptWords | { error: string } {
  if (value === "-") return fromFile(read.readStdin());
  if (flag !== "script" && value.startsWith("@@")) return { copy: value.slice(1) };
  if (flag !== "script" && !value.startsWith("@")) return { copy: value };
  const file = value.replace(/^@/, "");
  try {
    if (!isLocalPath(file)) return { error: `--${flag} takes a file on this computer. Save the script to a file first.` };
    return fromFile(read.readText(file), file);
  } catch (error) {
    return { error: `--${flag}: can't read "${nameOf(file)}"` + (whyNot(error) || `. Check the file's name, or give the words themselves with --${flag === "script" ? "ad" : flag} "<the ad's words>".`) };
  }
}

type Typed = Pick<ReadOptions, "values" | "on">;

export const ONLY_AN_IDEA = 'Pictures are made from finished copy. You only have an idea, so write the copy first: exodus genesis run --brief "<your idea>". Then run image on what it wrote.';

/** Every option of an order, with the ones it doesn't have refused. */
export function readOrder(args: readonly string[]): ReadOptions | { error: string } {
  if (args.some((arg) => /^--subject(?:=|$)/.test(arg))) return { error: "--subject only works with --type ref-match." };
  const options = readOptions(args, ORDER);
  if (isError(options)) return options;
  const only = options.many.swipe ? null : swipeOnly(options);
  if (only) return { error: only === "--refs" ? "--refs only works with --type ref-match, or with --swipe." : `${only} is for swipes of their ads. Add --swipe "<their ad>", or leave it out.` };
  const { from = "copy" } = options.values;
  if (from !== "copy") return { error: from === "idea" ? ONLY_AN_IDEA : `--from can't be "${from}" here: these pictures are made from your copy. Give it with --script <file> or --ad "<the ad's words>". ` +
    'For a template of yours: exodus image from "<name>" --swap text "<new>"' };
  if (!options.words.length) return options;
  return { error: `"${options.words[0]}" doesn't belong to an option. Put words with spaces between quotes, or save them to a file and use --script <file>.` };
}

/** The words of the one script an order names, or undefined when it names none. */
export function scriptOf({ values }: Pick<Typed, "values">, read: ReadWords): ScriptWords | undefined | { error: string } {
  const sources = (["script", "ad", "input"] as const).filter((flag) => values[flag] !== undefined);
  if (sources.length > 1) return { error: `Use one of --${sources.join(" and --")}, not both.` };
  const [flag] = sources, said = flag ? wordsOf(flag, values[flag], read) : undefined;
  if (!said || isError(said)) return said;
  const copy = said.copy.trim();
  return copy.length < 3 ? { error: `--${flag}: the script is empty or too short to make pictures from.` } : { ...said, copy };
}

/** A list of ads: it opens on 1., and goes on 2. 3. or with a line left open before each. Words before the 1. make it a list inside one ad. */
function areAds(words: string): boolean {
  const lines = words.split("\n");
  const starts = lines.flatMap((line, at) => { const number = /^\s*(?:#{1,6}\s*)?(\d{1,3})[.)]\s+\S/.exec(line)?.[1]; return number ? [{ at, number: Number(number) }] : []; });
  if (starts[0]?.at !== 0 || starts[0].number !== 1) return false;
  const isRun = starts.every(({ number }, at) => number === at + 1);
  return (isRun ? starts : starts.filter(({ at }) => !lines[at - 1]?.trim())).length > 1;
}

/** The kind of an order that has one. Without --type, numbered ads are a template each and everything else is native. */
export const typeOf = ({ type, script }: Record<string, string>, said?: ScriptWords): OrderType =>
  orderType(type) ?? (script === undefined && said && areAds(said.copy) ? "template" : "native");

export function kindOf(type: OrderType, { values, on }: Typed): KindAsk | { error: string } {
  if (type !== "template" && (on.has("realistic") || values.realism)) {
    return { error: `--${values.realism ? "realism" : "realistic"} only works with --type template.` };
  }
  if (values.realism && !["realistic", "off"].includes(values.realism)) return { error: "--realism takes realistic or off." };
  const formats = listOf(values.format);
  if (formats.length && type === "copy-derived") {
    return { error: "--format names a native template, a template, a meme or a visual format, and copy-derived pictures don't take one. Add --type native, template, meme or visual-format." };
  }
  if (values.count && values.variations) return { error: "--count and --variations are the same option. Keep one." };
  const typed = values.count ?? values.variations;
  const count = typed === undefined ? usualCount(type, formats.length) : Number(typed);
  if (count !== undefined && (!Number.isInteger(count) || count < 1 || count > MAX_COUNT)) {
    return { error: `--count is how many pictures to make in each shape, 1 to ${MAX_COUNT}.` };
  }
  if (count !== undefined && count < formats.length) {
    return { error: `--format names ${formats.length} and --count is ${count}. Ask for ${formats.length} or more, or name fewer.` };
  }
  return { type, count, formats, realistic: on.has("realistic") || values.realism === "realistic" };
}

export function choicesOf({ values, on }: Typed, read: ReadWords): OrderChoices | { error: string } {
  if (values.steer && values.direction) return { error: "--steer and --direction are the same option. Keep one." };
  const aspects = listOf(values.aspect ?? "1:1");
  const wrong = aspects.find((shape) => !ASPECTS.includes(shape));
  if (wrong || !aspects.length) return { error: `--aspect takes 1:1, 4:5 or 9:16, or a few with commas between them. "${wrong ?? values.aspect}" isn't one.` };
  const phone = values.phone?.trim().toLowerCase();
  if (phone !== undefined && !["older", "newer"].includes(phone)) return { error: "--phone takes older or newer." };
  if (phone && values.style) return { error: "Keep --style or --phone, not both: a style is a camera of its own." };
  if (values.request && !/^[\w-]{8,100}$/.test(values.request)) return { error: "--request takes 8 to 100 letters, numbers, - or _." };
  const how = waiting(values, on), direction = textOf(values.steer ?? values.direction, values.steer ? "steer" : "direction", read), mechanism = textOf(values.mechanism, "mechanism", read);
  if (isError(how)) return how;
  if (isError(direction)) return direction;
  return isError(mechanism) ? mechanism : {
    ...how, aspects, direction: direction?.trim(), style: values.style, phone, person: values.person, persona: values.persona,
    mechanism: mechanism?.trim(), model: values.model, name: values.name, request: values.request, price: on.has("price"), yes: on.has("yes"),
  };
}

/** Pictures an idea is written for, straight from the ad. */
export const isWritten = (type: OrderType) => type === "native" || type === "copy-derived";
export const NO_PHOTO = "--phone is for native and copy-derived pictures, and this order has none. Leave it out, or pick a camera look with --style.";
export const NO_DIRECTION = "Native pictures made from a script don't take a direction, so nothing was sent. Use --style for the look, --person for who is in them, --format for a native template that takes one, --type copy-derived " +
  'to have it in the pictures, or change a finished one with: exodus image edit <picture> --say "<what to change>"';

export function readAsk(args: readonly string[], read: ReadWords): ImageAsk | { error: string } {
  const options = readOrder(args);
  if (isError(options)) return options;
  const said = scriptOf(options, read);
  if (isError(said)) return said;
  const type = typeOf(options.values, said), choices = choicesOf(options, read);
  if (isError(choices)) return choices;
  const kind = kindOf(type, options);
  if (isError(kind)) return kind;
  if (choices.phone && !isWritten(type)) return { error: NO_PHOTO };
  if (said && choices.direction && isPlainNative(kind)) return { error: NO_DIRECTION };
  if (!said && !(type === "native" && choices.direction)) return { error: NO_COPY[type] };
  return { ...said, ...kind, ...choices };
}

export function readResultAsk(args: readonly string[]): { orderId?: string; wait: boolean; timeoutMs: number; out?: string } | { error: string } {
  const options = readOptions(args, RESULT);
  if (isError(options)) return options;
  if (options.words.length > 1) return { error: "Give one order id: exodus image result <id>" };
  const how = waiting(options.values, options.on);
  return "error" in how ? how : { orderId: options.words[0], ...how };
}
