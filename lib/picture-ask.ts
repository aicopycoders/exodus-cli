// What a member typed after `exodus image edit` or `exodus image like`, read into one order. Everything that can be wrong is said here, in a
// sentence, before a file is read or anything is sent.
import { waiting, wordsOf, type ReadWords } from "./image-order-args.js";
import { toCopy } from "./outside-text.js";
import { ADDED_KINDS, changeSteps, MAX_ADDED, MAX_VERSIONS, PICTURE_SHAPES, type AddedKind, type ChangeStep } from "./picture-change.js";
import { leftEmpty, readOptions, type OptionRules } from "./strict-options.js";
import { isError, textOf } from "./text-flag.js";

export interface AddedPicture { picture: string; as?: AddedKind }
/** The choices a change and a matched picture share. */
export interface PictureChoices {
  say?: string;
  added: AddedPicture[];
  style?: string; person?: string; persona?: string; mechanism?: string; aspectRatio?: string; model?: string;
  count: number;
  out?: string; request?: string;
  wait: boolean; timeoutMs: number; price: boolean; yes: boolean;
}
export interface EditAsk extends PictureChoices {
  picture: string;
  /** What is made of it, in order. */
  steps: ChangeStep[];
  /** What else has to change, beside a spot or a drawing. */
  also?: string;
  where?: string; mark?: string; sketch?: string; erase: boolean;
}
export interface LikeAsk extends PictureChoices {
  /** The pictures to match, each on its own. */
  pictures: string[];
  /** The ad the new pictures run with. */
  script?: string;
  /** Whether the brand goes in. Left out, it goes by the picture: a native keeps the brand out. */
  includeBrandContext?: boolean;
}
type ReadFile = { readText: (file: string) => string };

const TAKES = ["say", "style", "person", "persona", "mechanism", "aspect", "model", "count", "request", "out", "timeout"];
const SWITCHES = ["price", "yes", "wait", "no-wait", "json"];
const ALSO_CALLED: Record<string, string> = {
  prompt: "say", change: "say", text: "say", instruction: "say", steer: "say", direction: "say", look: "style", actor: "person", character: "person",
  buyer: "persona", avatar: "persona", audience: "persona", angle: "mechanism", size: "aspect", ratio: "aspect", shape: "aspect",
  variations: "count", versions: "count", n: "count", number: "count", folder: "out", output: "out", cost: "price", quote: "price", "dry-run": "price",
  attach: "add", with: "add", ref: "add", refs: "add", reference: "add", image: "add", picture: "add",
};
const EDIT: OptionRules = {
  takes: [...TAKES, "also", "where", "mark", "sketch"], switches: [...SWITCHES, "erase"], help: "exodus image edit --help",
  alsoCalled: { ...ALSO_CALLED, rest: "also", spot: "where", at: "where", mask: "mark", circle: "mark", draw: "sketch", drawing: "sketch", remove: "erase", delete: "erase" },
};
const LIKE: OptionRules = {
  takes: [...TAKES, "script", "ad"], switches: [...SWITCHES, "brand-info", "no-brand-info"], help: "exodus image like --help",
  alsoCalled: { ...ALSO_CALLED, subject: "say", copy: "script", file: "script", brand: "brand-info", "no-brand": "no-brand-info" },
};

const oneOf = (all: readonly string[]) => `${all.slice(0, -1).join(", ")} or ${all.at(-1)}`;

/** `--add` may be there several times, each with an `--as` of its own right after it, so they are taken out first. */
function takeAdded(args: readonly string[]): { added: AddedPicture[]; rest: string[] } | { error: string } {
  const added: AddedPicture[] = [], rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const [, name, inline] = /^--(add|as)(?:=([\s\S]*))?$/.exec(args[i]) ?? [];
    if (!name) {
      rest.push(args[i]);
      continue;
    }
    const value = inline ?? (args[i + 1]?.startsWith("--") ? undefined : args[++i]);
    if (name === "add") {
      if (!value?.trim()) return { error: "--add needs a picture: a file, its number, an id or a link." };
      added.push({ picture: value });
      const next = args[i + 1];
      if (!next || !/^--as(=|$)/.test(next)) continue;
      const as = next.includes("=") ? next.slice(5) : args[i + 2];
      const kind = ADDED_KINDS.find((one) => one === as?.toLowerCase());
      if (!kind) return { error: `--as is ${oneOf(ADDED_KINDS)}.${as && !as.startsWith("--") ? ` "${as}" isn't one.` : ""}` };
      added[added.length - 1].as = kind;
      i += next.includes("=") ? 1 : 2;
      continue;
    }
    return { error: "--as says what an added picture shows, so it goes right after its --add." };
  }
  return added.length > MAX_ADDED ? { error: `At most ${MAX_ADDED} other pictures can go in.` } : { added, rest };
}

