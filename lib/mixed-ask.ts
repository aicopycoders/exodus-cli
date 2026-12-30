// `exodus image` asked for several things at once: more than one kind (--make), more than one script, their ads swiped
// beside them (--swipe). Everything that can be wrong is said here, before anything is sent.
import fs from "node:fs";
import path from "node:path";
import { isPlainNative, linesOf, type KindOrdered, type OrderType } from "./image-order-lines.js";
import {
  choicesOf, isWritten, kindOf, listOf, NO_COPY, NO_DIRECTION, NO_PHOTO, readOrder, scriptOf, swipeOnly, typeOf, type OrderChoices, type ReadWords, type ScriptWords,
} from "./image-order-args.js";
import { readMake } from "./make-words.js";
import { inList, type Levels } from "./mixed-parts.js";
import { filesIn, findScripts, folderName, namesFolder, namesOf, scriptPath, whichScript, type Script, type ScriptList } from "./script-files.js";
import type { ReadOptions } from "./strict-options.js";
import { isLink, NEEDS_BRAND_INFO, parseLevels, planSource, TEXT_MAX, type AdSource } from "./swipe-ask.js";
import { isError } from "./text-flag.js";

export interface AdAsk { title: string; source: AdSource }
export interface MixAsk extends OrderChoices {
  scripts: Script[];
  /** What each script gets. Templates have no count when nobody said one: the dashboard counts the ads in each script. */
  kinds: KindOrdered[];
  realistic: boolean;
  ads: AdAsk[];
  /** How close the swipes stay, for each ad. */
  levels: Levels;
  /** Whether --levels said so. */
  levelsNamed: boolean;
  /** The member's own pictures that a swipe looks at, by their Library ids. */
  refs?: string[];
  /** Swipes made without any brand on them. */
  brandless: boolean;
  /** What a choice doesn't reach. Said before anything is sent. */
  notes: string[];
}

/** The most lines one order takes (video/lib/firingPlan.ts). A meme or a visual format is a line of its own. */
const MOST_LINES = 50;

const valuesOf = (args: readonly string[], name: string) =>
  args.flatMap((arg, at) => arg === `--${name}` ? args[at + 1] ?? "" : arg.startsWith(`--${name}=`) ? arg.slice(name.length + 3) : []);

/** Whether this is more than one kind for one script, or a question which script. */
export function isMixed(args: readonly string[], cwd: string): boolean {
  const has = (...names: string[]) => names.some((name) => valuesOf(args, name).length > 0), scripts = valuesOf(args, "script");
  return has("make", "swipe", "levels") || scripts.length > 1 || scripts.some((one) => namesFolder(cwd, scriptPath(cwd, one))) ||
    (!scripts.length && !has("ad", "input", "steer", "direction"));
}

