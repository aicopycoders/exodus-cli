import { isLocalPath } from "./read-bytes.js";
import { closest } from "./strict-options.js";
import { isError, textOf } from "./text-flag.js";
export const LEVELS = ["L1", "L2", "L3", "L4", "L5"];
export const PIECES = ["transcript", "body", "headline", "hook"];
export const AWARENESS = ["unaware", "problem-aware", "solution-aware", "product-aware", "most-aware"];
const ASPECTS = ["1:1", "4:5", "9:16"];
export const TEXT_MAX = 1000;
export const VALUE_FLAGS = new Set([
    "levels", "piece", "persona", "mechanism", "awareness", "direction", "image-direction", "aspect", "refs", "model",
    "top-ad", "transcript", "body", "headline", "cta", "link", "brand-name", "image", "timeout",
    "person", "style", "out", "name", "request",
]);
const SWITCHES = ["wait", "no-wait", "json", "brand-info", "no-brand-info", "price", "yes"];
export const ALSO_CALLED = {
    actor: "person", character: "person", look: "style", buyer: "persona", avatar: "persona", audience: "persona", size: "aspect", ratio: "aspect",
    shape: "aspect", level: "levels", closeness: "levels", folder: "out", output: "out", cost: "price", quote: "price", "dry-run": "price", steer: "direction",
};
function unknownOption(typed) {
    const known = [...VALUE_FLAGS, ...SWITCHES], flag = typed.map((one) => one.flag).find((name) => !known.includes(name));
    if (flag === undefined)
        return null;
    const meant = ALSO_CALLED[flag] ?? closest(flag, known);
    return `--${flag} isn't an option here.${meant ? ` Did you mean --${meant}?` : ""}`;
}
export function spelledOut(flags) {
    const out = {};
    for (const [key, value] of Object.entries(flags)) {
        const at = key.indexOf("="), name = at < 0 ? key : key.slice(0, at), isSwitch = SWITCHES.includes(name);
        if (isSwitch && at >= 0)
            return `--${value === false ? "no-" : ""}${name} takes no value.`;
        out[name] = at >= 0 ? key.slice(at + 1) : isSwitch && value !== false ? true : value;
    }
    return out;
}
export const usage = (line) => ({ code: 1, lines: [line, "See: exodus swipe --help"], usage: true });
export function parseLevels(raw) {
    const out = [];
    for (const part of raw.split(/[,\s]+/).filter(Boolean)) {
        const m = /^(L[1-5])(?:[=:](\d+))?$/i.exec(part);
        if (!m)
            return `--levels takes levels like "L1=2,L3=1" (got "${part}")`;
        const level = m[1].toUpperCase();
        const count = m[2] === undefined ? 1 : Number(m[2]);
        if (!Number.isInteger(count) || count < 0 || count > 10)
            return `each level's count is 0 to 10 (got "${part}")`;
        if (out.some((l) => l.level === level))
            return `${level} is named twice in --levels`;
        if (count > 0)
            out.push({ level, count });
    }
    if (out.length === 0)
        return "--levels needs at least one level with a count above 0";
    return out;
}
const HOW_MANY = 'Say how many at each level, e.g. --levels "L1=1,L3=1" (an image swipe makes a picture for each).';
const FOR_THE_WORDS = "--piece and --awareness are for the words: exodus swipe text (or whole)";
export const NEEDS_BRAND_INFO = "--mechanism needs your brand info, which --no-brand-info turns off. Leave one of them out.";
const isFile = (ad) => /[\\/.]/.test(ad) && isLocalPath(ad);
export const isLink = (ad) => /^(?:https?:\/\/|www\.|(?:[\w-]+\.)*facebook\.com\/)/i.test(ad);
export const ONE_AD = "Name one ad: an id, --top-ad, or a pasted ad, not more than one.";
export const adsNamed = (ids, typed) => [...ids, ...typed.flatMap(({ flag, value }) => (flag === "image" || flag === "top-ad") && value && !value.startsWith("--") ? value : [])];
export function planSource(named, flags, deps) {
    const paste = {};
    for (const flag of ["transcript", "body", "headline", "cta", "link", "brand-name"]) {
        const value = textOf(flags[flag], flag, deps);
        if (isError(value))
            return value;
        if (value !== undefined)
            paste[flag === "brand-name" ? "brandName" : flag] = value;
    }
    if (named.some(isLink))
        return { error: 'A link goes in --top-ad "<link>": the Meta Ad Library link of a Top ad.' };
    const file = flags["image"] === undefined && named.length === 1 && isFile(named[0]);
    const image = file ? named[0] : flags["image"], ids = file ? [] : named;
    if (image !== undefined && (typeof image !== "string" || !image))
        return { error: "--image needs a picture file" };
    const top = flags["top-ad"];
    const pasted = Object.keys(paste).length > 0 || typeof image === "string";
    const given = [ids.length > 0, top !== undefined, pasted].filter(Boolean).length;
    if (given === 0) {
        return { error: "Name the ad: a swipe-library ad id, --top-ad <id or link>, or the ad itself (--transcript/--body/--headline and/or --image)." };
    }
    if (given > 1 || ids.length > 1)
        return { error: ONE_AD };
    if (ids.length === 1)
        return { kind: "id", swipeAdId: ids[0] };
    if (top !== undefined) {
        if (typeof top !== "string" || !top.trim())
            return { error: "--top-ad needs a Top ads id or its Meta Ad Library link" };
        return { kind: "top", topAd: top.trim() };
    }
    if (!paste.transcript && !paste.body && !paste.headline && typeof image !== "string") {
        return { error: "A pasted ad needs its words (--transcript, --body or --headline) or its picture (--image)." };
    }
    return { kind: "paste", fields: paste, ...(typeof image === "string" ? { image } : {}) };
}
function planPieces(raw) {
    if (raw === undefined)
        return {};
    if (typeof raw !== "string" || !raw.trim())
        return { error: `--piece takes ${PIECES.join(", ")} or all` };
    const names = raw.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (names.length === 1 && names[0] === "all")
        return { field: "all" };
    for (const name of names) {
        if (!PIECES.includes(name))
            return { error: `--piece takes ${PIECES.join(", ")} or all (got "${name}")` };
    }
    const unique = [...new Set(names)];
    if (unique.length === 1)
        return { field: unique[0] };
    return { field: "all", fields: unique };
}
function valuesOf(flags, names) {
    const out = {};
    for (const name of names) {
        const value = flags[name];
        if (value === undefined)
            continue;
        if (typeof value !== "string" || !value.trim())
            return { error: `--${name} needs a value` };
        out[name] = value.trim();
    }
    return out;
}
function wordsOf(flags, flag, deps) {
    const value = textOf(flags[flag], flag, deps);
    if (isError(value))
        return value;
    const words = value?.trim();
    if (words && words.length > TEXT_MAX) {
        return { error: `--${flag} is ${words.length} characters; the most the swipe takes is ${TEXT_MAX}, as on the dashboard. Shorten it.` };
    }
    return words ? { words } : {};
}
function planText(flags, deps) {
    const pieces = planPieces(flags["piece"]);
    if (isError(pieces))
        return pieces;
    const mechanism = wordsOf(flags, "mechanism", deps);
    if (isError(mechanism))
        return mechanism;
    const direction = wordsOf(flags, "direction", deps);
    if (isError(direction))
        return direction;
    const given = valuesOf(flags, ["persona", "awareness"]);
    if (isError(given))
        return given;
    if (given.awareness && !AWARENESS.includes(given.awareness)) {
        return { error: `--awareness takes ${AWARENESS.join(", ")} (left out: the same as the source ad)` };
    }
    return {
        ...pieces, ...given,
        ...(mechanism.words ? { mechanism: mechanism.words } : {}),
        ...(direction.words ? { direction: direction.words } : {}),
        ...(flags["brand-info"] === false ? { includeBrandContext: false } : {}),
    };
}
export function planImage(kind, flags, deps) {
    const direction = wordsOf(flags, kind === "image" && flags["direction"] !== undefined ? "direction" : "image-direction", deps);
    if (isError(direction))
        return direction;
    const mechanism = wordsOf(flags, "mechanism", deps);
    if (isError(mechanism))
        return mechanism;
    const brandOff = flags["brand-info"] === false;
    if (kind === "image" && mechanism.words && brandOff) {
        return { error: NEEDS_BRAND_INFO };
    }
    const given = valuesOf(flags, ["persona", "person", "style", "model", "aspect", "refs"]);
    if (isError(given))
        return given;
    const { aspect, refs, ...rest } = given;
    if (aspect && !ASPECTS.includes(aspect))
        return { error: `--aspect takes ${ASPECTS.slice(0, -1).join(", ")} or ${ASPECTS.at(-1)}` };
    return {
        ...rest,
        ...(mechanism.words && !brandOff ? { mechanism: mechanism.words } : {}),
        ...(direction.words ? { direction: direction.words } : {}),
        ...(aspect ? { aspectRatio: aspect } : {}),
        ...(refs ? { referenceImageIds: refs.split(",").map((s) => s.trim()).filter(Boolean) } : {}),
        ...(brandOff ? { includeBrandContext: false } : {}),
    };
}
const CARRIED = ["levels", "persona", "mechanism", "person", "style", "model", "aspect", "refs", "out", "name", "request", "timeout"];
const ONE_ADS_WORDS = ["transcript", "body", "headline", "cta", "link", "brand-name"];
export function orderOfSeveral(ads, flags, typed) {
    const unknown = unknownOption(typed), words = ONE_ADS_WORDS.find((flag) => flags[flag] !== undefined);
    if (unknown)
        return usage(unknown);
    if (words)
        return usage(`--${words} is the words of one ad, and this is an order for several. Leave it out, or swipe that ad on its own.`);
    if (flags["piece"] !== undefined || flags["awareness"] !== undefined)
        return usage(FOR_THE_WORDS);
    if (flags["levels"] === undefined)
        return usage(HOW_MANY);
    const direction = flags["direction"] ?? flags["image-direction"];
    const option = (name, value) => value === undefined ? [] : [typeof value === "string" ? `--${name}=${value}` : `--${name}`];
    return [
        ...ads.map((ad) => `--swipe=${ad}`), ...CARRIED.flatMap((name) => option(name, flags[name])), ...option("direction", direction),
        ...["price", "yes", "json"].filter((name) => flags[name]).map((name) => `--${name}`), ...["wait", "brand-info"].filter((name) => flags[name] === false).map((name) => `--no-${name}`),
    ];
}
function planOrder(flags) {
    const given = valuesOf(flags, ["out", "name", "request"]);
    if (isError(given))
        return given;
    if (given.out && !isLocalPath(given.out))
        return { error: "--out takes a folder on this computer." };
    if (given.request && !/^[\w-]{8,100}$/.test(given.request))
        return { error: "--request takes 8 to 100 letters, numbers, - or _." };
    return { ...given, price: !!flags["price"], yes: !!flags["yes"] };
}
const PICTURE_FLAGS = ["aspect", "refs", "image-direction", "person", "style", "price", "out"];
export function planSwipe(kind, ids, flags, deps, typed = []) {
    const unknown = kind === "text" ? null : unknownOption(typed);
    if (unknown)
        return usage(unknown);
    const source = planSource(ids, flags, deps);
    if (isError(source))
        return usage(source.error);
    let levels;
    if (flags["levels"] === undefined) {
        if (kind !== "text")
            return usage(HOW_MANY);
        levels = [{ level: "L1", count: 1 }];
    }
    else {
        const parsed = typeof flags["levels"] === "string" ? parseLevels(flags["levels"]) : "--levels needs a value";
        if (typeof parsed === "string")
            return usage(parsed);
        levels = parsed;
    }
    const text = kind === "image" ? undefined : planText(flags, deps);
    if (isError(text))
        return usage(text.error);
    if (kind === "image" && (flags["piece"] !== undefined || flags["awareness"] !== undefined)) {
        return usage(FOR_THE_WORDS);
    }
    const image = kind === "text" ? undefined : planImage(kind, flags, deps);
    if (isError(image))
        return usage(image.error);
    const misplaced = kind === "text" ? PICTURE_FLAGS.find((flag) => flags[flag] !== undefined) : undefined;
    if (misplaced)
        return usage(`--${misplaced} is for the picture: exodus swipe image (or whole)`);
    const order = planOrder(flags);
    if (isError(order))
        return usage(order.error);
    const timeoutMs = waitOf(flags);
    if (isError(timeoutMs))
        return usage(timeoutMs.error);
    return { kind, source, levels, ...(text ? { text } : {}), ...(image ? { image } : {}), order, wait: flags["wait"] !== false, json: !!flags["json"], timeoutMs };
}
export function waitOf(flags) {
    if (flags["timeout"] === undefined)
        return 20 * 60_000;
    const minutes = Number(flags["timeout"]);
    return Number.isFinite(minutes) && minutes > 0 && minutes <= 120 ? minutes * 60_000 : { error: "--timeout is minutes, 1 to 120" };
}
