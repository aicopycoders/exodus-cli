// `--add` and `--drop` of `exodus image page`: a kind of picture by the name a member calls it, found among what is picked
// and then in the lists that `exodus image` picks from.
import { listOf } from "../lib/image-order-args.js";
import { slug } from "../lib/image-order-folder.js";
import { orderType, type OrderType } from "../lib/image-order-lines.js";
import { refusal } from "../lib/image-order-wait.js";
import { IMAGE_CHOICES } from "../lib/native-templates.js";
import { outsideLine } from "../lib/outside-text.js";
import { cutOrFault, isRecord } from "../lib/post-and-wait.js";
import { AD_TYPE_NAMES } from "../lib/template-constants.js";
import { isError } from "../lib/text-flag.js";
import type { PageDeps } from "./image-page-door.js";
import type { Kind } from "./image-page-lines.js";
import { countedName, LISTED_BY, oneOf, unnamed, type KindAsk, type KindChange } from "./image-page-new.js";

type Choice = Omit<Kind, "count">;
/** `typed`: the name in --format. That is what is sent, since only the dashboard knows the templates a brand saved itself. */
type Named = Kind & { typed?: string };

/** Case, spaces and punctuation don't count in a name. */
const plain = (name: string) => slug(name, "", Infinity);
const isSame = (one: Choice) => (kind: Choice) => kind.type === one.type && kind.id === one.id;
const isCalled = (name: string) => (kind: Choice) => [plain(kind.id), plain(kind.name)].includes(plain(name));
/** The id counts too: a template that got a new name keeps the id that was made of its first one. */
const hasWords = (name: string) => (kind: Choice) => plain(name) !== "" && plain(name).split("-").every((word) => `${plain(kind.name)} ${plain(kind.id)}`.includes(word));

/** The type a word stands for: "Templates" is template, "native" is every native image, "reptile" only the plain one. */
function typeSaid(words: string): OrderType | "reptile" | undefined {
  const word = plain(words), one = word.replace(/s$/, "");
  return one === "reptile" ? "reptile" : orderType(word) ?? orderType(one);
}
/** "visual format: receipt" is the receipt among the visual formats. */
function readName(said: string): { type?: string; name: string } {
  const [, before = "", name = said] = /^([^:]+):\s*(.+)$/.exec(said) ?? [], type = typeSaid(before);
  return type ? { type, name } : { name: said };
}

/** The lists, one after the other. The templates are the ones this CLI knows. */
async function everyKind(deps: Pick<PageDeps, "get">): Promise<Choice[] | { error: string }> {
  const found: Choice[] = Object.entries(AD_TYPE_NAMES).map(([id, name]) => ({ type: "template", id, name }));
  for (const [type, kind] of [["native", "natives"], ["meme", "memes"], ["visual-format", "visual-formats"]]) {
    const res = await deps.get(`${IMAGE_CHOICES}?kind=${kind}`).catch(() => null);
    if (!res || cutOrFault(res)) return { error: "The dashboard didn't answer. Try again in a minute." };
    if (!res.ok || !isRecord(res.data) || !Array.isArray(res.data.matches)) return { error: refusal(res) };
    found.push(...(res.data.matches as { id: string; name: string }[]).map(({ id, name }) => ({ type, id, name })));
  }
  return found;
}

/**
 * The names in a list with commas between them. A name can have one itself ("Just me, up close"): one that is there
 * whole goes in as `as` says it, the longest first.
 */
function namesIn(typed: string, known: readonly Choice[], as: (kind: Choice) => string): string[] {
  const names = listOf(typed);
  for (let at = 0; at < names.length; at++) {
    for (let end = names.length; end > at + 1; end--) {
      const [, said = "", count = ""] = /^([^=]*?)\s*(=[^,]*)?$/.exec(names.slice(at, end).join(", ")) ?? [], { type, name } = readName(said);
      const kind = known.find((one) => (!type || one.type === type) && plain(name) !== "" && isCalled(name)(one));
      if (kind) names.splice(at, end - at, `${as(kind)}${count}`);
    }
  }
  return names;
}
const inFull = ({ type, id }: Choice) => `${type}: ${id}`;

const SAVED = 'A template you saved yourself: --add "template: <its name>".';
const MOST_NAMED = 5;
function whichOne(name: string, found: Choice[]): { error: string } {
  const types = new Set(found.map(({ type }) => type)), isTwice = (kind: Choice) => found.some((one) => one !== kind && one.type === kind.type && one.name === kind.name);
  const shown = found.slice(0, MOST_NAMED).map((kind) => `${outsideLine(kind.name, 60)} (${isTwice(kind) ? kind.id : kind.type})`);
  return { error: `"${name}" can be ${oneOf(found.length > MOST_NAMED ? [...shown, "another"] : shown)}. Say which one${types.size > 1 ? `, like "${found[0].type}: ${name}"` : ""}.` };
}

/** An id is one kind, also where others have the same as their name. */
function withId<T extends Choice>(id: string, among: readonly T[]): T | undefined {
  const [exact, another] = among.filter((kind) => kind.id === id);
  return another ? undefined : exact;
}

/** The one kind with this name, else the one with these words in its name. One that is picked goes before the others. */
function theOne(name: string, picked: readonly Kind[], all: readonly Choice[]): Choice | undefined | { error: string } {
  const called = all.filter(isCalled(name)), exact = withId(name, called);
  if (exact) return exact;
  // Two memes can share a name: then the one that is picked, or the first, which takes a style and a person.
  if (called.length) return new Set(called.map(({ type }) => type)).size > 1 ? whichOne(name, called) : called.find((kind) => picked.some(isSame(kind))) ?? called[0];
  const [mine, ...others] = picked.filter(hasWords(name));
  if (mine && !others.length) return mine;
  const found = all.filter(hasWords(name));
  return found.length > 1 ? whichOne(name, found) : found[0];
}

