import { createHash } from "node:crypto";
import { linesOf } from "./image-order-lines.js";
const MANY = {
    native: "native pictures", "copy-derived": "copy-derived pictures", template: "templates", meme: "memes", "visual-format": "visual formats", swipe: "swipes",
};
export const inList = (kind, count) => `${count} ${kind === "native" || kind === "copy-derived" ? kind : count === 1 ? MANY[kind].slice(0, -1) : MANY[kind]}`;
export const totalOf = ({ slots }) => slots.reduce((sum, { count }) => sum + count, 0);
export const allOf = (parts) => parts.reduce((sum, part) => sum + totalOf(part), 0);
const LONGEST_ID = 100;
function idOf(baseId, n) {
    const id = n === 1 ? baseId : `${baseId}-${n}`;
    return id.length <= LONGEST_ID ? id : `${baseId.slice(0, 60)}-${createHash("sha256").update(baseId).digest("hex").slice(0, 24)}-${n}`;
}
export function numbered(parts) {
    let next = 1;
    const take = (count) => { const from = next; next += count; return from; };
    return parts.map((part) => ({ ...part, slots: part.slots.map((slot) => ({ ...slot, from: take(slot.count) })) }));
}
export function numberParts(baseId, scripts, kinds, swipes, aspects) {
    let sent = 0;
    const id = () => idOf(baseId, ++sent);
    return numbered([
        ...scripts.map(({ title }) => ({ id: id(), title, slots: kinds.flatMap((kind) => linesOf({ ...kind, aspects }).flatMap(({ key, count = 0, aspects: shapes }) => shapes.map((aspect) => ({ key, aspect, kind: kind.type, from: 0, count })))) })),
        ...swipes.map(({ title, ...swipe }) => {
            const count = swipe.levels.reduce((sum, level) => sum + level.count, 0);
            return { id: id(), title, slots: [{ key: "swipe", aspect: swipe.aspect ?? "as theirs", kind: "swipe", from: 0, count }], swipe };
        }),
    ]);
}
export function whatIs({ title, swipe }, { kind, count }, parts) {
    if (swipe)
        return `${count === 1 ? "swipe" : "swipes"} of ${title}`;
    return parts.filter((part) => !part.swipe).length > 1 ? `${MANY[kind]} for ${title}` : MANY[kind];
}
export const unconfirmedIn = (parts = []) => [...new Set(parts.filter(({ state }) => state === "sent")
        .flatMap((part) => part.slots.map((slot) => `The dashboard hasn't confirmed the ${whatIs(part, slot, parts)} yet.`)))];