const listed = (all: readonly string[], last = "and") => all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} ${last} ${all.at(-1)}`;
const named = (types: readonly OrderType[]) => listed(types.map((type) => inList(type, 2).slice(2)));

function kindsOf({ values, many, on }: ReadOptions, said: ScriptWords | undefined): { type: OrderType; count?: number }[] | { error: string } {
  if (values.make === undefined) {
    const typed = values.type ?? values.count ?? values.variations ?? values.script ?? values.ad ?? values.input;
    // Their ads alone are an order too.
    if (many.swipe && typed === undefined) return [];
    const type = typeOf(values, said), kind = kindOf(type, { values, on });
    return isError(kind) ? kind : [{ type, count: kind.count }];
  }
  const other = ["type", "count", "variations"].find((name) => values[name] !== undefined);
  return other ? { error: `--make says which kinds and how many of each, so leave --${other} out.` } : readMake(values.make);
}

/** What one kind can't take that the whole order asked for, naming the kind and what to leave out. */
function cantMix(types: readonly OrderType[], { aspects, phone }: OrderChoices, { values, on }: ReadOptions): string | null {
  if (phone && !types.some(isWritten)) return NO_PHOTO;
  if (!types.length) {
    if (values.format) return '--format names a template, a meme or a visual format, and this order has only swipes. Leave it out, or add the script those are for: --script <file> --make "2 template".';
    if (on.has("realistic") || (values.realism ?? "off") !== "off") {
      return `--${values.realism ? "realism" : "realistic"} is a finish for templates only, and this order has only swipes. Leave it out. A look for the swipes goes with --style "<name>".`;
    }
  }
  const others = types.filter((type) => type !== "template");
  if (types.includes("template") && aspects.includes("4:5")) return "Templates come in 1:1 and 9:16 only. Leave 4:5 out, or leave the templates out.";
  if ((on.has("realistic") || values.realism === "realistic") && types.includes("template") && others.length) {
    return `--realistic is a finish for templates only, and this order has ${named(others)} pictures too. Leave it out, or order the templates on their own.`;
  }
  const laidOut = types.filter((type) => !isWritten(type));
  return values.format && laidOut.length > 1 ? `--format names the layouts of one kind, and this order has ${named(laidOut)}. Leave --format out, or order that kind on its own.` : null;
}

/** The one kind --format names in this order: the kind with layouts, else the native templates. */
const namedKind = (types: readonly OrderType[]): OrderType | undefined =>
  types.length === 1 ? types[0] : types.find((type) => !isWritten(type)) ?? "native";

/** What the buyer, the idea, the direction and the phone don't reach. The server says the same of the first two; it isn't asked about swipes. */
function unreached(kinds: readonly KindOrdered[], { persona, mechanism, direction, phone }: OrderChoices, swipes: boolean): string[] {
  const types = kinds.map(({ type }) => type), written = types.filter(isWritten);
  return [
    ...(persona && kinds.some(isPlainNative) ? ["The persona doesn't reach the Native pictures: those are written from the ad alone."] : []),
    ...(mechanism && written.length ? [`The mechanism doesn't reach the ${listed(written.map((type) => type === "native" ? "Native" : type))} pictures: those argue what the ad itself says.`] : []),
    ...(direction && kinds.some(isPlainNative) ? ["The Native pictures don't take the direction."] : []),
    ...(phone && (swipes || written.length < types.length) ? ["Only the native and copy-derived pictures look taken with that phone."] : []),
  ];
}

const TOP_AD_ID = /^m?\d{6,}$/;
function adOf(typed: string, read: ReadWords): AdAsk | { error: string } {
  const ad = typed.trim();
  if (isLink(ad)) return { title: `the ad ${/[?&]id=(\d+)/.exec(ad)?.[1] ?? "in that link"}`, source: { kind: "top", topAd: ad } };
  if (TOP_AD_ID.test(ad)) return { title: `the ad ${ad}`, source: { kind: "top", topAd: ad } };
  const source = planSource([ad], {}, read);
  return isError(source) ? source : { title: `the ad ${ad}`, source };
}

const IS_PICTURE = /^(?!\.).+\.(?:png|jpe?g|webp)$/i;
/** Two ways to the same folder. */
function sameFolder(one: string, other: string): boolean {
  try {
    const [a, b] = [one, other].map((dir) => fs.statSync(dir, { bigint: true }));
    return a.dev === b.dev && a.ino === b.ino;
  } catch {
    return false;
  }
}

/** Each ad that was named. A folder is every picture in it, so the new pictures can't go in there. */
function adsOf(typed: readonly string[], read: ReadWords, cwd: string, out: string | undefined): AdAsk[] | { error: string } {
  const named: string[] = [];
  for (const one of typed) {
    const inside = namesFolder(cwd, one) ? filesIn(cwd, one, IS_PICTURE) : [one.trim()];
    if (!inside.length) return { error: `There's no picture in ${folderName(one)}: no .png, .jpg or .webp file.` };
    named.push(...inside);
  }
  const ads: AdAsk[] = [];
  for (const one of named) {
    const ad = adOf(one, read);
    if (isError(ad)) return ad;
    ads.push(ad);
  }
  const files = namesOf(named.filter((_, at) => ads[at].source.kind === "paste"));
  const titled = ads.map((ad) => ad.source.kind === "paste" ? { ...ad, title: files.shift()! } : ad), places = named.map((one) => path.resolve(cwd, one));
  if (out !== undefined && places.some((place, at) => ads[at].source.kind === "paste" && sameFolder(path.dirname(place), path.resolve(cwd, out)))) {
    return { error: `The ads are in ${out} too, and the next command could take the new pictures for more of them. Choose another folder with --out <folder>.` };
  }
  const twice = places.findIndex((place, at) => places.indexOf(place) !== at);
  return twice < 0 ? titled : { error: `${path.basename(titled[twice].title)} is there twice. For more swipes of one ad, say how many with --levels "L1=2".` };
}

