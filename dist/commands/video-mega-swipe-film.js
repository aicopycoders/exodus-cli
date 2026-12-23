import { ffmpegLine } from "../lib/ffmpeg.js";
import { outsideLine } from "../lib/outside-text.js";
import { one } from "./video-job-edit.js";
import { filmLines, filmMoney, filmPrice, isFilming } from "./video-mega-swipe-film-lines.js";
import { COMMAND, commandOf, namesLine } from "./video-mega-swipe-show.js";
import { swipeWait } from "./video-mega-swipe-wait.js";
export const FILM_USAGE = `  exodus video mega-swipe film [--all | --clip <C1>] [--quote <id> --request <id>]
    Films the plan. Without --quote it is free, and answers a price and the exact command that says yes: first for clip 1 alone, then for the rest. --all is one yes for all clips. --clip films one clip again.
  exodus video mega-swipe edit [--model <seedance-2.5|happywan|kling-4.0|muse-video-2> --quality <720p|1080p>] [--captions <on|off>] [--speed <none | 1.02 to 1.25>] [--music <on|off>] [--pauses <keep|trim|light|medium|hard>] [--ending <none|end-card>] [--quote <id> --request <id>]
    Choose the model and size for free before filming. Cut settings can also change afterward. A new cut has its own price.`;