type Read = { choices: PictureChoices; values: Record<string, string>; on: Set<string>; words: string[] };
export function readChoices(args: readonly string[], rules: OptionRules, read: ReadFile): Read | { error: string } {
  const taken = leftEmpty(args, rules.takes) ?? takeAdded(args);
  if (isError(taken)) return taken;
  const options = readOptions(taken.rest, { ...rules, takes: [...rules.takes, "add", "as"] });
  if (isError(options)) return options;
  const { values, on, words } = options;
  const say = textOf(values.say, "say", read), mechanism = textOf(values.mechanism, "mechanism", read);
  if (isError(say)) return say;
  if (isError(mechanism)) return mechanism;
  const { aspect, style, person, persona, model, request } = values;
  if (aspect && !(PICTURE_SHAPES as readonly string[]).includes(aspect)) return { error: `--aspect takes one of ${oneOf(PICTURE_SHAPES)}. "${aspect}" isn't one.` };
  const count = Number(values.count ?? 1);
  if (!Number.isInteger(count) || count < 1 || count > MAX_VERSIONS) return { error: `--count is how many versions to make, 1 to ${MAX_VERSIONS}.` };
  if (request && !/^[\w-]{8,100}$/.test(request)) return { error: "--request takes 8 to 100 letters, numbers, - or _." };
  const how = waiting(values, on);
  if ("error" in how) return how;
  return {
    values, on, words,
    choices: {
      say: say?.trim(), added: taken.added, style, person, persona, mechanism: mechanism?.trim(), aspectRatio: aspect, model, count, request, ...how,
      price: on.has("price"), yes: on.has("yes"),
    },
  };
}

export function readEditAsk(args: readonly string[], read: ReadFile): EditAsk | { error: string } {
  // A switch leaves its value behind as a loose word, so the likely slip is answered with the right spelling.
  const inline = args.find((arg) => arg.startsWith("--erase="))?.slice(8);
  const parts = readChoices(inline ? args.filter((arg) => !arg.startsWith("--erase=")) : args, EDIT, read);
  if (isError(parts)) return parts;
  const { choices, values, on, words } = parts, erase = on.has("erase");
  const loose = inline ?? words[1];
  if (loose !== undefined) {
    return { error: inline || erase ? `--erase takes no value. Say what has to go: --erase --where ${toCopy(loose, "what it is")}`
      : `"${loose}" doesn't belong to an option. Say the change with --say ${toCopy(loose, "the change")}.` };
  }
  if (!words.length) return { error: "Which picture? Give its number in the order (7), a file, an id or a link." };
  const { where, mark, sketch } = values;
  if (mark && sketch) return { error: "--mark shows a spot and --sketch is a drawing to make real. Use one of the two." };
  const rest = textOf(values.also, "also", read);
  if (isError(rest)) return rest;
  const also = rest?.trim(), steps = changeSteps({ ...choices, also, where, marked: !!mark, sketch: !!sketch, erase, added: choices.added.length, shape: choices.aspectRatio });
  return isError(steps) ? steps : { ...choices, picture: words[0], steps, also, where, mark, sketch, erase };
}

export function readLikeAsk(args: readonly string[], read: ReadWords): LikeAsk | { error: string } {
  const parts = readChoices(args, LIKE, read);
  if (isError(parts)) return parts;
  const { choices, values, on, words } = parts;
  if (!words.length) return { error: 'Which picture do you want more like? Name it first: exodus image like <picture> --say "<what ours has to show>"' };
  if (values.script && values.ad) return { error: "Use one of --script and --ad, not both." };
  if (on.has("brand-info") && on.has("no-brand-info")) return { error: "Use one of --brand-info and --no-brand-info, not both." };
  const flag = values.script ? "script" : "ad", said = values[flag] ? wordsOf(flag, values[flag], read) : undefined;
  if (said && "error" in said) return said;
  const script = said?.copy.trim();
  if (script === "") return { error: `--${flag}: the script is empty.` };
  const includeBrandContext = on.has("brand-info") || (on.has("no-brand-info") ? false : undefined);
  return { ...choices, pictures: words, script, includeBrandContext };
}
