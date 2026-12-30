import fs from "node:fs";
import path from "node:path";
import { isPlainNative, linesOf } from "./image-order-lines.js";
import { choicesOf, isWritten, kindOf, listOf, NO_COPY, NO_DIRECTION, NO_PHOTO, readOrder, scriptOf, swipeOnly, typeOf, } from "./image-order-args.js";
import { readMake } from "./make-words.js";
import { inList } from "./mixed-parts.js";
import { filesIn, findScripts, folderName, namesFolder, namesOf, scriptPath, whichScript } from "./script-files.js";
import { isLink, NEEDS_BRAND_INFO, parseLevels, planSource, TEXT_MAX } from "./swipe-ask.js";
import { isError } from "./text-flag.js";
const MOST_LINES = 50;
const valuesOf = (args, name) => args.flatMap((arg, at) => arg === `--${name}` ? args[at + 1] ?? "" : arg.startsWith(`--${name}=`) ? arg.slice(name.length + 3) : []);
export function isMixed(args, cwd) {
    const has = (...names) => names.some((name) => valuesOf(args, name).length > 0), scripts = valuesOf(args, "script");
    return has("make", "swipe", "levels") || scripts.length > 1 || scripts.some((one) => namesFolder(cwd, scriptPath(cwd, one))) ||
        (!scripts.length && !has("ad", "input", "steer", "direction"));
}
const listed = (all, last = "and") => all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} ${last} ${all.at(-1)}`;
const named = (types) => listed(types.map((type) => inList(type, 2).slice(2)));
function kindsOf({ values, many, on }, said) {
    if (values.make === undefined) {
        const typed = values.type ?? values.count ?? values.variations ?? values.script ?? values.ad ?? values.input;
        if (many.swipe && typed === undefined)
            return [];
        const type = typeOf(values, said), kind = kindOf(type, { values, on });
        return isError(kind) ? kind : [{ type, count: kind.count }];
    }
    const other = ["type", "count", "variations"].find((name) => values[name] !== undefined);
    return other ? { error: `--make says which kinds and how many of each, so leave --${other} out.` } : readMake(values.make);
}
function cantMix(types, { aspects, phone }, { values, on }) {
    if (phone && !types.some(isWritten))
        return NO_PHOTO;
    if (!types.length) {
        if (values.format)
            return '--format names a template, a meme or a visual format, and this order has only swipes. Leave it out, or add the script those are for: --script <file> --make "2 template".';
        if (on.has("realistic") || (values.realism ?? "off") !== "off") {
            return `--${values.realism ? "realism" : "realistic"} is a finish for templates only, and this order has only swipes. Leave it out. A look for the swipes goes with --style "<name>".`;
        }
    }
    const others = types.filter((type) => type !== "template");
    if (types.includes("template") && aspects.includes("4:5"))
        return "Templates come in 1:1 and 9:16 only. Leave 4:5 out, or leave the templates out.";
    if ((on.has("realistic") || values.realism === "realistic") && types.includes("template") && others.length) {
        return `--realistic is a finish for templates only, and this order has ${named(others)} pictures too. Leave it out, or order the templates on their own.`;
    }
    const laidOut = types.filter((type) => !isWritten(type));
    return values.format && laidOut.length > 1 ? `--format names the layouts of one kind, and this order has ${named(laidOut)}. Leave --format out, or order that kind on its own.` : null;
}
const namedKind = (types) => types.length === 1 ? types[0] : types.find((type) => !isWritten(type)) ?? "native";
function unreached(kinds, { persona, mechanism, direction, phone }, swipes) {
    const types = kinds.map(({ type }) => type), written = types.filter(isWritten);
    return [
        ...(persona && kinds.some(isPlainNative) ? ["The persona doesn't reach the Native pictures: those are written from the ad alone."] : []),
        ...(mechanism && written.length ? [`The mechanism doesn't reach the ${listed(written.map((type) => type === "native" ? "Native" : type))} pictures: those argue what the ad itself says.`] : []),
        ...(direction && kinds.some(isPlainNative) ? ["The Native pictures don't take the direction."] : []),
        ...(phone && (swipes || written.length < types.length) ? ["Only the native and copy-derived pictures look taken with that phone."] : []),
    ];
}
const TOP_AD_ID = /^m?\d{6,}$/;
function adOf(typed, read) {
    const ad = typed.trim();
    if (isLink(ad))
        return { title: `the ad ${/[?&]id=(\d+)/.exec(ad)?.[1] ?? "in that link"}`, source: { kind: "top", topAd: ad } };
    if (TOP_AD_ID.test(ad))
        return { title: `the ad ${ad}`, source: { kind: "top", topAd: ad } };
    const source = planSource([ad], {}, read);
    return isError(source) ? source : { title: `the ad ${ad}`, source };
}
const IS_PICTURE = /^(?!\.).+\.(?:png|jpe?g|webp)$/i;
function sameFolder(one, other) {
    try {
        const [a, b] = [one, other].map((dir) => fs.statSync(dir, { bigint: true }));
        return a.dev === b.dev && a.ino === b.ino;
    }
    catch {
        return false;
    }
}
function adsOf(typed, read, cwd, out) {
    const named = [];
    for (const one of typed) {
        const inside = namesFolder(cwd, one) ? filesIn(cwd, one, IS_PICTURE) : [one.trim()];
        if (!inside.length)
            return { error: `There's no picture in ${folderName(one)}: no .png, .jpg or .webp file.` };
        named.push(...inside);
    }
    const ads = [];
    for (const one of named) {
        const ad = adOf(one, read);
        if (isError(ad))
            return ad;
        ads.push(ad);
    }
    const files = namesOf(named.filter((_, at) => ads[at].source.kind === "paste"));
    const titled = ads.map((ad) => ad.source.kind === "paste" ? { ...ad, title: files.shift() } : ad), places = named.map((one) => path.resolve(cwd, one));
    if (out !== undefined && places.some((place, at) => ads[at].source.kind === "paste" && sameFolder(path.dirname(place), path.resolve(cwd, out)))) {
        return { error: `The ads are in ${out} too, and the next command could take the new pictures for more of them. Choose another folder with --out <folder>.` };
    }
    const twice = places.findIndex((place, at) => places.indexOf(place) !== at);
    return twice < 0 ? titled : { error: `${path.basename(titled[twice].title)} is there twice. For more swipes of one ad, say how many with --levels "L1=2".` };
}
export function readMix(args, read, cwd) {
    const options = readOrder(args);
    if (isError(options))
        return options;
    const { values, many, on } = options, said = (values.ad ?? values.input) === undefined ? undefined : scriptOf(options, read);
    if (isError(said))
        return said;
    const made = kindsOf(options, said), choices = choicesOf(options, read), only = swipeOnly(options);
    if (isError(made))
        return made;
    if (isError(choices))
        return choices;
    if (values.levels !== undefined && !many.swipe)
        return { error: '--levels says how close the swipes stay to their ad. Add --swipe "<their ad>" for each ad.' };
    const levels = parseLevels(values.levels ?? "L1=1");
    if (typeof levels === "string")
        return { error: `${levels}.` };
    if (only && made.length)
        return { error: `${only} is for swipes only, and this order has pictures for a script too. Leave it out, or order the swipes on their own.` };
    const brandless = on.has("no-brand-info");
    if (brandless && choices.mechanism)
        return { error: NEEDS_BRAND_INFO };
    const types = made.map(({ type }) => type), cant = cantMix(types, choices, options);
    if (cant)
        return { error: cant };
    const { format, realism } = values, kinds = [];
    let realistic = false;
    for (const { type, count } of made) {
        const kind = kindOf(type, { values: { ...(count === undefined ? {} : { count: String(count) }), ...(format && type === namedKind(types) ? { format } : {}), ...(realism ? { realism } : {}) }, on });
        if (isError(kind))
            return kind;
        realistic ||= kind.realistic;
        kinds.push({ type, count: kind.count, formats: kind.formats, style: choices.style });
    }
    if (kinds.reduce((sum, kind) => sum + linesOf({ ...kind, aspects: choices.aspects }).length, 0) > MOST_LINES) {
        return { error: `That's too many different memes, visual formats and templates for one order: at most ${MOST_LINES} for each script. Ask for fewer.` };
    }
    const ads = adsOf(many.swipe ?? [], read, cwd, values.out);
    if (isError(ads))
        return ads;
    if (choices.direction && kinds.length && !ads.length && kinds.every(isPlainNative))
        return { error: NO_DIRECTION };
    for (const [name, words = ""] of ads.length ? [["mechanism", choices.mechanism], [values.steer ? "steer" : "direction", choices.direction]] : []) {
        if (words.length > TEXT_MAX)
            return { error: `--${name} is ${words.length} characters, and a swipe takes ${TEXT_MAX} at most. Shorten it.` };
    }
    const scripts = kinds.length ? scriptsOf(options, said, read, cwd, types[0]) : [];
    return "error" in scripts || "which" in scripts ? scripts : {
        ...choices, scripts, kinds, realistic, ads, levels, levelsNamed: values.levels !== undefined, refs: values.refs ? listOf(values.refs) : undefined, brandless, notes: unreached(kinds, choices, ads.length > 0),
    };
}
function scriptsOf({ many }, said, read, cwd, type) {
    if (said)
        return [{ ...said, title: said.file ? path.basename(said.file) : "the script" }];
    if (many.script) {
        const found = findScripts(many.script, read, cwd);
        if ("choose" in found)
            return { which: whichScript(read, cwd, found.choose) };
        return "scripts" in found ? found.scripts : found;
    }
    const which = whichScript(read, cwd);
    return which ? { which } : { error: NO_COPY[type] };
}
