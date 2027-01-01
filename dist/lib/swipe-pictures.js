import { createHash } from "node:crypto";
import { folderMark, savedOrders, saveRecord } from "./image-order-folder.js";
import { dollars, failed, heldTo, isGone, letGo, sentence, unreadable } from "./image-order-wait.js";
import { notThere } from "./library-picture.js";
import { outsideLine } from "./outside-text.js";
import { collect, earlierOrder, otherOrder, placeOrder, priceOnly } from "./place-order.js";
import { cutOrFault, isRecord, postOnce, serverFault } from "./post-and-wait.js";
import { errorLine, IMAGE_PATH, NO_SWIPE, readPicture, resolveAd, RUNS_PATH } from "./swipe-door.js";
import { isError } from "./text-flag.js";
const quoted = (words) => `"${outsideLine(words, 160)}"`;
function labelOf({ level, lines = [], label }) {
    if (!level)
        return label;
    const headline = lines.find(({ ours }) => ours && ours.trim().split(/\s+/).length > 2)?.ours;
    return `${level} ${headline ?? "swipe"}`;
}
function placeOf({ level, n }, levels) {
    if (!level || !n || !levels)
        return undefined;
    return levels.reduce((sum, one) => one.level < level ? sum + one.count : sum, n);
}
function pictureOf(picture, at, levels) {
    const { id, url, level, angle, lines = [], costCents } = picture;
    return {
        imageId: id ?? picture.label ?? String(at + 1), label: labelOf(picture), url, place: placeOf(picture, levels),
        about: {
            lines: [
                ...(angle ? [`Angle: ${outsideLine(angle, 200)}`] : []),
                ...lines.map(({ theirs, ours }) => `${quoted(theirs)} → ${ours === null ? "left out" : quoted(ours)}`),
            ],
            json: { level, angle, lines, costCents },
        },
    };
}
const inOrder = (a, b) => (a.level ?? "").localeCompare(b.level ?? "") || (a.n ?? 0) - (b.n ?? 0);
function orderOf(raw) {
    const { runId, status, isTerminal, total, error, partial, images, levels, costCents = null, neverStarted } = raw;
    const asked = total ?? images.length, done = images.length;
    return {
        orderId: runId, name: "swipe", status, isTerminal, asked, done, notes: [], costCents,
        runs: [{ runId, engine: "swipe", status, asked, done, error, note: partial, ...(neverStarted ? { runId: null, aspect: "as theirs", what: "pictures" } : {}) }],
        images: [...images].sort(inOrder).map((picture, at) => pictureOf(picture, at, levels)),
    };
}
export const SWIPES = {
    name: "swipe", path: IMAGE_PATH, at: (runId) => `${RUNS_PATH}/${encodeURIComponent(runId)}`, result: (runId) => `exodus swipe result ${runId}`,
    byRequestId: false, read: orderOf, work: "Making", older: NO_SWIPE,
    idOf: ({ ok, status, data }) => isRecord(data) && typeof data.runId === "string" && (ok || status === 409) ? data.runId : null,
};
function kept() {
    let run;
    return { kind: { ...SWIPES, read: (raw) => orderOf(run = raw) }, run: () => run };
}
function newer({ image = {}, order }) {
    const flag = ["mechanism", "person", "style"].find((name) => image[name]);
    if (flag)
        return `can't take --${flag} on a picture`;
    if (image.aspectRatio === "4:5")
        return "can't make 4:5 swipes";
    return order.price ? "can't say what a swipe costs" : null;
}
function contentOf({ kind, source, levels, text, image }, picture) {
    return createHash("sha256").update(JSON.stringify([kind, picture ? { ...source, image: undefined } : source, levels, text, image])).update(picture ?? "").digest("hex");
}
function nameOf({ source, order }) {
    if (order.name)
        return order.name;
    const { headline, brandName, body, transcript } = source.kind === "paste" ? source.fields : {};
    return ["swipe", ...(headline ?? brandName ?? body ?? transcript ?? "").trim().split(/\s+/).slice(0, 5)].join(" ").trim();
}
export const totalOf = (levels) => levels.reduce((sum, { count }) => sum + count, 0);
function inWords({ levels, image }, brand) {
    const total = totalOf(levels);
    const each = [...levels].sort((a, b) => a.level.localeCompare(b.level)).map(({ level, count }) => `${count} at ${level}`).join(", ");
    return (answer, unsaid) => {
        const theirs = isRecord(answer) && typeof answer.aspectRatio === "string" ? `${outsideLine(answer.aspectRatio)} like their ad` : unsaid;
        return `${total} picture${total === 1 ? "" : "s"} from this ad (${each}), ${image?.aspectRatio ?? theirs}${brand.slug ? `, for ${outsideLine(brand.slug)}` : ""}`;
    };
}
function idsOf(earlier) {
    const asked = earlier?.record.asked;
    return asked && typeof asked.swipeAdId === "string" ? asked : null;
}
export function wordsAre(folder, now) {
    try {
        saveRecord(folder, { wordsOpen: now === "started" && folder.record.wordsOpen ? now : undefined });
    }
    catch {
    }
}
export async function swipePictures(plan, deps, started) {
    const { json, order: ask, levels } = plan, image = plan.image ?? {};
    const stop = (why) => ({ answer: failed(json, `${why} Nothing was made.`), ids: null });
    const problem = deps.problem();
    if (problem)
        return stop(problem);
    const picture = plan.source.kind === "paste" && plan.source.image ? readPicture(plan.source.image, deps) : null;
    if (picture && isError(picture))
        return stop(sentence(picture.error));
    const brand = await deps.whose();
    if (isError(brand))
        return stop(brand.error);
    const on = heldTo(deps, brand);
    const cannot = newer(plan);
    if (cannot) {
        const res = await on.get(IMAGE_PATH).catch(() => null);
        if (!res || cutOrFault(res))
            return stop("The dashboard didn't answer. Try again in a minute.");
        if (!isRecord(res.data) || !Array.isArray(res.data.takes))
            return stop(res.status === 401 ? errorLine(res) : `This dashboard ${cannot} yet.`);
    }
    const total = totalOf(levels), pictures = inWords(plan, brand);
    const drawn = { ...image, ...(image.aspectRatio ? {} : { matchShape: true }) };
    if (ask.price) {
        const missing = plan.source.kind === "top" ? await notThere(plan.source.topAd, on) : null;
        if (missing)
            return stop(sentence(missing.error));
        const saved = plan.source.kind === "id" ? { swipeAdId: plan.source.swipeAdId } : {};
        const res = await postOnce(on, IMAGE_PATH, { ...saved, ...drawn, levels, preview: true }, cutOrFault);
        return { answer: priceOnly(res, () => pictures(res.data, "in their ad's shape"), total, json, NO_SWIPE), ids: null };
    }
    const home = { dashboard: deps.dashboardUrl, workspaceId: brand.workspaceId };
    const content = contentOf(plan, picture?.bytes), { kind, run } = kept();
    const placed = { kind, request: ask.request, out: ask.out, mark: `${content} ${JSON.stringify([ask.name, folderMark(on.cwd, ask.out)])}` };
    const earlier = earlierOrder(placed, home, on);
    if (earlier && !earlier.record.fingerprint.startsWith(content)) {
        return { answer: otherOrder(earlier.record.requestId, placed, json), ids: null };
    }
    const ids = idsOf(earlier) ?? await newIds(plan, on);
    if (isError(ids))
        return stop(sentence(ids.error));
    let since;
    const order = {
        ...placed, wait: plan.wait, timeoutMs: plan.timeoutMs, name: nameOf(plan), total, asked: { ...ids, levels, ...image },
        body: (requestId) => ({
            swipeAdId: ids.swipeAdId, levels, ...drawn, ...(ids.wholeAdId ? { wholeAdId: ids.wholeAdId } : {}), confirm: ask.yes, idempotencyKey: requestId,
        }),
        making: (about, answer) => `Making ${pictures(answer, "1:1")}.${about === null ? "" : ` ${total === 1 ? "It costs" : "They cost"} about ${dollars(about)}.`}`,
        ...(plan.kind === "whole" ? { record: { wordsOpen: true } } : {}),
        started: (folder) => started?.(ids, on, folder),
        again: async () => (since = await swipePictures(plan, deps, started)).answer,
    };
    const answer = await placeOrder(order, earlier, home, json, on);
    return since ?? { answer, ids, run: run() };
}
async function newIds(plan, on) {
    const ad = await resolveAd(plan.source, on);
    if (isError(ad))
        return ad;
    return { swipeAdId: ad.swipeAdId, ...(plan.kind === "whole" ? { wholeAdId: on.newId(), wordsId: on.newId() } : {}) };
}
async function swipesHere(out, deps) {
    const brand = await deps.whose();
    return isError(brand) ? [] : savedOrders(deps.cwd, out, { dashboard: deps.dashboardUrl, workspaceId: brand.workspaceId }, SWIPES.name);
}
export async function wordsReadAlone({ isTerminal, wholeAdId }, out, deps) {
    if (!isTerminal || !wholeAdId)
        return;
    (await swipesHere(out, deps)).filter(({ record }) => record.wordsOpen && record.asked.wholeAdId === wholeAdId).forEach((folder) => wordsAre(folder, "read"));
}
export async function notRead(res, runId, out, deps) {
    if (res.ok || (serverFault(res) && unreadable(res)))
        return "The dashboard didn't answer. The swipe goes on without it. Try again in a minute.";
    const why = errorLine(res), saved = isGone(res) ? (await swipesHere(out, deps)).find(({ record }) => record.orderId === runId) : undefined;
    return saved ? `${sentence(why)}${letGo(res, saved, deps.now())}` : why;
}
export async function savePictures(first, out, timeoutMs, json, deps) {
    const brand = await deps.whose();
    if (isError(brand))
        return json ? { code: 0, lines: [JSON.stringify({ ...first, ok: false, problem: brand.error })] } : failed(json, brand.error);
    const { kind, run } = kept();
    const home = { dashboard: deps.dashboardUrl, workspaceId: brand.workspaceId };
    const answer = await collect(orderOf(first), savedOrders(deps.cwd, out, home, SWIPES.name), out, home, timeoutMs, json, heldTo(deps, brand), kind);
    if (!json)
        return answer;
    const { error: problem, ...said } = JSON.parse(answer.lines[0]), now = run() ?? first;
    return { code: 0, lines: [JSON.stringify({ ...now, ...said, error: now.error, problem })] };
}
