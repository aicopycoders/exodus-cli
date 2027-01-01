import { dollars, resultCommand, sentence } from "../lib/image-order-wait.js";
import { outsideLine } from "../lib/outside-text.js";
import { totalOf } from "../lib/swipe-pictures.js";
import { picturesEach } from "../lib/template-constants.js";
export const STEPS = {
    pick: "Pick an ad", image: "Pick an image", what: "What to make", script: "Script", style: "Style", who: "Who's in it", details: "Details", change: "Change it", pictures: "Pictures",
};
export const quoted = (words, max = 80) => `"${outsideLine(words, max)}"`;
export const several = (count) => `${count} picture${count === 1 ? "" : "s"}`;
function theirs({ brand }) {
    const name = outsideLine(brand, 60);
    return name ? `${name}'s ad` : "an ad you uploaded";
}
const PLAIN = { reptile: "Reptile", "copy-derived": "Copy-derived" };
const kindName = ({ type, name }) => PLAIN[type] ?? quoted(name);
const eachOf = ({ type, id }) => type === "template" ? picturesEach(id) : 1;
export const amountOf = ({ levels, kinds }) => kinds.length === 0
    ? { total: totalOf(levels), words: `levels ${levels.map(({ level, count }) => `${level}=${count}`).join(",")}` }
    : {
        total: kinds.reduce((sum, kind) => sum + kind.count * eachOf(kind), 0),
        words: kinds.map((kind) => `${kind.count} ${kind.type in PLAIN ? kind.type : kindName(kind)}${eachOf(kind) > 1 ? ` of ${eachOf(kind)} pictures` : ""}`).join(", "),
    };
export const moreFrom = ({ kind, no, name }) => `${kind === "like" ? "more like" : "new ideas from"} picture ${no}${name ? ` ${quoted(name)}` : ""}`;
export const amountOrdered = ({ levels, groups, more, total }) => more ? { total, words: moreFrom(more) }
    : amountOf({ levels, kinds: groups.map((group) => ({ ...group, count: group.total / eachOf(group) })) });
