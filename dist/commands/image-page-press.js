import path from "node:path";
import { canOpen, everyOrder, holdsAnother, ordersIn, savedOrders, savePicture } from "../lib/image-order-folder.js";
import { dollars, failed, heldTo, refusal, typed } from "../lib/image-order-wait.js";
import { isRefusal, needsYes, noFolder, placeOrder, priceOnly, SAME_AGAIN, saidNotes } from "../lib/place-order.js";
import { EDITS } from "../lib/picture-edits-order.js";
import { cutOrFault, isRecord, postOnce } from "../lib/post-and-wait.js";
import { isLocalPath } from "../lib/read-bytes.js";
import { isError } from "../lib/text-flag.js";
import { NO_ID, tooMany } from "./image-page-ask.js";
import { noWork, pageOf, workIn, workPath, withWork } from "./image-page-door.js";
import { amountOrdered, notesOn, several } from "./image-page-lines.js";
const WAIT_MS = 20 * 60_000;
export const PRESS_OPTIONS = { takes: ["out", "quote"], switches: ["price", "yes", "no-wait", "json"] };
function priceIn({ data }) {
    if (!isRecord(data) || data.state !== "price")
        return undefined;
    const price = data;
    return price.making ? { ...price, needsYes: false } : price;
}
const askDoor = (on, { work, press }, body) => postOnce(on, `${workPath(work.id)}/${press.door}`, { ...press.ask, ...body }, cutOrFault);
const saidQuote = ({ quote, seen }) => `${quote}-${seen}`;
function readQuote(said) {
    const [, quote, seen] = /^(\w+)-(\d+)$/.exec(said) ?? [];
    return quote ? { quote, seen: Number(seen) } : null;
}
const commandAt = (price, { command, out }, cwd) => `${command} --quote ${saidQuote(price)}${price.needsYes ? " --yes" : ""}${out === undefined ? "" : ` --out ${typed(path.resolve(cwd, out), cwd)}`}`;
const noted = (price, { note }) => note ? { ...price, notes: [...(price.notes ?? []), note] } : price;
const inWords = ({ total, words }) => `${several(total)}, ${words}`;
const beingMade = (next) => `already being made, so there's nothing new to order. A second set needs a new price once this one is in. To get this one, and make anything of it that couldn't start, run: ${next}`;
const picksOf = ({ picks }) => JSON.stringify(picks, (key, value) => key === "url" ? undefined : value);
async function askPrice(here, on, work = here.work, asks = 2) {
    const res = await askDoor(on, here, {}), price = priceIn(res), after = await here.look();
    const isIts = !price || !after || here.press.door === "more" || (picksOf(work) === picksOf(after) && price.words === after.picks.direction);
    return isIts || asks === 1 ? { res, price, after, isIts } : askPrice(here, on, after, asks - 1);
}
function priced({ res, price, isIts }, now, here, cwd) {
    const { amount, kind, costs } = now, asked = (count) => !isIts ? `${several(count)}, before the picks changed` : amount.total === count ? inWords(amount) : several(count);
    if (price?.making) {
        return { code: 0, lines: [here.json ? JSON.stringify({ ok: true, preview: true, making: true, asked: price.count, needsYes: false }) : `${asked(price.count)}: ${beingMade(commandAt(price, here, cwd))}`] };
    }
    return priceOnly(price && isIts ? { ...res, data: noted(price, now) } : res, asked, price?.count, here.json, kind.older, costs, price && commandAt(price, here, cwd));
}
function question(price, now, here, quote, isOnce, cwd) {
    const { count, maxCents, brandCap } = price, next = commandAt(price, here, cwd), notes = saidNotes({ ...noted(price, now) });
    const costs = `${count === 1 ? "costs" : "cost"} ${now.costs(maxCents)}.`, changed = `${now.changed}, ${isOnce ? "so nothing was made" : "and an earlier try may have started the pictures it was for"}.`;
    if (price.making)
        return failed(here.json, `${changed} What is picked now is ${beingMade(next)}`, { making: true, needsYes: false, asked: count, quote: saidQuote(price), next });
    const why = quote !== price.quote ? `${changed} ${several(count)} now ${costs}`
        : `${several(count)} ${costs} That is ${needsYes(maxCents, count, brandCap) ?? "above the limit"}, so nothing was made.`;
    const { code, lines } = failed(here.json, `${why} If the price is fine, run: ${next}`, { needsYes: price.needsYes, asked: count, maxCents, quote: saidQuote(price), next, ...(notes.length ? { notes } : {}) });
    return { code, lines: here.json ? lines : [...lines, ...notes] };
}
const numbersIn = (orders, { goal }) => orders.reduce((sum, { total }) => sum + total, goal === "change" ? 1 : 0);
const isMaking = ({ status }) => status === "waiting" || status === "running";
const LOOKS = 3;
function pageNumbers(look, sleep) {
    let numbers = new Map();
    return async (imageId) => {
        for (let looks = 0; !numbers.has(imageId); looks++) {
            if (looks === LOOKS)
                throw Error("The page didn't say its number.");
            if (looks)
                await sleep(2000 * looks);
            numbers = new Map((await look())?.orders.flatMap(({ pictures }) => pictures.map((picture) => [picture.id, picture.no])));
        }
        return numbers.get(imageId);
    };
}
const startedId = ({ ok, status, data }) => {
    const id = isRecord(data) && (ok || status === 409) ? data.id ?? data.runId : null;
    return typeof id === "string" ? id : null;
};
function onPage({ command, press, look }, again, sleep) {
    const numberOf = pageNumbers(look, sleep);
    return {
        ...press.kind, idOf: startedId, second: `run ${command} when this one is in`, ownPage: true, byRequestId: false, result: () => again,
        save: async (folder, { imageId, label }, bytes) => savePicture(folder, imageId, label, bytes, { from: await numberOf(imageId) - (folder.record.numbersFrom ?? 1) + 1, count: 1 }),
    };
}
const folderOf = ({ out, work }, home, cwd) => out ?? everyOrder(cwd, undefined, home).find(({ record }) => record.asked.workId === work.id)?.dir;
const isNotOf = (workId) => ({ record: { kind, from, asked } }) => asked.workId !== workId && (kind !== EDITS.name || from !== undefined);
function noRoom(here, home, cwd) {
    const dir = folderOf(here, home, cwd);
    if (dir !== undefined && (ordersIn(path.resolve(cwd, dir)).some(isNotOf(here.work.id)) || holdsAnother(cwd, dir, home)))
        return `${here.out ?? path.relative(cwd, dir)} already holds other pictures. Choose another folder with --out <folder>.`;
    return canOpen(cwd, dir) ? null : noFolder(here.out ?? cwd);
}
const markOf = ({ work }, { quote, seen }) => `${work.id} ${quote}-${seen}`;
const ownOf = ({ orders }, { quote, seen }) => orders.find(({ presses }) => presses.includes(`${seen}-${quote}`));
const elsewhereWith = ({ command }, { quote, seen }) => `The order went through: its pictures are made on the page. Get them with: ${command} --quote ${quote}-${seen} --out <folder>`;
async function order(here, now, go, on) {
    const { command, work, press, json, look } = here, { id, name } = work, { quote, seen, yes, wait, home } = go, mark = markOf(here, go);
    let sends = 0;
    const post = (...asked) => { sends++; return on.post(...asked); };
    const answered = await askDoor({ ...on, post }, here, { confirm: yes, quote, seen }), after = (await look()) ?? work, own = ownOf(after, go);
    const res = own && startedId(answered) === null ? { ok: true, status: 200, data: { id: own.id } } : answered, price = priceIn(res);
    if (price)
        return { answer: question(price, now(after), here, quote, sends === 1, on.cwd), orderId: null };
    const kind = onPage(here, `${command} --quote ${quote}-${seen}`, on.sleep), orderId = kind.idOf(res), saved = savedOrders(on.cwd, here.out, home, kind.name);
    const before = saved.find(({ record }) => orderId !== null && record.orderId === orderId) ?? saved.find(({ record }) => record.fingerprint === mark);
    if (!before && isRefusal(res) && orderId === null) {
        const why = refusal(res, kind.older);
        return { answer: sends === 1 ? failed(json, `${why} Nothing was made.`) : failed(json, `${why} An earlier try may have started. ${SAME_AGAIN}`, { mayHaveStarted: true }), orderId };
    }
    const { orders } = after, at = orders.findIndex((one) => one.id === (orderId ?? before?.record.orderId)), there = at < 0 ? undefined : orders[at];
    const pictures = there ? amountOrdered(there) : press.amount, wasThere = work.orders.some((one) => one.id === orderId), { count, maxCents } = isRecord(res.data) ? res.data : {};
    const isRest = wasThere && count !== undefined;
    if (isRest)
        on.say(`Making the rest of ${inWords(pictures)}: ${press.paid(Number(maxCents))} for all of them.`);
    const answer = await placeOrder({
        kind, out: folderOf(here, home, on.cwd), mark, timeoutMs: WAIT_MS, name, asked: { workId: id }, wait: wait || (there !== undefined && !isMaking(there)),
        unsaved: orderId !== null ? elsewhereWith(here, go) : "The order may have started. Run the same command with another folder: it picks up the same order and never pays twice.",
        send: async ({ keep }) => {
            keep({ numbersFrom: 1 + numbersIn(there ? orders.slice(0, at) : work.orders, work), places: pictures.total, ordered: pictures.total });
            return res;
        },
        making: isRest ? undefined : (about) => {
            const said = inWords(pictures);
            if (before || !wasThere || !there)
                return `Making ${said}${about === null ? "" : `, for ${press.paid(about)}`}.`;
            const already = isMaking(there) ? "already being made" : there.status === "done" ? "made already" : "ordered already";
            return `${said}, ${there.total === 1 ? "was" : "were"} ${already}${sends === 1 ? ", so nothing more was started or paid for" : ""}. For a second set, run ${command}${isMaking(there) ? " once this one is in" : ""}.`;
        },
    }, before, home, json, on);
    return { answer, orderId };
}
export async function pressOn(options, verb, own, pressOf, json, deps) {
    const { values: { out, quote: said }, on: flags, words: [id, extra] } = options, command = `exodus image page ${verb} ${id}${own}`;
    if (!id)
        return failed(json, NO_ID);
    if (extra !== undefined)
        return failed(json, tooMany(extra));
    if (out !== undefined && !isLocalPath(out))
        return failed(json, "--out takes a folder on this computer.");
    if (flags.has("yes") && said === undefined)
        return failed(json, `--yes is for a price that was said, so it goes with --quote. For the price and the whole command: ${command}`);
    const quoted = said === undefined ? undefined : readQuote(said);
    if (quoted === null)
        return failed(json, `"${said}" isn't a whole price. For one, and the command that makes them at it: ${command}`);
    const brand = await deps.whose();
    if (isError(brand))
        return failed(json, brand.error);
    const read = () => deps.get(workPath(id), brand).catch(() => null), look = async () => workIn(await read()), first = await read(), work = workIn(first);
    if (!work)
        return noWork(first, json);
    const on = { ...heldTo(deps, brand), post: (to, body) => deps.post(to, body, brand) };
    const press = pressOf(work, on), page = pageOf(deps, id);
    if (isError(press))
        return failed(json, press.error);
    const here = { command, work, press, out, json, look }, home = { dashboard: on.dashboardUrl, workspaceId: brand.workspaceId };
    const go = quoted && { ...quoted, yes: flags.has("yes"), wait: !flags.has("no-wait"), home };
    const isKnown = go && savedOrders(deps.cwd, out, home, press.kind.name).some(({ record }) => record.fingerprint === markOf(here, go));
    const full = isKnown ? null : noRoom(here, home, deps.cwd);
    if (full)
        return failed(json, `${full} ${go && ownOf(work, go) ? elsewhereWith(here, go) : "Nothing was made."}`);
    const now = (after) => { const next = pressOf(after, on); return isError(next) ? press : next; };
    if (!go || flags.has("price")) {
        const asked = await askPrice(here, on), { price, after } = asked;
        if (!after)
            return noWork(null, json);
        return withWork(priced(asked, now(after), here, deps.cwd), after, page, json, { quote: price && saidQuote(price), next: price && commandAt(price, here, deps.cwd), ...(asked.isIts ? {} : { picksChanged: true }) });
    }
    const { answer, orderId } = await order(here, now, go, on);
    const end = (await look()) ?? work, made = end.orders.find((one) => one.id === orderId);
    const without = json || !made ? [] : notesOn(made).filter((note) => !answer.lines.includes(note));
    return withWork({ ...answer, lines: [...answer.lines, ...without] }, end, page, json);
}
export const PLAIN_PRICE = { costs: (cents) => `about ${dollars(cents)}, and retries can push it higher`, paid: (cents) => `about ${dollars(cents)}` };