export const FILM_FLAGS = {
    film: ["clip", "quote", "request"],
    edit: ["model", "quality", "captions", "speed", "music", "pauses", "ending", "quote", "request"],
};
const command = (view) => (verb, flags) => commandOf(verb, view, flags);
const goneFacts = (gone) => ({ lines: gone.map((line) => outsideLine(line, 200)), facts: gone.length > 0 ? { gone } : {}, ...(gone.length > 0 ? { error: gone.join(" ") } : {}) });
export function afterShown({ view, step, gone = [] }) {
    if (!view.film || (step !== "film" && step !== "edit"))
        return null;
    const { lines, ...more } = goneFacts(gone);
    return { ...more, lines: [...lines, ...filmLines(view.film, command(view))] };
}
export function filmStepLine(p) {
    const [step] = p.positional;
    const swipe = one(p, "swipe");
    const run = (words) => `${COMMAND} ${words}${swipe ? ` --swipe ${outsideLine(swipe, 80)}` : ""}`;
    if (step === "film")
        return `A filmed clip is paid, so it stays, and nothing changes it. You can film one clip again, at its own price: ${run("film --clip <C1>")}. Nothing was spent.`;
    if (step === "edit")
        return `The clips stay as they are, and the settings of the cut can change: ${run("edit --captions <on|off> --speed <none|1.15> --music <on|off> --pauses <keep|trim|light|medium|hard> --ending <none|end-card>")}. To go back, set the old ones. A new cut has its own price. Nothing was spent.`;
    return null;
}
function filmInput(p) {
    const clip = one(p, "clip");
    const all = p.bools.has("all");
    if (clip !== undefined && all)
        return { fault: "Use --all or --clip, not both." };
    return { body: { ...(all ? { all } : {}), ...(clip === undefined ? {} : { clip }) } };
}
const PAUSES = ["keep", "trim", "light", "medium", "hard"];
const ENDINGS = ["none", "end-card"];
function editInput(p) {
    const [captions, speed, music, pauses, ending] = ["captions", "speed", "music", "pauses", "ending"].map((name) => one(p, name));
    for (const [name, value, may] of [["captions", captions, ["on", "off"]], ["music", music, ["on", "off"]], ["pauses", pauses, PAUSES], ["ending", ending, ENDINGS]]) {
        if (value !== undefined && !may.includes(value))
            return { fault: `--${name} takes one of: ${may.join(", ")}.` };
    }
    if (speed !== undefined && speed !== "none" && !/^\d(\.\d{1,3})?$/.test(speed))
        return { fault: "--speed takes none, or a number such as 1.15." };
    const model = one(p, "model");
    const quality = one(p, "quality");
    const settings = {
        ...(model === undefined ? {} : { model }), ...(quality === undefined ? {} : { quality }),
        ...(captions === undefined ? {} : { captions: captions === "on" }), ...(speed === undefined ? {} : { speed: speed === "none" ? 1 : Number(speed) }),
        ...(music === undefined ? {} : { music: music === "on" }), ...(pauses === undefined ? {} : { pauses }), ...(ending === undefined ? {} : { ending }),
    };
    if (Object.keys(settings).length === 0)
        return { body: {} };
    return one(p, "quote") === undefined ? { body: { settings } } : { fault: "Your settings are saved already. Run the exact command that the price came with." };
}
function offer(deps, { view, quote, buys }) {
    if (!quote || !buys)
        return { lines: [], facts: {} };
    const verb = buys.what === "cut" ? "edit" : buys.what === "all" && buys.of > 1 ? "film --all" : "film";
    const flags = [...(buys.what === "again" && buys.clips.length === 1 ? [["clip", buys.clips[0]]] : []), ["quote", quote.id], ["request", deps.newId()]];
    const yes = commandOf(verb, view, flags);
    const ffmpeg = buys.what === "cut" ? null : ffmpegLine(deps.findFfmpeg());
    return { lines: [...(ffmpeg ? [ffmpeg] : []), ...filmPrice(quote, buys, command(view)), "Say yes with exactly this command:", yes], facts: { ...(ffmpeg ? { ffmpeg } : {}), quote, buys, command: yes } };
}
const MOST_LOST = 1_700;
const saidOf = ({ say }) => say.map((line) => outsideLine(line, MOST_LOST));
function noFilm(p, tools, res) {
    const no = tools.refused(p, res);
    return p.bools.has("json") ? no : { ...no, lines: no.lines.map((line) => outsideLine(line)) };
}
export async function filmOrEdit(verb, p, deps, tools) {
    const input = verb === "film" ? filmInput(p) : editInput(p);
    if ("fault" in input)
        return tools.bad(input.fault);
    const [quoteId, requestId] = [one(p, "quote"), one(p, "request")];
    if (quoteId !== undefined && requestId === undefined)
        return tools.bad("--quote goes with --request: run the exact command that the price came with.");
    const path = `${tools.path}/${verb}`;
    const body = { ...tools.named(p), ...input.body, requestId: requestId ?? deps.newId(), ...(quoteId ? { quoteId } : {}) };
    const wait = swipeWait(deps, { ...tools.named(p), requestId: body.requestId, check: "film" });
    const res = quoteId ? await wait.start(path, body) : await deps.post(path, body);
    if (!res || res === "absent")
        return tools.disconnected(p, wait, res);
    if (!res.ok)
        return noFilm(p, tools, res);
    const now = res.data;
    const { view } = now;
    if (isFilming(view.film))
        return waitForFilm(p, deps, tools, view, verb, wait);
    const settings = verb === "edit" ? [`Settings of the next cut: ${outsideLine(now.cut, 300)}.`] : [];
    if (now.quote) {
        const { lines, facts } = offer(deps, now);
        const why = view.film?.waits && view.film.say ? [outsideLine(view.film.say, 600)] : [];
        return tools.answer(p, 0, [namesLine(view), ...saidOf(now), ...why, ...settings, ...lines], { swipe: view, say: now.say, cut: now.cut, ...facts });
    }
    if (view.film && (verb === "film" || quoteId !== undefined || view.film.state === "done"))
        return ended(p, deps, tools, view, verb, saidOf(now));
    const next = view.film ? filmLines(view.film, command(view)) : ["They are used when the film is cut.", `The price of the film: ${commandOf("film", view)}`];
    return tools.answer(p, 0, [namesLine(view), ...saidOf(now), ...settings, ...next], { swipe: view, say: now.say, cut: now.cut });
}
export async function waitForFilm(p, deps, tools, first, verb, wait) {
    const now = await wait.poll({ view: first }, tools.url("", { swipeId: first.swipeId }), ({ view }) => isFilming(view.film));
    if ("fault" in now)
        return tools.refused(p, now.fault);
    const { view } = now;
    if (!view.film)
        return tools.disconnected(p, wait);
    if (!isFilming(view.film))
        return ended(p, deps, tools, view, verb, []);
    const resume = wait.command(view.swipeId);
    const [progress] = filmLines(view.film, command(view));
    return tools.answer(p, 2, [namesLine(view), progress, `Go on with: ${resume}`], { swipe: view, working: true, command: resume });
}
const noPrice = (view, fault = null) => ({ view, said: [], lines: [], facts: {}, fault });
async function priceOf(deps, path, verb, view) {
    const res = await deps.post(`${path}/${verb}`, { swipeId: view.swipeId, requestId: deps.newId() });
    if (!res.ok)
        return noPrice(view, res);
    const now = res.data;
    const { lines, facts } = offer(deps, now);
    return { view: lines.length > 0 ? now.view : view, said: saidOf(now), lines, facts: { ...facts, say: now.say }, fault: null };
}
async function ended(p, deps, tools, view, verb, say) {
    const { film } = view;
    if (film.state !== "first-clip" && film.state !== "done") {
        const ask = p.bools.has("wait") ? undefined : film.waits?.for;
        const price = ask === "clip" || ask === "cut" ? await priceOf(deps, tools.path, ask === "clip" ? "film" : "edit", view) : noPrice(view);
        const current = price.view.film ?? film;
        const [why, ...rest] = filmLines(current.say ? current : film, command(price.view));
        return tools.answer(p, 1, [namesLine(price.view), ...say, ...price.said, why, filmMoney(current), ...(price.lines.length > 0 ? price.lines : rest)], { swipe: price.view, error: current.say ?? film.say ?? why, ...price.facts });
    }
    const steps = film.state === "first-clip" ? ["film"] : verb === "edit" ? ["edit"] : ["film", "edit"];
    const parts = [];
    for (const step of steps) {
        const res = await deps.get(tools.url("/show", { swipeId: view.swipeId, step }));
        if (!res.ok)
            return tools.refused(p, res);
        parts.push(res.data);
    }
    const shown = { ...parts[0], notes: parts.flatMap((part) => part.notes), text: parts.map((part) => part.text).join("\n"), also: parts.slice(1) };
    const gone = goneFacts(parts.flatMap((part) => part.gone ?? []));
    const isGone = gone.error !== undefined;
    const price = film.state === "first-clip" && !isGone && !p.bools.has("wait") ? await priceOf(deps, tools.path, "film", shown.view) : noPrice(shown.view);
    return tools.printShown(p, deps, { ...shown, view: price.view }, [namesLine(price.view), ...say, ...price.said], true, {
        ...gone, lines: [...gone.lines, ...(price.lines.length > 0 ? price.lines : filmLines(film, command(view)))], facts: { ...price.facts, ...gone.facts },
    });
}
export async function nextAfterTen(p, deps, tools, res) {
    const status = await deps.get(tools.url("", tools.named(p)));
    if (!status.ok)
        return tools.refused(p, res);
    const { view } = status.data;
    const { film } = view;
    const no = tools.refused(p, res);
    if (film) {
        const lines = filmLines(film, command(view));
        return p.bools.has("json") ? tools.answer(p, 1, [], { ...JSON.parse(no.lines[0]), swipe: view, go: lines }) : { ...no, lines: [...no.lines, ...lines] };
    }
    const price = await priceOf(deps, tools.path, "film", view);
    if (price.fault)
        return price.fault.status === 404 ? no : noFilm(p, tools, price.fault);
    if (price.lines.length === 0)
        return no;
    return tools.answer(p, 0, [namesLine(price.view), ...price.said, "Steps 1 to 10 are done. Nothing was spent now.", `Look at the plan on its sheet, and tell Claude what to change: ${commandOf("sheet", price.view)}`, ...price.lines], { swipe: price.view, ...price.facts });
}
