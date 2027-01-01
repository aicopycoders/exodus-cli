import { closest, readOptions } from "../lib/strict-options.js";
import { ALSO_CALLED, parseLevels, planImage, planSource } from "../lib/swipe-ask.js";
import { isError } from "../lib/text-flag.js";
import { STEPS } from "./image-page-lines.js";
import { oneOf, readNew } from "./image-page-new.js";
export const HELP = "exodus image page --help";
export const NO_ID = "Name the page by its id: the last part of its link, or from exodus image page list.";
export const tooMany = (word) => `"${word}" is one word too many. See: ${HELP}`;
const ONLY = {
    swipe: ["top-ad", "image", "levels", "refs", "brand-info", "no-brand-info"],
    new: ["script", "ad", "type", "format", "count", "make", "add", "drop", "phone", "realistic", "no-realistic"],
};
const FIELDS = {
    "top-ad": "swipeAdId", image: "swipeAdId", levels: "levels", style: "style", person: "person", persona: "persona",
    mechanism: "mechanism", direction: "direction", aspect: "aspect", model: "model", refs: "refs", script: "script", ad: "script", phone: "phone",
};
const PICKS = {
    takes: [...Object.keys(FIELDS), "type", "format", "count", "make", "add", "drop", "preset"], repeats: ["add", "drop"],
    switches: ["brand-info", "no-brand-info", "realistic", "no-realistic", "json"], help: HELP,
    alsoCalled: {
        ...Object.fromEntries(Object.entries(ALSO_CALLED).filter(([, option]) => option in FIELDS)),
        copy: "script", text: "script", file: "script", template: "format", templates: "format", kinds: "make", number: "count", images: "count", pictures: "count", remove: "drop",
    },
};
const PAGE = { swipe: "swipes an ad", new: "makes new images", change: "changes a picture" };
const FOR = { swipe: "a swipe of an ad: exodus image page swipe", new: "new images: exodus image page new" };
export const notFor = (page, { goal, option }) => `This page ${PAGE[page]}, and ${option} is for ${FOR[goal]}.`;
function onlyFor({ values, on }, ad, goal) {
    const typed = [...Object.keys(values), ...on], first = (of) => typed.find((option) => ONLY[of].includes(option));
    const theirs = first("swipe"), fresh = first("new"), swipe = theirs ? `--${theirs}` : ad && `"${ad}"`, isNew = fresh && `--${fresh}`;
    const found = [...(swipe ? [{ goal: "swipe", option: swipe }] : []), ...(isNew ? [{ goal: "new", option: isNew }] : [])];
    const other = goal && found.find((only) => only.goal !== goal);
    if (other)
        return { error: notFor(goal, other) };
    if (swipe && isNew)
        return { error: `${swipe} is for a swipe of an ad and ${isNew} is for new images, so they don't go on one page.` };
    return found[0] ?? null;
}
export function readPicks(args, before, read, goal) {
    const options = readOptions(args, PICKS);
    if (isError(options))
        return options;
    const { values, on, words } = options, named = words.slice(before);
    if (goal === "new" && named.length)
        return { error: `"${named[0]}" doesn't belong to an option. The script goes in with --script <file>, or its words with --ad.` };
    if (!goal && values.preset)
        return { error: '--preset starts a page: exodus image page new --preset "<name>", or swipe.' };
    const only = onlyFor(options, named[0], goal);
    if (isError(only))
        return only;
    if (on.has("brand-info") && on.has("no-brand-info"))
        return { error: "Use one of --brand-info and --no-brand-info, not both." };
    const off = Object.keys(values).filter((option) => option in FIELDS && values[option].trim().toLowerCase() === "none");
    const given = Object.fromEntries(Object.entries(values).filter(([option]) => !off.includes(option)));
    const image = planImage("image", { ...given, ...(on.has("no-brand-info") ? { "brand-info": false } : {}) }, read);
    if (isError(image))
        return image;
    const levels = given.levels === undefined ? undefined : parseLevels(given.levels);
    if (typeof levels === "string")
        return { error: levels };
    const ad = named.length || given["top-ad"] || given.image ? planSource(named, given, read) : undefined;
    if (isError(ad))
        return ad;
    const fresh = readNew(given, options, read, read.cwd);
    if (isError(fresh))
        return fresh;
    const taken = off.map((option) => FIELDS[option]).filter((pick) => !ad || pick !== "swipeAdId");
    const { aspectRatio, referenceImageIds, includeBrandContext, ...same } = image;
    const refs = given.refs?.trim().toLowerCase() === "product" ? "product" : referenceImageIds;
    return {
        words: words.slice(0, before), ad, change: fresh.change, left: fresh.left, preset: values.preset, ...(only ? { only } : {}),
        picks: {
            ...Object.fromEntries(taken.map((pick) => [pick, null])), ...same, ...fresh.picks,
            ...(levels ? { levels } : {}), ...(aspectRatio ? { aspect: aspectRatio } : {}), ...(refs ? { refs } : {}),
            ...(on.has("brand-info") ? { brandInfo: true } : includeBrandContext === false ? { brandInfo: false } : {}),
        },
    };
}
export function readWords(args, most, takes = {}) {
    const options = readOptions(args, { takes: [], ...takes, switches: [...(takes.switches ?? []), "json"], help: HELP });
    return !isError(options) && options.words.length > most ? { error: tooMany(options.words[most]) } : options;
}
const NAMES = Object.keys(STEPS);
export function readOpen(args) {
    const options = readOptions(args, { takes: ["picture"], switches: ["json"], help: HELP });
    if (isError(options))
        return options;
    const { words: [id, step, extra], values: { picture } } = options;
    if (extra !== undefined)
        return { error: `"${extra}" is one word too many. Open one step at a time.` };
    if (picture !== undefined) {
        if (!/^[1-9]\d{0,3}$/.test(picture))
            return { error: "--picture takes the number of a picture on the page, like 3." };
        if (step !== undefined && step !== "pictures")
            return { error: "Open a step or a picture, not both." };
        return { id, open: { step: "pictures", picture: Number(picture) } };
    }
    const steps = oneOf(NAMES);
    if (step === undefined)
        return { error: `Say what to open: ${steps}, or --picture 3.` };
    const known = NAMES.find((name) => name === step);
    if (known)
        return { id, open: { step: known } };
    const meant = closest(step, NAMES);
    return { error: `The steps are ${steps}. "${step}" isn't one.${meant ? ` Did you mean ${meant}?` : ""}` };
}
