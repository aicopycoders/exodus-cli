import { IMAGE_ORDERS, isGone, refusal, resultCommand } from "./image-order-wait.js";
import { notThere } from "./library-picture.js";
import { allOf, asOneOrder, isLost, keyIn, numbered, whatIs } from "./mixed-parts.js";
import { isRefusal, notThereNow, numberOr, OTHER_ORDER, saidNotes, tallied } from "./place-order.js";
import { cutOrFault, isRecord, postOnce, viewIn } from "./post-and-wait.js";
import { resolveAd, IMAGE_PATH } from "./swipe-door.js";
import { SWIPES } from "./swipe-pictures.js";
import { isError } from "./text-flag.js";
const doorOf = (part) => part.swipe ? SWIPES : IMAGE_ORDERS;
const placeOf = (part) => doorOf(part).at(part.swipe ? part.swipe.runId : part.id);
const NO_ANSWER = "The dashboard didn't answer";
const MIXED_PATH = "mixed/";
export const MIXED = {
    name: "mixed", path: MIXED_PATH, at: (orderId) => `${MIXED_PATH}${orderId}`, result: resultCommand, byRequestId: true, work: "Drawing", older: IMAGE_ORDERS.older,
    read: (view) => view, idOf: IMAGE_ORDERS.idOf,
};
const GONE = "The dashboard doesn't have this any more";
async function readPart(part, on) {
    if (part.state === "taken")
        return { lost: `The request id ${part.id} already belongs to a different order, so these weren't made. Order them again with another --request id.` };
    if (part.state !== "started")
        return null;
    const res = await on.get(placeOf(part)).catch(() => null);
    if (!res)
        return { bad: { ok: false, status: 0, data: { error: NO_ANSWER } } };
    if (isGone(res))
        return { lost: GONE };
    const view = viewIn(res);
    return view ? doorOf(part).read(view) : { bad: res };
}
export function readingParts(on, orderId, name, partsNow) {
    const done = new Map();
    return { ...on, get: async (path) => {
            if (path !== MIXED.at(orderId))
                return on.get(path);
            const parts = partsNow(), views = [];
            for (const part of parts) {
                const view = done.get(part.id) ?? await readPart(part, on);
                if (view && "bad" in view)
                    return view.bad;
                if (view && !isLost(view) && view.isTerminal)
                    done.set(part.id, view);
                views.push(view);
            }
            if (parts.every(({ state }) => state !== "sent") && views.every((view) => !view || isLost(view)) && views.some((view) => view && isLost(view) && view.lost === GONE)) {
                return { ok: false, status: 404, data: { error: "The dashboard doesn't have this order any more" } };
            }
            return { ok: true, status: 200, data: asOneOrder(orderId, name, parts, views) };
        } };
}
const about = (part, parts, why) => parts.length === 1 ? why : `${part.title}: ${why}`;
function countedIn(part, { tally }) {
    const lines = isRecord(tally) && Array.isArray(tally.perLine) ? tally.perLine.filter(isRecord) : [];
    return { ...part, slots: part.slots.map((slot) => slot.kind !== "template" ? slot : { ...slot, count: numberOr(lines.find(({ key }) => key === slot.key)?.images) ?? slot.count }) };
}
export async function quoteParts(parts, body, on, ads, priceOnly) {
    if (parts.some(({ swipe }) => swipe)) {
        const res = await on.get(IMAGE_PATH).catch(() => null);
        if (!res || cutOrFault(res))
            return { error: `${NO_ANSWER}. Try again in a minute.` };
        if (!isRecord(res.data) || !Array.isArray(res.data.takes))
            return { error: res.status === 401 ? refusal(res) : "This dashboard can't take swipes in an order yet. Leave --swipe out, or swipe one ad at a time with: exodus swipe image" };
    }
    const quoted = { parts: [], cents: 0, total: 0, notes: [] }, looked = new Set();
    const missingIn = async (source, id) => {
        if (looked.has(source))
            return null;
        looked.add(source);
        return notThere(id, on);
    };
    for (const asked of parts) {
        const source = ads.get(asked.id);
        if (source?.kind === "top" && !asked.swipe.adId) {
            const missing = await missingIn(source, source.topAd);
            if (missing)
                return { error: about(asked, parts, missing.error) };
        }
        const door = doorOf(asked), ask = (part) => postOnce(on, door.path, body(part, { preview: true }), cutOrFault);
        let part = asked, res = await ask(part);
        if (res.status === 403 && source?.kind === "id" && priceOnly) {
            const missing = await missingIn(source, source.swipeAdId);
            if (missing)
                return { error: about(part, parts, missing.error) };
            res = await ask({ ...part, swipe: { ...part.swipe, adId: "" } });
        }
        else if (res.status === 403 && source?.kind === "id") {
            const found = await resolveAd({ kind: "top", topAd: source.swipeAdId }, on);
            if (isError(found))
                return { error: `There's no ad ${source.swipeAdId} in your swipe library or in Top ads.` };
            part = { ...part, swipe: { ...part.swipe, adId: found.swipeAdId } };
            res = await ask(part);
        }
        if (cutOrFault(res))
            return { error: `${NO_ANSWER}. Try again in a minute.` };
        const data = isRecord(res.data) ? res.data : {}, cents = numberOr(data.maxCents);
        if (!res.ok || cents === null)
            return { error: about(part, parts, refusal(res, door.older)) };
        quoted.parts.push(countedIn(part, data));
        quoted.cents += cents;
        quoted.total += tallied(data) ?? numberOr(data.total) ?? 0;
        quoted.notes.push(...saidNotes(data));
        quoted.brandCap ??= numberOr(data.brandCap) ?? undefined;
    }
    return { ...quoted, parts: numbered(quoted.parts), notes: [...new Set(quoted.notes)] };
}
const notStarted = (part, parts, reason) => part.slots.map((slot) => ({ aspect: slot.aspect, lineKey: keyIn(part, slot.key), what: whatIs(part, slot, parts), reason }));
export async function sendParts(orderId, asked, body, { post, get, sleep, keep }, before = {}) {
    let parts = [...asked], silent = false, unconfirmed = false;
    const mark = (id, change) => {
        parts = parts.map((one) => one.id === id ? { ...one, ...change } : one);
        keep({ parts });
    };
    const runs = [], failed = [], notes = [];
    const started = (part, missing) => {
        for (const slot of part.slots) {
            const lineKey = keyIn(part, slot.key), miss = missing.find((line) => line.lineKey === lineKey && line.aspect === slot.aspect);
            (miss ? failed : runs).push({ aspect: slot.aspect, lineKey, what: whatIs(part, slot, parts), ...(miss ? { reason: miss.reason } : {}) });
        }
    };
    const missed = (at, why, gone = false) => {
        const { state } = parts[at];
        unconfirmed ||= state === "sent" || (state === "started" && !gone && before.unconfirmed === true);
        if (state === "sent" && !silent)
            notes.push(why);
        if (state === "started")
            started(parts[at], gone ? [] : before.notStarted ?? []);
        if (!state || state === "taken")
            failed.push(...notStarted(parts[at], parts, why));
    };
    for (const [at, part] of asked.entries()) {
        if (silent) {
            missed(at, NO_ANSWER);
            continue;
        }
        let sends = 0;
        if (!part.state)
            mark(part.id, { state: "sent" });
        const once = (path, sent) => (sends++, post(path, sent));
        const door = doorOf(part), res = (part.state === "started" && await notThereNow(get, placeOf(part))) || await postOnce({ post: once, sleep }, door.path, body(part, {}), cutOrFault);
        const id = door.idOf(res), gone = !sends && isGone(res);
        if (!id) {
            if (at === 0 && !gone)
                return res;
            silent = cutOrFault(res);
            if (isRecord(res.data) && res.data.code === OTHER_ORDER)
                mark(part.id, { state: "taken" });
            else if (!part.state && sends === 1 && isRefusal(res))
                mark(part.id, { state: undefined });
            missed(at, silent ? NO_ANSWER : refusal(res, door.older), gone);
            continue;
        }
        const data = isRecord(res.data) ? res.data : {};
        mark(part.id, { state: "started", cents: numberOr(data.maxCents) ?? part.cents, ...(part.swipe ? { swipe: { ...part.swipe, runId: id } } : {}) });
        unconfirmed ||= data.unconfirmed === true;
        notes.push(...saidNotes(data));
        started(part, (Array.isArray(data.failed) ? data.failed : []).filter(isRecord).map((line) => ({ ...line, lineKey: keyIn(part, String(line.lineKey)) })));
    }
    const cents = parts.reduce((sum, part) => part.state === "started" ? sum + (part.cents ?? 0) : sum, 0);
    return { ok: true, status: 201, data: { orderId, runs, failed, tally: { total: allOf(parts) }, maxCents: Math.max(cents, before.maxCents ?? 0), ...(unconfirmed ? { unconfirmed } : {}), ...(notes.length ? { notes: [...new Set(notes)] } : {}) } };
}