export function readMix(args: readonly string[], read: ReadWords, cwd: string): MixAsk | { which: ScriptList } | { error: string } {
  const options = readOrder(args);
  if (isError(options)) return options;
  const { values, many, on } = options, said = (values.ad ?? values.input) === undefined ? undefined : scriptOf(options, read);
  if (isError(said)) return said;
  const made = kindsOf(options, said), choices = choicesOf(options, read), only = swipeOnly(options);
  if (isError(made)) return made;
  if (isError(choices)) return choices;
  if (values.levels !== undefined && !many.swipe) return { error: '--levels says how close the swipes stay to their ad. Add --swipe "<their ad>" for each ad.' };
  const levels = parseLevels(values.levels ?? "L1=1");
  if (typeof levels === "string") return { error: `${levels}.` };

  if (only && made.length) return { error: `${only} is for swipes only, and this order has pictures for a script too. Leave it out, or order the swipes on their own.` };
  const brandless = on.has("no-brand-info");
  if (brandless && choices.mechanism) return { error: NEEDS_BRAND_INFO };

  const types = made.map(({ type }) => type), cant = cantMix(types, choices, options);
  if (cant) return { error: cant };
  const { format, realism } = values, kinds: KindOrdered[] = [];
  let realistic = false;
  for (const { type, count } of made) {
    const kind = kindOf(type, { values: { ...(count === undefined ? {} : { count: String(count) }), ...(format && type === namedKind(types) ? { format } : {}), ...(realism ? { realism } : {}) }, on });
    if (isError(kind)) return kind;
    realistic ||= kind.realistic;
    kinds.push({ type, count: kind.count, formats: kind.formats, style: choices.style });
  }
  if (kinds.reduce((sum, kind) => sum + linesOf({ ...kind, aspects: choices.aspects }).length, 0) > MOST_LINES) {
    return { error: `That's too many different memes, visual formats and templates for one order: at most ${MOST_LINES} for each script. Ask for fewer.` };
  }

  const ads = adsOf(many.swipe ?? [], read, cwd, values.out);
  if (isError(ads)) return ads;
  if (choices.direction && kinds.length && !ads.length && kinds.every(isPlainNative)) return { error: NO_DIRECTION };
  for (const [name, words = ""] of ads.length ? [["mechanism", choices.mechanism], [values.steer ? "steer" : "direction", choices.direction]] : []) {
    if (words.length > TEXT_MAX) return { error: `--${name} is ${words.length} characters, and a swipe takes ${TEXT_MAX} at most. Shorten it.` };
  }
  const scripts = kinds.length ? scriptsOf(options, said, read, cwd, types[0]) : [];
  return "error" in scripts || "which" in scripts ? scripts : {
    ...choices, scripts, kinds, realistic, ads, levels, levelsNamed: values.levels !== undefined, refs: values.refs ? listOf(values.refs) : undefined, brandless, notes: unreached(kinds, choices, ads.length > 0),
  };
}

function scriptsOf({ many }: ReadOptions, said: ScriptWords | undefined, read: ReadWords, cwd: string, type: OrderType): Script[] | { which: ScriptList } | { error: string } {
  if (said) return [{ ...said, title: said.file ? path.basename(said.file) : "the script" }];
  if (many.script) {
    const found = findScripts(many.script, read, cwd);
    if ("choose" in found) return { which: whichScript(read, cwd, found.choose)! };
    return "scripts" in found ? found.scripts : found;
  }
  const which = whichScript(read, cwd);
  return which ? { which } : { error: NO_COPY[type] };
}