const capital = (text) => text[0].toUpperCase() + text.slice(1);
export const keyIn = ({ id }, key) => `${id}/${key}`;
export const isLost = (view) => view !== null && "lost" in view;
export const UNCONFIRMED = "unconfirmed";
function seenIn(part, told, parts) {
    const lost = isLost(told) ? told.lost : null, view = isLost(told) ? null : told;
    return part.slots.map((slot) => {
        const what = whatIs(part, slot, parts), lineKey = keyIn(part, slot.key), about = { [part.swipe ? "ad" : "script"]: part.title, kind: slot.kind };
        const mine = (view?.runs ?? []).filter((run) => part.swipe || (run.lineKey === slot.key && run.aspect === slot.aspect));
        const labelled = (text) => text && `${capital(what)}: ${text}`;
        const runs = mine.length ? mine.map((run) => ({ ...run, status: view.isTerminal || !part.swipe ? run.status : "running", aspect: slot.aspect, lineKey, what, order: part.id, error: labelled(run.error), note: labelled(run.note) }))
            : [{ runId: null, engine: slot.kind, aspect: slot.aspect, lineKey, status: part.state === "sent" ? UNCONFIRMED : "failed", asked: slot.count, done: 0, error: labelled(lost), note: null, what, order: part.id, ...(lost ? { lost: true } : {}) }];
        const images = (view?.images ?? []).filter(({ runId }) => part.swipe || mine.some((run) => run.runId === runId)).map((image) => ({
            ...image, heading: `${capital(what)}:`, numbers: image.story ? slot.from + image.story.place - 1 : slot, about: { lines: linesUnder(part, image), json: { ...about, ...image.about?.json } },
        }));
        return { part, slot, runs, images };
    });
}
const linesUnder = ({ swipe }, { about }) => (about?.lines ?? []).filter((line) => !swipe || /^Angle: /.test(line));
function stands(seen) {
    return [...new Set(seen.map(({ slot }) => slot.kind))].map((kind) => {
        const mine = seen.filter(({ slot }) => slot.kind === kind), runs = mine.flatMap((one) => one.runs);
        const sum = (some, count) => some.reduce((all, run) => all + count(run), 0);
        return {
            kind, asked: mine.reduce((all, { slot }) => all + slot.count, 0), done: mine.reduce((all, { images }) => all + images.length, 0),
            coming: sum(runs.filter(({ runId, status }) => runId !== null && status === "running"), ({ asked, done }) => Math.max(0, asked - done)),
            notStarted: sum(runs.filter(({ runId, lost, status }) => runId === null && !lost && status !== UNCONFIRMED), ({ asked }) => asked),
            unconfirmed: sum(runs.filter(({ status }) => status === UNCONFIRMED), ({ asked }) => asked),
        };
    });
}
function standing({ kind, asked, done, coming, notStarted, unconfirmed }) {
    const failed = asked - done - coming - notStarted - unconfirmed;
    const why = [...(coming ? [`${coming} still coming`] : []), ...(failed > 0 ? [`${failed} failed`] : []), ...(notStarted ? [`${notStarted} not started`] : []), ...(unconfirmed ? [`${unconfirmed} not confirmed yet`] : [])];
    return `${done} of ${inList(kind, asked)}${why.length ? ` (${why.join(", ")})` : ""}`;
}
function statusOf(known, seen) {
    if (known.some(({ isTerminal }) => !isTerminal))
        return "running";
    if (seen.some(({ part }) => part.state === "sent"))
        return UNCONFIRMED;
    const waits = seen.some(({ runs }) => runs.some(({ runId, lost }) => runId === null && !lost));
    if (known.length && !waits && known.every(({ status }) => status === "cancelled"))
        return "cancelled";
    return seen.some(({ images }) => images.length) ? "completed" : "failed";
}
export function asOneOrder(orderId, name, parts, views) {
    const seen = parts.map((part, at) => seenIn(part, views[at], parts)), all = seen.flat();
    const there = views.filter((view) => view !== null && !isLost(view)), status = statusOf(there, all);
    const costs = there.flatMap(({ costCents }) => costCents ?? []), alone = parts.length === 1;
    const told = views.map((view) => view && !isLost(view) ? view.notes ?? [] : []), forAll = (note) => told.every((notes) => notes.includes(note));
    const said = seen.map((mine, at) => ({ part: parts[at], kinds: stands(mine) }));
    return {
        orderId, name, status, isTerminal: status !== "running", asked: allOf(parts), done: all.reduce((sum, { images }) => sum + images.length, 0),
        notes: [...new Set(parts.flatMap((part, at) => told[at].map((note) => part.swipe && !forAll(note) ? `${capital(whatIs(part, part.slots[0], parts))}: ${note}` : note)))],
        costCents: costs.length ? costs.reduce((sum, cents) => sum + cents, 0) : null,
        runs: all.flatMap(({ runs }) => runs), images: all.flatMap(({ images }) => images),
        parts: {
            lines: said.map(({ part, kinds }) => `${alone ? "" : `${part.swipe ? "Swiped from " : ""}${part.title}: `}${kinds.map(standing).join(", ")}`),
            json: said.flatMap(({ part, kinds }) => kinds.map(({ coming, unconfirmed, ...kind }) => ({ [part.swipe ? "ad" : "script"]: part.title, ...kind, stillComing: coming, ...(unconfirmed ? { unconfirmed } : {}) }))),
        },
    };
}