function dropped(kinds: readonly Kind[], said: string): Kind[] | { error: string } {
  const type = typeSaid(said), ofType = kinds.filter((kind) => kind.type === type || (type === "native" && kind.type === "reptile"));
  const { type: only, name } = readName(said), among = kinds.filter((kind) => !only || kind.type === only), called = among.filter(isCalled(name)), exact = withId(name, called);
  const found = ofType.length ? ofType : exact ? [exact] : called.length ? called : among.filter(hasWords(name));
  if (!found.length) return { error: `"${said}" isn't picked. Picked now: ${kinds.map((kind) => outsideLine(kind.name, 60)).join(", ") || "nothing"}.` };
  return found.length > 1 && !ofType.length ? whichOne(name, found) : kinds.filter((kind) => !found.includes(kind));
}

/** The kind that `--add` names. `lists` are only asked for when the word isn't one for a plain kind. */
async function theNamed(said: string, picked: readonly Kind[], lists: () => Promise<Choice[] | { error: string }>): Promise<Choice | { error: string }> {
  const word = typeSaid(said), type = word === "native" ? "reptile" : word;
  if (type === "reptile" || type === "copy-derived") return { type, id: type, name: type };
  if (type) return unnamed(type);
  const all = await lists();
  if (isError(all)) return all;
  const { type: only, name } = readName(said), isOf = (kind: Choice) => !only || kind.type === only;
  // Only the dashboard knows the templates a brand saved itself, and it says so when this isn't one of them.
  const unknown = only === "template" ? { type: only, id: name, name } : undefined;
  return theOne(name, picked.filter(isOf), all.filter(isOf)) ?? unknown ?? { error: `There's no kind called "${said}". See them with: ${oneOf(Object.values(LISTED_BY))}. ${SAVED}` };
}

/** Each kind once: more of one that is there is a higher number. */
function withMore(now: readonly Named[], kind: Named): Named[] {
  const isIt = isSame(kind);
  return now.some(isIt) ? now.map((one) => isIt(one) ? { ...one, count: one.count + kind.count } : one) : [...now, kind];
}

/**
 * What a change of the kinds sends. On a page that is there (`picked` is what it has) how many there are now of each one
 * that was named, so what is clicked meanwhile stays. On a new one, or in place of what is picked, the whole list.
 */
export async function changedKinds(
  picked: readonly Kind[], { kinds, format = "", withFormat, add, drop }: KindChange, isNew: boolean, deps: Pick<PageDeps, "get">,
): Promise<{ kinds: KindAsk[] } | { kindCounts: KindAsk[] } | { error: string }> {
  let known: ReturnType<typeof everyKind> | undefined;
  const lists = () => (known ??= everyKind(deps)), asked = ({ type, id, typed = id, count }: Named): KindAsk => ({ type, name: typed, count });
  /** The lists, for what was typed with a comma in it. The words for a plain kind are no names of theirs. */
  const forNames = async (typed: string) => listOf(typed).filter((name) => !typeSaid(countedName(name).name)).length > 1 ? lists() : [];

  const all = kinds ? await forNames(format) : [];
  if (isError(all)) return all;
  // A name goes without its own commas: they don't count in it, and here they would make it two.
  const typed = kinds && withFormat(all.length ? namesIn(format, all.filter(({ type }) => kinds.some((kind) => kind.type === type)), ({ name }) => name.replaceAll(",", "")).join(",") : format);
  if (isError(typed)) return kinds?.some(({ type }) => type === "template") ? { error: `${typed.error} ${SAVED}` } : typed;
  const ofTyped = typed?.some(({ type }) => LISTED_BY[type]) && (add.length || drop.length) ? await lists() : [];
  if (isError(ofTyped)) return ofTyped;
  /** With the id and the name that --add and --drop find it by. */
  const listed = ({ type, name, count }: KindAsk): Named => {
    const called = ofTyped.filter((one) => one.type === type && isCalled(name)(one));
    return { ...(withId(name, called) ?? called[0] ?? { type, id: name, name }), typed: name, count };
  };
  let now = typed ? typed.map(listed).reduce<Named[]>(withMore, []) : [...picked];
  const named: Choice[] = [];
  for (const said of drop.flatMap((one) => namesIn(one, now, inFull))) {
    const left = dropped(now, said);
    if (isError(left)) return left;
    named.push(...now.filter((kind) => !left.includes(kind)));
    now = left;
  }
  for (const one of add) {
    const those = await forNames(one);
    if (isError(those)) return those;
    const names = namesIn(one, [...now, ...those], inFull).map(countedName), found = await Promise.all(names.map(({ name }) => theNamed(name, now, lists)));
    // "template: The old, the new" can be one the brand saved itself, and only the dashboard knows those.
    const whole = found.some(isError) && names.length > 1 && readName(one).type === "template" ? countedName(one) : undefined;
    for (const [at, { name, count }] of (whole ? [whole] : names).entries()) {
      const kind = whole ? await theNamed(name, now, lists) : found[at];
      if (isError(kind)) return kind;
      now = withMore(now, { ...kind, count });
      named.push(kind);
    }
  }
  if (typed || isNew) return { kinds: now.map(asked) };
  return { kindCounts: named.filter((kind, at) => named.findIndex(isSame(kind)) === at).map((kind) => asked({ ...kind, count: now.find(isSame(kind))?.count ?? 0 })) };
}