export function picked(picks, ad = null) {
    const { levels, kinds, script, style, person, persona, mechanism, direction, shape, model, phone, realistic, references, usualReferences, brandInfo } = picks;
    const own = ({ name, words }) => quoted(words ?? name), { total, words } = amountOf(picks), refs = `refs ${references.map(({ id }) => id).join(",")}`;
    return [
        ad && `${theirs(ad)}${ad.says ? ` ${quoted(ad.says, 60)}` : ""}`,
        levels.length && words, kinds.length && `${several(total)} (${words})`, script && `script ${quoted(script.name)}`,
        style && `style ${quoted(style.name)}`, person && `person ${own(person)}`, persona && `persona ${quoted(persona.name)}`,
        mechanism && `mechanism ${own(mechanism)}`, direction && `direction ${quoted(direction)}`, shape && `aspect ${shape}`, model && `model ${quoted(model.name)}`,
        phone && `phone ${phone}`, realistic && "realistic", references.length && (usualReferences ? `your product photo (${refs})` : refs), !brandInfo && "without brand info",
    ].filter(Boolean).join(", ") || "nothing yet";
}
const thePicture = ({ image }) => image ? `the picture ${image.title ? `${quoted(image.title)}, ` : ""}id ${image.using}` : "nothing yet";
export const changeCommand = ({ using }) => `exodus image edit ${using} --say "<what to change>"`;
function missingFrom({ id, goal, picks, image }) {
    if (goal === "change")
        return image ? [] : ["the picture (they press it there, or: exodus image page change <picture>)"];
    if (goal === "new")
        return [...(picks.kinds.length ? [] : ["what to make (--make or --add)"]), ...(picks.script ? [] : ["the script (--script)"])];
    const { references, goneReferences: gone } = picks, left = references.map((one) => one.id).join(",") || "none";
    return [
        ...(picks.swipeAdId ? [] : ["their ad"]), ...(picks.levels.length ? [] : ["how close (--levels)"]),
        ...(gone.length ? [`${gone.length === 1 ? "a picture" : `${gone.length} pictures`} you put in, gone from your Library since (another one in its place, or without: exodus image page set ${id} --refs ${left})`] : []),
    ];
}
const lacksPhoto = ({ goal, picks: { usualReferences, references, brandInfo } }) => goal === "swipe" && usualReferences && brandInfo && !references.length;
export function closing(work, page) {
    const { goal, step, openPicture } = work;
    return [
        `Picked: ${goal === "change" ? thePicture(work) : picked(work.picks, work.ad)}${lacksPhoto(work) ? ", no product photo in your brand" : ""}`, `Missing: ${missingFrom(work).join(" and ") || "nothing"}`,
        `Page: on ${step === "pictures" && openPicture !== null ? `picture ${openPicture}` : STEPS[step]}, ${page}`,
    ];
}
const STATUS = { waiting: "Waiting to start", running: "Being made", done: "Made", failed: "Failed", stopped: "Stopped" };
const underPicture = ({ versions, using, changing, short }) => [
    ...(versions.length > 1 ? [`versions: ${versions.map(({ imageId, label }, at) => `${at + 1} ${imageId} ${quoted(label, 40)}${imageId === using ? " (in use)" : ""}`).join(", ")}`] : []),
    ...changing.map(({ words, done, total }) => `being changed: ${quoted(words)}, ${done} of ${total}`),
    ...short.map(({ asked, came, why }) => `a change ${came ? `made ${came} of ${asked}` : "failed"}${why ? `: ${sentence(outsideLine(why, 300))}` : ""}`),
];
const pictureLines = (picture) => [
    [`  ${picture.no}`, picture.level, picture.title && quoted(picture.title), picture.starred && "starred", `id ${picture.using}`].filter(Boolean).join("  "),
    ...underPicture(picture).map((line) => `     ${line}`),
];
function storyLines(pages, whole) {
    const row = pages.map(({ no, using, starred }) => `${no} id ${using}${starred ? " starred" : ""}`).join(", ");
    return [
        `  ${row}. ${pages.length === whole ? `Post all ${whole} together, in order, as one carousel.` : `${pages.length} of the ${whole} of one story.`}`,
        ...pages.flatMap((page) => underPicture(page).map((line) => `  ${page.no}  ${line}`)),
    ];
}
const noteLine = (note) => note ? [sentence(outsideLine(note, 600))] : [];
export const notesOn = ({ note, groups }) => [...new Set([note, ...groups.map((group) => group.note)].flatMap(noteLine))];
const whyLine = (why, done) => why ? [`  Why${done ? " some are missing" : ""}: ${sentence(outsideLine(why, 300))}`] : [];
function groupLines(group, all) {
    const { key, total, done, status, why, note, again } = group, own = all.filter((picture) => picture.group === key);
    const stories = [...new Set(own.flatMap(({ story }) => story?.no ?? []))];
    return [
        `${kindName(group)}: ${done} of ${total}${status === "done" ? "" : `, ${STATUS[status].toLowerCase()}`}`,
        ...own.filter(({ story }) => !story).flatMap(pictureLines),
        ...stories.flatMap((no) => storyLines(own.filter(({ story }) => story?.no === no), eachOf(group))),
        ...whyLine(why, done), ...noteLine(note).map((line) => `  ${line}`),
        ...(again ? [`  To draw what is missing (paid, so ask first): exodus template resume --id ${again}`] : []),
    ];
}
export const pageLines = (work) => [
    ...(work.image ? [...pictureLines(work.image), `Change it with: ${changeCommand(work.image)}`] : []), ...orderLines(work),
];
const orderLines = ({ goal, orders, ad }) => orders.flatMap((order) => {
    const { id, groups, script, status, total, done, why, note, costCents, more, ad: from, pictures } = order, isNew = goal === "new" && !more;
    const of = isNew ? `script ${quoted(script ?? "")}` : `${amountOrdered(order).words}${from && from.swipeAdId !== ad?.swipeAdId ? `, from ${theirs(from)}` : ""}`;
    return [
        `${STATUS[status]}: ${done} of ${several(total)}, ${of}${costCents ? `, ${dollars(costCents)}` : ""}${done ? `. Files: ${isNew || more ? resultCommand(id) : `exodus swipe result ${id}`}` : ""}`,
        ...(isNew ? groups.flatMap((group) => groupLines(group, pictures)) : pictures.flatMap(pictureLines)),
        ...(groups.some((group) => group.why) ? [] : whyLine(why, done)),
        ...(groups.some((group) => group.note === note) ? [] : noteLine(note).map((line) => `  ${line}`)),
    ];
});
const madeOn = ({ count, versions = 0 }) => [versions && `${versions} new version${versions === 1 ? "" : "s"}`, (count > versions || !versions) && several(count - versions)].filter(Boolean).join(" and ");
export const rowLine = (row) => {
    const { id, name, step, state, updatedAt } = row;
    return [id, outsideLine(name, 80), state === "open" ? `on ${STEPS[step]}` : state === "making" ? "being made" : madeOn(row), new Date(updatedAt).toLocaleDateString("en-CA")].join("  ");
};
