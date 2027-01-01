import { discardRefused, elsewhere, holdsAnother, openFolder, openingAlone, savedOrders, saveRecord, takeUp } from "./image-order-folder.js";
import { CHECK_AGAIN, dollars, failed, follow, isGone, notStartedLine, olderDashboard, refusal, resultIn, sentence, unreadable, } from "./image-order-wait.js";
import { unconfirmedIn } from "./mixed-parts.js";
import { outsideLine } from "./outside-text.js";
import { cutOrFault, isRecord, postOnce, viewIn } from "./post-and-wait.js";
export const ASK_ABOVE_CENTS = 500;
export const withWriting = (cents) => `about ${dollars(cents)} with the writing`;
const RETRIES = "and retries can push it higher";
export const fullPrice = (cents) => `${withWriting(cents)}, ${RETRIES}`;
export const numberOr = (value) => typeof value === "number" ? value : null;
export const tallied = ({ tally }) => (isRecord(tally) ? numberOr(tally.total) : null) ?? undefined;
export function earlierOrder(ask, home, deps) {
    return savedOrders(deps.cwd, ask.out, home, ask.kind.name).find(({ record }) => ask.request ? record.requestId === ask.request
        : (!record.finishedAt || record.wordsOpen) && record.fingerprint === ask.mark);
}
export const notThereNow = async (get, path) => {
    const res = await get(path).catch(() => null);
    if (viewIn(res))
        return null;
    return res && !res.ok ? res : { ok: false, status: 0, data: {} };
};
const apart = (kind) => kind.second ?? (kind.name ? "add --request with a new id of your own" : "give it its own --name");
function pickedUp(folder, { request, kind, out }, now, cwd) {
    const { record } = folder, where = elsewhere(folder, cwd, out);
    const minutes = Math.round((now - Date.parse(record.startedAt)) / 60_000);
    const when = minutes < 1 ? "just now" : minutes < 120 ? `${minutes} minute${minutes === 1 ? "" : "s"} ago`
        : minutes < 48 * 60 ? `${Math.round(minutes / 60)} hours ago` : `${Math.round(minutes / 60 / 24)} days ago`;
    return `Picked up the order you started ${when}, so it's not made or paid for twice.` +
        `${record.notStarted?.length ? " Only what never started is started now." : ""}${where ? ` ${where}` : ""} For a second set, ${request ? "use another --request id" : apart(kind)}.`;
}
export async function placeOrder(order, before, home, json, on) {
    const { kind, request, out, total, told = [], unsaved = "Nothing was made." } = order;
    if (!before && holdsAnother(on.cwd, out, home))
        return failed(json, `${anotherBrands(out)} ${unsaved}`);
    let folder, earlier = before;
    try {
        folder = openingAlone(on.cwd, () => (earlier ??= earlierOrder(order, home, on)) ?? openFolder(on.cwd, out, {
            ...home, ...(kind.name ? { kind: kind.name } : {}), orderId: null, requestId: request ?? on.newId(), ...(request ? { ownId: true } : {}), ...order.record, name: order.name, asked: order.asked, ordered: total,
            fingerprint: order.mark, maxCents: null, startedAt: new Date(on.now()).toISOString(), finishedAt: null, pictures: [],
        }, on.now()));
        if (earlier)
            folder = earlier = takeUp(earlier);
    }
    catch {
        return failed(json, `${noFolder(out ?? on.cwd)} ${unsaved}`);
    }
    if (!before && earlier && order.again)
        return order.again(earlier);
    const getWith = (id) => resultIn(folder, id, kind, on.cwd);
    const again = earlier && pickedUp(earlier, order, on.now(), on.cwd);
    if (again && !request)
        on.say(again);
    const known = folder.record.orderId, noWords = folder.record.wordsOpen === true;
    let notes = [], isIn = !!known && !folder.record.notTaken;
    if (!known || request || noWords || folder.record.unconfirmed || folder.record.notStarted?.length) {
        let sends = 0;
        const post = (path, body) => {
            sends++;
            return on.post(path, body);
        };
        const keep = (change) => void (folder = saveRecord(folder, change));
        const res = order.send ? await order.send({ post, sleep: on.sleep, keep })
            : (known && await notThereNow(on.get, kind.at(known))) || await postOnce({ post, sleep: on.sleep }, kind.path, order.body?.(folder.record.requestId), cutOrFault);
        const data = isRecord(res.data) ? res.data : {};
        const orderId = kind.idOf(res);
        if (known && !orderId && data.code !== OTHER_ORDER) {
            const why = cutOrFault(res) ? "The dashboard didn't answer." : refusal(res, kind.older);
            if (request && folder.record.fingerprint !== order.mark) {
                return failed(json, `${why} Nothing was made. The request id ${request} is of an order you made before, so give this one another --request id. The pictures of that order: ${getWith(known)}`, { requestId: request });
            }
            on.say(`Nothing more was started: ${why}`);
            if (noWords && isGone(res))
                isIn = false;
        }
        else if (!orderId) {
            const clear = isRefusal(res), only = clear && !earlier && sends === 1 && discardRefused(folder);
            if (data.code === OTHER_ORDER)
                return otherOrder(folder.record.requestId, order, json, earlier && getWith);
            return clear && (only || data.code === "needs_yes") ? refused(res, data, order, json) : unclear(res, data, folder.record.requestId, order, json, getWith);
        }
        else {
            const notStarted = whatFailed(data);
            const ordered = total ?? tallied(data) ?? folder.record.ordered;
            isIn = res.ok || (isIn && !noWords);
            folder = saveRecord(folder, { ...home, orderId, maxCents: numberOr(data.maxCents) ?? folder.record.maxCents, ordered, notStarted, unconfirmed: data.unconfirmed === true || undefined, finishedAt: null, notTaken: !isIn || undefined, ...(isIn ? {} : { wordsOpen: undefined }) });
            if (again && request)
                on.say(again);
            if (!known && order.making)
                on.say(order.making(folder.record.maxCents, data));
            notes = saidNotes(data);
            for (const line of [...saidOnce(notStarted), ...unconfirmedIn(folder.record.parts), ...notes.filter((note) => !told.includes(note))])
                on.say(line);
        }
    }
    const orderId = folder.record.orderId;
    if (isIn)
        order.started?.(folder);
    if (!order.wait && isIn)
        return underWay(orderId, folder, notes, getWith(orderId), json);
    on.say(`Folder: ${folder.dir}`);
    on.say(`If this stops early nothing is lost. Get the pictures with: ${getWith(orderId)}`);
    return follow(orderId, folder, order.timeoutMs, json, on, kind, [...told, ...notes]);
}
export async function collect(view, saved, out, home, timeoutMs, json, on, kind) {
    const { orderId } = view, now = on.now();
    let folder = saved.find(({ record }) => (record.orderId ?? record.requestId) === orderId);
    if (!folder && holdsAnother(on.cwd, out, home))
        return failed(json, anotherBrands(out));
    try {
        folder = folder ? saveRecord(folder, { ...home, orderId }) : openFolder(on.cwd, out, {
            ...home, ...(kind.name ? { kind: kind.name } : {}), orderId, requestId: orderId, name: outsideLine(view.name) || "pictures", asked: { count: view.asked },
            fingerprint: "", maxCents: null, startedAt: new Date(now).toISOString(), finishedAt: null, pictures: [],
        }, now);
    }
    catch {
        return failed(json, noFolder(out ?? on.cwd));
    }
    const where = elsewhere(folder, on.cwd, out);
    if (where)
        on.say(where);
    return follow(orderId, folder, timeoutMs, json, on, kind, [], view);
}
export const anotherBrands = (out) => `${out} already holds another brand's pictures. Choose another folder with --out <folder>.`;
export const noFolder = (where) => `Can't make a folder for the pictures in ${where}. Choose another one with --out <folder>.`;
export const OTHER_ORDER = "other_order";
export function otherOrder(requestId, { request, kind }, json, getWith = kind.result) {
    return failed(json, `The request id ${requestId} already belongs to a different order, so nothing was started. ` +
        `${request ? "Use another --request id, or leave it out." : kind.name ? "Add --request with a new id of your own." : "Give this one its own --name."}${kind.byRequestId ? ` The pictures of that order: ${getWith(requestId)}` : ""}`, { code: OTHER_ORDER, requestId });
}
function underWay(orderId, folder, notes, next, json) {
    const missing = saidOnce(folder.record.notStarted), unsure = unconfirmedIn(folder.record.parts), error = [...unsure, ...(unsure.length ? [CHECK_AGAIN] : [])].join(" ");
    return { code: error ? 1 : 0, lines: json ? [JSON.stringify({ ok: !error, ...(error ? { error } : {}), orderId, status: "running", asked: folder.record.ordered, folder: folder.dir, maxCents: folder.record.maxCents, next,
                ...(missing.length ? { missing } : {}), ...(notes.length ? { notes } : {}) })]
            : [`The pictures are being made. Get them with: ${next}`, `They go in: ${folder.dir}`, ...(error ? [error] : [])] };
}
export function needsYes(cents, count, brandCap) {
    const over = [
        ...(cents > ASK_ABOVE_CENTS ? [`over ${dollars(ASK_ABOVE_CENTS)}`] : []),
        ...(brandCap != null && count > brandCap ? [`more than the ${brandCap} pictures this brand makes at once`] : []),
    ];
    return over.join(" and ") || null;
}
export function nextStep(over, command) {
    if (over)
        return `It needs a yes, because that is ${over}: if the price is fine, ${command ? `run: ${command}` : "run it with --yes in place of --price."}`;
    return command ? `To make them, run: ${command}` : "Run it without --price to make them.";
}
export function priceOnly(res, asked, total, json, older, costs = (cents) => `about ${dollars(cents)}, ${RETRIES}`, command) {
    const data = isRecord(res.data) ? res.data : {};
    const maxCents = numberOr(data.maxCents);
    if (cutOrFault(res))
        return failed(json, "The dashboard didn't answer. Nothing was made. Try again in a minute.");
    if (!res.ok || maxCents === null)
        return failed(json, `${refusal(res, older)} Nothing was made.`);
    const count = tallied(data) ?? total ?? 0;
    const notes = saidNotes(data);
    const brand = typeof data.brand === "string" ? data.brand : null;
    const over = data.needsYes === false ? null : needsYes(maxCents, count, numberOr(data.brandCap)) ?? (data.needsYes ? "above the limit" : null);
    if (json)
        return { code: 0, lines: [JSON.stringify({ ok: true, preview: true, brand, asked: count, maxCents, needsYes: over !== null, ...(notes.length ? { notes } : {}) })] };
    return { code: 0, lines: [`${asked(count, brand)}: ${costs(maxCents)}. Nothing was made. ${nextStep(over, command)}`, ...notes] };
}
function whatFailed({ failed: lines, runs }) {
    const started = Array.isArray(runs) ? runs.filter(isRecord) : [];
    return (Array.isArray(lines) ? lines.filter(isRecord) : []).map(({ aspect, reason, lineKey, what }) => ({
        aspect: String(aspect), reason: String(reason), ...(typeof lineKey === "string" ? { lineKey } : {}), ...(typeof what === "string" ? { what } : {}),
        ...(started.some((run) => typeof what === "string" ? run.what === what : run.aspect === aspect) ? { some: true } : {}),
    }));
}
const saidOnce = (notStarted = []) => [...new Set(notStarted.map(notStartedLine))];
export const saidNotes = ({ notes }) => Array.isArray(notes) ? notes.map((note) => sentence(outsideLine(note, 600))) : [];
function refused(res, data, { total, kind }, json) {
    const maxCents = numberOr(data.maxCents);
    if (data.code !== "needs_yes" || maxCents === null)
        return failed(json, `${refusal(res, kind.older)} Nothing was made.`);
    return failed(json, [`${refusal(res, kind.older)} To do that, run the same command with --yes.`, ...saidNotes(data)].join(" "), { needsYes: true, asked: total ?? tallied(data), maxCents });
}
export const isRefusal = (res) => olderDashboard(res) || (!res.ok && !cutOrFault(res) && !unreadable(res));
export const SAME_AGAIN = "Run the same command again: it picks up the same order and never pays twice.";
function unclear(res, data, requestId, { kind, send }, json, getWith) {
    const line = Array.isArray(data.failed) ? data.failed.find(isRecord) : undefined;
    const said = line?.reason ?? (res.status >= 500 && !unreadable(res) ? data.error : undefined);
    if (typeof said === "string")
        return failed(json, `${sentence(outsideLine(said, 600))} ${SAME_AGAIN}`, { requestId });
    const why = cutOrFault(res) ? "The dashboard didn't answer, so the order may have started."
        : isRefusal(res) ? `${refusal(res, kind.older)} An earlier try may have started.`
            : "The dashboard's answer couldn't be read, so the order may have started.";
    return failed(json, `${why} ${SAME_AGAIN}${kind.byRequestId && !send ? ` Or get its pictures with: ${getWith(requestId)}` : ""}`, { mayHaveStarted: true, requestId });
}
