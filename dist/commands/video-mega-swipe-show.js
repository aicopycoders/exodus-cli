import path from "node:path";
import { outsideBlock, outsideLine } from "../lib/outside-text.js";
import { shellWord } from "./video-job-ad.js";
import { filmLines, filmMoney } from "./video-mega-swipe-film-lines.js";
const BEING = { film: "being filmed now", edit: "being cut now" };
export const COMMAND = "exodus video mega-swipe";
export const MOST_PRINTED_CHARS = 30_000;
const dollars = (cents) => `$${(cents / 100).toFixed(2)}`;
export const namesLine = (view) => `Swipe of ${outsideLine(view.ad.name, 80)} for ${outsideLine(view.product, 80)}`;
export const flagWord = (name, value) => `--${name}${/^(--|=)/.test(value) ? "=" : " "}${shellWord(value)}`;
export const commandOf = (verb, view, flags = []) => [COMMAND, verb, "--swipe", view.swipeId, ...flags.map(([name, value]) => flagWord(name, String(value)))].join(" ");
const requestFlags = (at, requestId) => [["at", at], ["request", requestId]];
export const nextCommand = (view, requestId) => view.at ? commandOf("next", view, requestFlags(view.at, requestId)) : commandOf("status", view);
export function offerLines(view, quote, requestId, verb, flags) {
    if (!view.at)
        return wentOnLines(view);
    const command = commandOf(verb, view, [...flags, ["quote", quote.id], ...requestFlags(view.at, requestId)]);
    return { lines: [priceLine(quote), "Say yes with exactly this command:", command], facts: { quote, command } };
}
export const redoFlags = ({ version, note, more }) => [
    ["version", version], ...(note ? [["note", note]] : []),
    ...(more ? [["more", more.person], ...(more.look === "normal" ? [] : [["look", more.look]])] : []),
];
export function wayOnLines(view, step, { view: offer, quote, redo }, requestId) {
    if (offer.swipeId !== view.swipeId || !offer.at)
        return wentOnLines(view);
    const numberOf = (id) => view.steps.find(one => one.id === id)?.n ?? Infinity;
    if (view.next && view.next !== step && (!redo || numberOf(view.next) < numberOf(step))) {
        if (!view.at)
            return wentOnLines(view);
        const command = nextCommand(view, requestId);
        return { verb: "next", lines: [`Go on with ${titleOf(view, view.next)} first:`, command], facts: { command } };
    }
    const verb = redo ? "redo" : "next";
    const words = redo ? `redo ${step}` : "next";
    const flags = redo ? redoFlags(redo) : [];
    if (quote)
        return { verb, ...offerLines(offer, quote, requestId, words, flags) };
    const command = commandOf(words, offer, [...flags, ...requestFlags(offer.at, requestId)]);
    return { verb, lines: ["Run this step again with:", command], facts: { command } };
}
export function choiceLines(view, step, say) {
    const field = say.includes("sample text") && !say.includes("description") ? "sample_text" : "description";
    const flags = step === "voice" ? `--voice <person> --field ${field} --words '<new words>'` : "--picture <name> --pick <the face, or 1 or 2 for a place>";
    const form = `${commandOf(`change ${step}`, view, [["version", versionOf(view, step)]])} ${flags}`;
    return { verb: null, lines: [`This is free, then go on with next: ${form}`], facts: { choose: form } };
}
export function wentOnLines(view) {
    const command = commandOf("status", view);
    return { verb: "status", lines: ["The swipe went on after that. See where it is now:", command], facts: { command } };
}
export function priceLine(quote) {
    const price = `This costs at most ${dollars(quote.maxCents)} for steps 1 to 10, and at most ${dollars(quote.mediaMaxCents)} for voices and pictures. You pay only what your providers bill.`;
    return quote.fake ? `${price} This is a test: nothing is spent.` : price;
}
function spentLines({ spent, film }) {
    const filmed = film ? [filmMoney(film)] : [];
    if (!spent)
        return filmed;
    const more = [
        ...(spent.mediaCents > 0 ? [`${dollars(spent.mediaCents)} of at most ${dollars(spent.mediaMaxCents)} for voices and pictures`] : []),
        ...(spent.earlierCents > 0 ? [`${dollars(spent.earlierCents)} before this yes`] : []),
        ...(spent.fake ? ["a test, no real money"] : []),
    ];
    return [
        [`Spent ${dollars(spent.aiCents)} of at most ${dollars(spent.aiMaxCents)}`, ...more].join(" · "),
        ...(spent.aboveCents > 0 ? [`A provider billed ${dollars(spent.aboveCents)} more than the most that we expected for a call. That is in what you spent.`] : []),
        ...(spent.earlierAboveCents > 0 ? [`A provider billed ${dollars(spent.earlierAboveCents)} more than the most that we expected for a call of an earlier yes. That is in what you spent before this yes.`] : []),
        ...filmed,
    ];
}
export const CHANGEABLE = ["voice", "pictures"];
export const SAVEABLE = ["breakdown", "strategy", "script", "cast", "shot-plan", "video-prompts"];
const prepared = (view) => view.steps.filter((step) => step.n <= 10 && step.state === "done").length === 10;
function dueOf(view) {
    if (view.cannotFilm)
        return filmNever(view, view.cannotFilm);
    if (!prepared(view) || !view.planned)
        return { verb: "next", step: view.next };
    return { verb: "sheet", step: null, say: "The plan is ready. Go on with:", command: commandOf("sheet", view) };
}
const versionOf = (view, id) => view.steps.find((step) => step.id === id)?.version ?? 1;
const filmNever = (view, why) => ({
    verb: "redo", step: "breakdown", why, say: "Only if the breakdown is wrong about that, make it again:",
    command: commandOf("redo breakdown", view, [["version", versionOf(view, "breakdown")]]),
});
export function wayOf(view, wayOn = null) {
    if (view.filmed || view.film)
        return filmWay(view);
    const due = dueOf(view);
    const why = due.why ? [due.why] : [];
    if (view.stopped && !view.stopped.final) {
        return wayOn ? { verb: wayOn.verb, lines: [...why, ...wayOn.lines], facts: { ...closed(null, why).facts, ...wayOn.facts } }
            : closed("status", [...why, "This swipe waits after a stop. How to go on is not in this answer, so ask for it with:"], commandOf("status", view));
    }
    if (view.stopped && view.stopped.step === due.step)
        return closed(null, why);
    if (why.length > 0)
        return closed(due.verb, [...why, ...(due.say ? [due.say] : [])], due.command);
    return { verb: due.verb, lines: due.command ? [due.say ?? "Go on with:", due.command] : [], facts: due.command ? { command: due.command } : {} };
}
function filmWay({ filmed, film, ...view }) {
    const go = film ? filmLines(film, (verb, flags) => commandOf(verb, view, flags)) : [];
    return { verb: null, lines: [...go, ...(filmed ? [filmed] : [])], facts: { ...(filmed ? { why: filmed } : {}), ...(film ? { go } : {}) } };
}
const closed = (verb, says, command) => ({ verb, lines: [...says, ...(command ? [command] : [])], facts: { ...(says.length > 0 ? { why: says.join(" ") } : {}), ...(command ? { command } : {}) } });
export function canDo(view, shown = null, { verb } = wayOf(view)) {
    const step = shown?.inUse ? shown.step : undefined;
    const mayRedo = step !== undefined && (!view.cannotFilm || step === "breakdown") && view.stopped?.step !== step;
    const last = shown && view.cannotFilm && verb === "redo" ? null : verb;
    if (view.filmed || view.film)
        return [];
    return [
        ...(step && CHANGEABLE.includes(step) ? ["change"] : []),
        ...(step && SAVEABLE.includes(step) ? ["save"] : []),
        ...(mayRedo && last !== "redo" ? ["redo"] : []),
        ...(view.undo ? ["undo"] : []),
        ...(last ? [last] : []),
        ...(last === "sheet" ? ["film"] : []),
    ];
}
const canLine = (can) => (can.length > 0 ? [`You can: ${can.join(" · ")}`] : []);
export const wayWith = (view, { step, inUse }) => {
    if (view.filmed || view.film)
        return view.filmed && step !== "film" && step !== "edit" ? { lines: [view.filmed], facts: { why: view.filmed } } : { lines: [], facts: {} };
    const waits = view.stopped?.step === step && !view.stopped.final;
    return inUse && (waits || (view.cannotFilm ? step !== "breakdown" : step === "video-prompts")) ? wayOf(view) : { lines: [], facts: {} };
};
export const titleOf = (view, id) => view.steps.find((one) => one.id === id)?.title ?? id;
const stepLine = (view, id, tail) => `Step ${view.steps.find((one) => one.id === id)?.n ?? "?"} of ${view.steps.length} · ${titleOf(view, id)} · ${tail}`;
const savedLines = (saved) => (saved.length > 10 ? [`Saved: ${saved.length} files in ${path.dirname(saved[0])}`] : saved.map((file) => `Saved: ${file}`));
export function shownLines(view, shown, saved, allNotes, way = null) {
    const { verb } = way ?? wayOf(view);
    const now = view.steps.find((step) => step.id === shown.step)?.state;
    const old = now === "old";
    const state = !shown.inUse ? "an earlier version" : old ? "old" : now === "open" ? "not complete" : (now === "running" && BEING[shown.step]) || "done";
    const [first, ...rest] = shown.notes.map((note) => outsideLine(note, 400));
    return [
        stepLine(view, shown.step, `${state} · version ${shown.version}`),
        ...(shown.note ? [`You asked for: ${outsideLine(shown.note, 400)}`] : []),
        ...(shown.text ? outsideBlock(shown.text) : []),
        ...savedLines(saved),
        ...(shown.missing ? [`${shown.missing} ${shown.missing > 1 ? "files" : "file"} of this version ${shown.missing > 1 ? "are" : "is"} missing.${shown.inUse && now === "open" && verb === "next" ? " Go on with next to get what is missing." : ""}`] : []),
        ...(first ? [`Look at: ${first}`] : []),
        ...(allNotes ? rest.map((note) => `Look at: ${note}`) : rest.length > 0 ? [`${rest.length} more to look at: ${commandOf(`show ${shown.step}`, view)}`] : []),
        ...(old ? [`An earlier step changed after this one was made.${view.cannotFilm ? "" : " Go on with next to make it again."}`] : []),
        ...spentLines(view),
        ...canLine(canDo(view, shown, { verb })),
        ...(way ? [] : wayWith(view, shown).lines),
    ];
}
export function statusLines(view, wayOn = null) {
    const words = { done: "done", old: view.cannotFilm ? "old" : "old, it is made again", open: "not complete yet", running: "being made now", todo: "not made yet" };
    return [
        namesLine(view),
        ...view.steps.map(({ n, title, state, version, notes }) => [`${String(n).padStart(2)} · ${title} · ${words[state]}`, ...(version === null ? [] : [`version ${version}`]), ...(notes > 0 ? [`${notes} to look at`] : [])].join(" · ")),
        ...(view.stopped ? [stepLine(view, view.stopped.step, "stopped"), view.stopped.say] : []),
        ...spentLines(view),
        ...(view.running ? [] : canLine(canDo(view, null, wayOf(view, wayOn)))),
        ...(view.running ? [] : wayOf(view, wayOn).lines),
    ];
}
export const stoppedLines = (view, step, say) => [namesLine(view), stepLine(view, step, "stopped"), say, ...spentLines(view)];
export const workingLines = (view, command) => [
    `${view.running ? stepLine(view, view.running.step, "still working") : "Still working"}. It goes on without you.`,
    `Go on with: ${command}`,
];
export const safeName = (name) => path.basename(name).replace(/[^\p{L}\p{N}._-]+/gu, "-").replace(/^[.-]+/, "") || "file";
export function savePlan(folder, view, shown) {
    const dirOf = ({ step, version }) => path.join(folder, "swipes", safeName(view.swipeId), `${step}-v${version}`);
    const files = [shown, ...(shown.also ?? [])].flatMap((part) => part.files.map(({ name, url }, i) => ({ url, to: path.join(dirOf(part), `${i + 1}-${safeName(name)}`) })));
    const text = shown.text.length > MOST_PRINTED_CHARS ? path.join(dirOf(shown), `${shown.step}.txt`) : null;
    return { folders: [...new Set([...files.map(({ to }) => to), ...(text ? [text] : [])].map((to) => path.dirname(to)))], files, text };
}
