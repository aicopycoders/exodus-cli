import path from "node:path";
import { formatApiError } from "./format.js";
import { isLookedIn, notInFolder, numberOf, picturesThere, putBack, savePicture, saveRecord, } from "./image-order-folder.js";
import { UNCONFIRMED, unconfirmedIn } from "./mixed-parts.js";
import { outsideLine } from "./outside-text.js";
import { cutOrFault, isRecord, waitUntilDone } from "./post-and-wait.js";
import { picturesEach } from "./template-constants.js";
export const ORDERS = "/api/v2/image/orders";
export const orderPath = (orderId) => `${ORDERS}/${encodeURIComponent(orderId)}`;
export const resultCommand = (orderId) => `exodus image result ${orderId}`;
export function typed(dir, cwd) {
    const near = path.relative(cwd, dir), name = !near || near.startsWith("..") || path.isAbsolute(near) ? dir : near.startsWith("-") ? `.${path.sep}${near}` : near;
    if (/^[\p{L}\p{N}_./:-]+$/u.test(name))
        return name;
    return process.platform === "win32" ? `"${name}"` : `'${name.replaceAll("'", "'\\''")}'`;
}
export const resultIn = ({ dir }, orderId, kind, cwd) => `${kind.result(orderId)}${isLookedIn(dir, cwd) ? "" : ` --out ${typed(dir, cwd)}`}`;
function numberStories(view) {
    if (!view.runs.some(({ stories }) => stories))
        return view;
    const images = view.images.map((image) => {
        const { story } = image, at = view.runs.findIndex(({ runId }) => runId === image.runId);
        const from = view.runs.slice(0, Math.max(0, at)).reduce((next, { asked }) => next + asked, 1);
        if (story)
            return { ...image, place: from + story.place - 1, about: { lines: [], json: { story: story.number, page: story.page } } };
        const { asked = 0, stories = 0 } = view.runs[at] ?? {}, pages = stories * picturesEach("swipe-story");
        return { ...image, numbers: { from: from + pages, count: asked - pages } };
    });
    return { ...view, images };
}
export const IMAGE_ORDERS = {
    path: ORDERS, at: orderPath, result: resultCommand, byRequestId: true, work: "Drawing",
    read: numberStories,
    idOf: (res) => res.ok && isRecord(res.data) && typeof res.data.orderId === "string" ? res.data.orderId : null,
    older: `This dashboard doesn't have image orders yet. Start the pictures with exodus creative native --ad "<the ad's words>", or make them on the dashboard.`,
};
const AT_ONCE = 5;
const MOST_LINKS = 3;
export const dollars = (cents) => `$${(Math.ceil(cents - 1e-6) / 100).toFixed(2)}`;
export const sentence = (text) => /[.!?]$/.test(text) ? text : `${text}.`;
const saidOnce = (error) => error.replace(/(\bNothing was made[^.]*\.) Nothing was made\./, "$1");
export function failed(json, said, extra = {}) {
    const error = saidOnce(said);
    return { code: 1, lines: [json ? JSON.stringify({ ok: false, error, ...extra }) : error] };
}
export const heldTo = (deps, brand) => ({
    ...deps,
    post: (path, body) => deps.post(path, { ...body, workspaceId: brand.workspaceId }, brand),
    get: (path) => deps.get(`${path}${path.includes("?") ? "&" : "?"}workspaceId=${encodeURIComponent(brand.workspaceId)}`, brand),
});
export const unreadable = (res) => isRecord(res.data) && typeof res.data.httpStatus === "number";
export const olderDashboard = (res) => unreadable(res) && (res.status === 404 || (res.status < 400 && /text\/html/.test(String(res.data.contentType))));
export const isGone = (res) => res.status === 404 && !unreadable(res);
export function letGo(res, folder, now) {
    if (!folder || !isGone(res))
        return "";
    saveRecord(folder, { finishedAt: new Date(now).toISOString(), wordsOpen: undefined });
    return ` To make the pictures again, run the command that ordered them${folder.record.ownId ? " with another --request id, or without one" : ""}.`;
}
export function refusal(res, older = IMAGE_ORDERS.older) {
    const data = isRecord(res.data) ? res.data : {};
    if (res.status === 401)
        return "Your Exodus key wasn't accepted. Run exodus doctor to see what to fix.";
    if (olderDashboard(res))
        return older;
    if (unreadable(res))
        return `The dashboard gave an answer this command can't read (${res.status}). Try again in a minute.`;
    return sentence(typeof data.error === "string" ? outsideLine(data.error, 600) : formatApiError(res));
}
async function saveNew(folder, view, deps, { save }) {
    const missing = notInFolder(folder, view.images);
    let filled = folder;
    for (let i = 0; i < missing.length; i += AT_ONCE) {
        const batch = missing.slice(i, i + AT_ONCE);
        const files = await Promise.all(batch.map(({ url }) => deps.download(url).catch(() => null)));
        for (const [at, bytes] of files.entries()) {
            const picture = batch[at];
            try {
                if (bytes) {
                    filled = putBack(filled, picture.imageId, bytes) ?? (save ? await save(filled, picture, bytes, deps)
                        : savePicture(filled, picture.imageId, picture.label, bytes, picture.numbers ?? picture.place));
                }
            }
            catch {
            }
        }
    }
    return filled;
}
export async function follow(orderId, start, timeoutMs, json, deps, kind = IMAGE_ORDERS, told = [], first) {
    let folder = start, view;
    const look = async (answer) => {
        const seen = { ...answer, asked: Math.max(answer.asked, start.record.ordered ?? 0) };
        view = seen;
        const before = picturesThere(folder).length;
        folder = await saveNew(folder, seen, deps, kind);
        const saved = picturesThere(folder).length;
        if (saved > before)
            deps.say(`${saved} of ${seen.asked} pictures are in the folder.`);
    };
    if (first)
        await look(first);
    const waited = first?.isTerminal ? { view: first } : first && !timeoutMs ? { stopped: "timeout" }
        : await waitUntilDone(deps, kind.at(orderId), deps.now() + timeoutMs, (raw) => look(kind.read(raw)), cutOrFault);
    if ("view" in waited && view) {
        if (notInFolder(folder, view.images).length)
            folder = await saveNew(folder, view, deps, kind);
        return ending(view, folder, json, deps, kind, told);
    }
    const saved = picturesThere(folder).length;
    const soFar = saved ? `${saved} of ${view?.asked ?? "the"} pictures are in the folder. ` : "";
    const timedOut = "stopped" in waited && waited.stopped === "timeout";
    const why = "refused" in waited ? refusal(waited.refused, kind.older)
        : timedOut && view ? "The order is still being made, and goes on without this command."
            : `The dashboard ${timedOut ? "didn't answer" : "stopped answering"}. The order goes on without this command.`;
    const over = "refused" in waited ? letGo(waited.refused, folder, deps.now()) : "";
    const next = resultIn(folder, orderId, kind, deps.cwd), unsure = unconfirmedIn(folder.record.parts);
    const error = [`${soFar}${why}${over || ` Get the pictures with: ${next}`}`, ...(unsure.length ? [...unsure, CHECK_AGAIN] : [])].join(" ");
    const looked = !timeoutMs && timedOut && view && !unsure.length;
    const answer = { orderId, status: view?.status, asked: view?.asked, done: view?.done, ...partsJson(view), folder: folder.dir, pictures: saidPictures(folder, view), ...(told.length ? { notes: [...new Set(told)] } : {}) };
    return { code: looked ? 0 : 1, lines: json ? [JSON.stringify(looked ? { ok: true, ...answer, next } : { ok: false, error, ...answer })]
            : [error, ...(view?.parts?.lines ?? []), ...(saved ? fileLines(folder, view) : [])] };
}
const partsJson = (view) => view?.parts ? { parts: view.parts.json } : {};
export const notStartedLine = ({ aspect, reason, some, what }) => `${some ? "Some of the" : "The"} ${what ?? `${outsideLine(aspect)} pictures`} ${reason ? `couldn't start: ${sentence(outsideLine(reason, 300))}` : "never started."}`;
export const CHECK_AGAIN = "Run the same command again: it finishes checking, makes only what is missing, and never pays twice.";
export const sameLine = (a, b) => a.aspect === b.aspect && (!a.lineKey || !b.lineKey || a.lineKey === b.lineKey);
function neverStarted(view, { notStarted = [] }) {
    const told = notStarted.filter((one) => {
        const run = view.runs.find((made) => sameLine(made, one));
        return !run?.lost && (!run?.runId || (run.status === "failed" && !run.done));
    });
    const listed = view.runs.flatMap(({ runId, aspect, lineKey, what, lost, status }) => runId === null && aspect && !lost && status !== UNCONFIRMED ? { aspect, reason: "", ...(lineKey ? { lineKey } : {}), ...(what ? { what } : {}) } : []);
    const waiting = [...told, ...listed.filter((one) => !told.some((said) => sameLine(said, one)))];
    const started = view.runs.filter((run) => run.runId !== null && !waiting.some((one) => sameLine(one, run)));
    return waiting.map((one) => ({ ...one, some: started.some(({ aspect, what }) => one.what ? what === one.what : aspect === one.aspect) }));
}
function onDashboard({ runs }, url) {
    const made = runs.filter((run) => run.runId !== null), pictures = made.filter(({ engine }) => engine !== "template");
    const pages = pictures.filter(({ order }, at) => pictures.findIndex((run) => run.order === order) === at).map(({ runId }) => `${url}/creative-suite/runs/${encodeURIComponent(runId)}`);
    const templates = made.filter(({ engine }) => engine === "template").map(({ runId }) => `${url}/runs/${encodeURIComponent(runId)}`);
    const few = (links) => links.length > MOST_LINKS ? [`${url}/runs`] : links;
    return [...new Set([...few(pages), ...few(templates)])];
}
const aboutPicture = (imageId, view) => view?.images.find((one) => one.imageId === imageId)?.about;
const byNumber = (folder) => picturesThere(folder).sort((a, b) => numberOf(a.file) - numberOf(b.file) || (a.version ?? 1) - (b.version ?? 1));
const saidPictures = (folder, view) => byNumber(folder).map(({ file, imageId, label }) => ({ file: path.join(folder.dir, file), imageId, label, ...aboutPicture(imageId, view)?.json }));
function fileLines(folder, view) {
    let above;
    return [`Folder: ${folder.dir}`, ...byNumber(folder).flatMap(({ file, imageId }) => {
            const heading = view?.images.find((one) => one.imageId === imageId)?.heading, fresh = heading && heading !== above ? [heading] : [];
            above = heading ?? above;
            return [...fresh, `  ${file}`, ...(aboutPicture(imageId, view)?.lines ?? []).map((line) => `    ${line}`)];
        })];
}
function ending(view, saved, json, deps, kind, told) {
    const left = notInFolder(saved, view.images).length, ready = view.images.length;
    const waiting = neverStarted(view, saved.record), unsure = unconfirmedIn(saved.record.parts);
    const folder = waiting.length ? saveRecord(saved, { notStarted: waiting })
        : left || unsure.length ? saved : saveRecord(saved, { finishedAt: new Date(deps.now()).toISOString() });
    const dashboard = kind.ownPage ? [] : onDashboard(view, deps.dashboardUrl);
    const again = unsure.length ? [CHECK_AGAIN] : !waiting.length ? [] : folder.record.fingerprint ? ["Run the same command again to start only those."]
        : kind.byRequestId ? [`Start only those with the same command and --request ${view.orderId}`] : [];
    const notes = [...new Set([...view.notes, ...view.runs.flatMap(({ note }) => note ?? [])].map((note) => sentence(outsideLine(note, 600)))), ...again];
    const tried = view.runs.filter((run) => (run.runId !== null || run.lost) && !waiting.some((one) => sameLine(one, run)));
    const why = [...new Set([...unsure, ...waiting.map(notStartedLine), ...tried.flatMap(({ error }) => error ? sentence(outsideLine(error, 600)) : [])])];
    const summed = ready ? undefined : why.find((reason) => reason.startsWith("None of the pictures came out"));
    const reasons = why.filter((reason) => reason !== summed);
    const lost = left ? `${left === 1 ? "1 picture" : `${left} pictures`} couldn't be saved here. Get ${left === 1 ? "it" : "them"} with: ${resultIn(folder, view.orderId, kind, deps.cwd)}` : null;
    const code = ready && !left && !unsure.length ? 0 : 1;
    if (json) {
        return { code, lines: [JSON.stringify({
                    ok: code === 0, ...(code ? { error: lost ?? [headline(view, ready, kind, summed), ...reasons].join(" ") } : reasons.length ? { missing: reasons } : {}),
                    orderId: view.orderId, name: view.name, status: view.status, asked: view.asked, done: ready, ...partsJson(view), folder: folder.dir, pictures: saidPictures(folder, view),
                    notes: [...new Set([...told, ...notes])], maxCents: folder.record.maxCents, picturesCostCents: view.costCents, dashboard,
                    runs: view.runs.map(({ runId, engine, format, aspect, status, asked, done, error }) => ({ runId, engine, format, aspect, status, asked, done, error })),
                })] };
    }
    return { code, lines: [
            headline(view, ready, kind, summed), ...(view.parts?.lines ?? []), ...(ready ? fileLines(folder, view) : []), ...(lost ? [lost] : []),
            ...reasons.map((reason) => `Why${ready ? " some are missing" : ""}: ${reason}`), ...notes.filter((note) => !told.includes(note)),
            ...(dashboard.length > 1 ? ["On the dashboard:", ...dashboard.map((page) => `  ${page}`)] : dashboard.map((page) => `On the dashboard: ${page}`)),
        ] };
}
function headline({ status, asked, costCents }, ready, { work }, summed) {
    const cost = costCents ? ` ${work} ${asked === 1 ? "it" : "them"} cost ${dollars(costCents)}.` : "";
    if (!ready) {
        if (status === "cancelled")
            return `The order was cancelled before a picture was made.${cost}`;
        if (status === UNCONFIRMED)
            return `None of the ${asked} pictures are ready yet.${cost}`;
        return `${summed ?? (asked === 1 ? "The picture couldn't be made." : `None of the ${asked} pictures could be made.`)}${cost}`;
    }
    const count = asked === 1 ? "The picture is ready." : `${ready} of ${asked} pictures are ready.`;
    return `${status === "cancelled" ? "The order was cancelled. " : ""}${count}${cost}`;
}
