import { listOf } from "../lib/image-order-args.js";
import { slug } from "../lib/image-order-folder.js";
import { orderType } from "../lib/image-order-lines.js";
import { refusal } from "../lib/image-order-wait.js";
import { IMAGE_CHOICES } from "../lib/native-templates.js";
import { outsideLine } from "../lib/outside-text.js";
import { cutOrFault, isRecord } from "../lib/post-and-wait.js";
import { AD_TYPE_NAMES } from "../lib/template-constants.js";
import { isError } from "../lib/text-flag.js";
import { countedName, LISTED_BY, oneOf, unnamed } from "./image-page-new.js";
const plain = (name) => slug(name, "", Infinity);
const isSame = (one) => (kind) => kind.type === one.type && kind.id === one.id;
const isCalled = (name) => (kind) => [plain(kind.id), plain(kind.name)].includes(plain(name));
const hasWords = (name) => (kind) => plain(name) !== "" && plain(name).split("-").every((word) => `${plain(kind.name)} ${plain(kind.id)}`.includes(word));
function typeSaid(words) {
    const word = plain(words), one = word.replace(/s$/, "");
    return one === "reptile" ? "reptile" : orderType(word) ?? orderType(one);
}
function readName(said) {
    const [, before = "", name = said] = /^([^:]+):\s*(.+)$/.exec(said) ?? [], type = typeSaid(before);
    return type ? { type, name } : { name: said };
}
async function everyKind(deps) {
    const found = Object.entries(AD_TYPE_NAMES).map(([id, name]) => ({ type: "template", id, name }));
    for (const [type, kind] of [["native", "natives"], ["meme", "memes"], ["visual-format", "visual-formats"]]) {
        const res = await deps.get(`${IMAGE_CHOICES}?kind=${kind}`).catch(() => null);
        if (!res || cutOrFault(res))
            return { error: "The dashboard didn't answer. Try again in a minute." };
        if (!res.ok || !isRecord(res.data) || !Array.isArray(res.data.matches))
            return { error: refusal(res) };
        found.push(...res.data.matches.map(({ id, name }) => ({ type, id, name })));
    }
    return found;
}
function namesIn(typed, known, as) {
    const names = listOf(typed);
    for (let at = 0; at < names.length; at++) {
        for (let end = names.length; end > at + 1; end--) {
            const [, said = "", count = ""] = /^([^=]*?)\s*(=[^,]*)?$/.exec(names.slice(at, end).join(", ")) ?? [], { type, name } = readName(said);
            const kind = known.find((one) => (!type || one.type === type) && plain(name) !== "" && isCalled(name)(one));
            if (kind)
                names.splice(at, end - at, `${as(kind)}${count}`);
        }
    }
    return names;
}
const inFull = ({ type, id }) => `${type}: ${id}`;
const SAVED = 'A template you saved yourself: --add "template: <its name>".';
const MOST_NAMED = 5;
function whichOne(name, found) {
    const types = new Set(found.map(({ type }) => type)), isTwice = (kind) => found.some((one) => one !== kind && one.type === kind.type && one.name === kind.name);
    const shown = found.slice(0, MOST_NAMED).map((kind) => `${outsideLine(kind.name, 60)} (${isTwice(kind) ? kind.id : kind.type})`);
    return { error: `"${name}" can be ${oneOf(found.length > MOST_NAMED ? [...shown, "another"] : shown)}. Say which one${types.size > 1 ? `, like "${found[0].type}: ${name}"` : ""}.` };
}
function withId(id, among) {
    const [exact, another] = among.filter((kind) => kind.id === id);
    return another ? undefined : exact;
}
function theOne(name, picked, all) {
    const called = all.filter(isCalled(name)), exact = withId(name, called);
    if (exact)
        return exact;
    if (called.length)
        return new Set(called.map(({ type }) => type)).size > 1 ? whichOne(name, called) : called.find((kind) => picked.some(isSame(kind))) ?? called[0];
    const [mine, ...others] = picked.filter(hasWords(name));
    if (mine && !others.length)
        return mine;
    const found = all.filter(hasWords(name));
    return found.length > 1 ? whichOne(name, found) : found[0];
}
function dropped(kinds, said) {
    const type = typeSaid(said), ofType = kinds.filter((kind) => kind.type === type || (type === "native" && kind.type === "reptile"));
    const { type: only, name } = readName(said), among = kinds.filter((kind) => !only || kind.type === only), called = among.filter(isCalled(name)), exact = withId(name, called);
    const found = ofType.length ? ofType : exact ? [exact] : called.length ? called : among.filter(hasWords(name));
    if (!found.length)
        return { error: `"${said}" isn't picked. Picked now: ${kinds.map((kind) => outsideLine(kind.name, 60)).join(", ") || "nothing"}.` };
    return found.length > 1 && !ofType.length ? whichOne(name, found) : kinds.filter((kind) => !found.includes(kind));
}
async function theNamed(said, picked, lists) {
    const word = typeSaid(said), type = word === "native" ? "reptile" : word;
    if (type === "reptile" || type === "copy-derived")
        return { type, id: type, name: type };
    if (type)
        return unnamed(type);
    const all = await lists();
    if (isError(all))
        return all;
    const { type: only, name } = readName(said), isOf = (kind) => !only || kind.type === only;
    const unknown = only === "template" ? { type: only, id: name, name } : undefined;
    return theOne(name, picked.filter(isOf), all.filter(isOf)) ?? unknown ?? { error: `There's no kind called "${said}". See them with: ${oneOf(Object.values(LISTED_BY))}. ${SAVED}` };
}
function withMore(now, kind) {
    const isIt = isSame(kind);
    return now.some(isIt) ? now.map((one) => isIt(one) ? { ...one, count: one.count + kind.count } : one) : [...now, kind];
}
export async function changedKinds(picked, { kinds, format = "", withFormat, add, drop }, isNew, deps) {
    let known;
    const lists = () => (known ??= everyKind(deps)), asked = ({ type, id, typed = id, count }) => ({ type, name: typed, count });
    const forNames = async (typed) => listOf(typed).filter((name) => !typeSaid(countedName(name).name)).length > 1 ? lists() : [];
    const all = kinds ? await forNames(format) : [];
    if (isError(all))
        return all;
    const typed = kinds && withFormat(all.length ? namesIn(format, all.filter(({ type }) => kinds.some((kind) => kind.type === type)), ({ name }) => name.replaceAll(",", "")).join(",") : format);
    if (isError(typed))
        return kinds?.some(({ type }) => type === "template") ? { error: `${typed.error} ${SAVED}` } : typed;
    const ofTyped = typed?.some(({ type }) => LISTED_BY[type]) && (add.length || drop.length) ? await lists() : [];
    if (isError(ofTyped))
        return ofTyped;
    const listed = ({ type, name, count }) => {
        const called = ofTyped.filter((one) => one.type === type && isCalled(name)(one));
        return { ...(withId(name, called) ?? called[0] ?? { type, id: name, name }), typed: name, count };
    };
    let now = typed ? typed.map(listed).reduce(withMore, []) : [...picked];
    const named = [];
    for (const said of drop.flatMap((one) => namesIn(one, now, inFull))) {
        const left = dropped(now, said);
        if (isError(left))
            return left;
        named.push(...now.filter((kind) => !left.includes(kind)));
        now = left;
    }
    for (const one of add) {
        const those = await forNames(one);
        if (isError(those))
            return those;
        const names = namesIn(one, [...now, ...those], inFull).map(countedName), found = await Promise.all(names.map(({ name }) => theNamed(name, now, lists)));
        const whole = found.some(isError) && names.length > 1 && readName(one).type === "template" ? countedName(one) : undefined;
        for (const [at, { name, count }] of (whole ? [whole] : names).entries()) {
            const kind = whole ? await theNamed(name, now, lists) : found[at];
            if (isError(kind))
                return kind;
            now = withMore(now, { ...kind, count });
            named.push(kind);
        }
    }
    if (typed || isNew)
        return { kinds: now.map(asked) };
    return { kindCounts: named.filter((kind, at) => named.findIndex(isSame(kind)) === at).map((kind) => asked({ ...kind, count: now.find(isSame(kind))?.count ?? 0 })) };
}
