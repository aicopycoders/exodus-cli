/**
 * `exodus video mega-swipe film` and `edit`, the last two steps of a swipe. They press the buttons of its sheet on the
 * dashboard (`convex/megaSwipeFilm.ts`), so the sheet and the terminal always show the same film.
 *
 * - A call without --quote spends nothing. It answers the price of what comes next and the one exact command that says yes.
 * - Clip 1 has its own yes. The yes to the rest is also the yes to clip 1. `--all` films all clips with one yes.
 * - A call while clips are filmed only waits, then returns exit code 2 and the command to keep waiting.
 */
import type { ApiResponse } from "../lib/client.js";
import { ffmpegLine, type Ffmpeg } from "../lib/ffmpeg.js";
import { outsideLine } from "../lib/outside-text.js";
import type { FlowResult, VideoDeps } from "./video-job-deps.js";
import { one, type Parsed } from "./video-job-edit.js";
import { filmLines, filmMoney, filmPrice, isFilming, type Buys, type CommandOf, type FilmQuote, type FilmView } from "./video-mega-swipe-film-lines.js";
import { COMMAND, commandOf, namesLine, type After, type More, type Shown, type SwipeView } from "./video-mega-swipe-show.js";
import { swipeWait, type SwipeWait } from "./video-mega-swipe-wait.js";

export const FILM_USAGE = `  exodus video mega-swipe film [--all | --clip <C1>] [--quote <id> --request <id>]
    Films the plan. Without --quote it is free, and answers a price and the exact command that says yes: first for clip 1 alone, then for the rest. --all is one yes for all clips. --clip films one clip again.
  exodus video mega-swipe edit [--model <seedance-2.5|happywan|kling-4.0|muse-video-2> --quality <720p|1080p>] [--captions <on|off>] [--speed <none | 1.02 to 1.25>] [--music <on|off>] [--pauses <keep|trim|light|medium|hard>] [--ending <none|end-card>] [--quote <id> --request <id>]
    Choose the model and size for free before filming. Cut settings can also change afterward. A new cut has its own price.`;

export type FilmVerb = "film" | "edit";
export const FILM_FLAGS: Readonly<Record<FilmVerb, readonly string[]>> = {
  film: ["clip", "quote", "request"],
  edit: ["model", "quality", "captions", "speed", "music", "pauses", "ending", "quote", "request"],
};

type Deps = Pick<VideoDeps, "get" | "post" | "sleep" | "now"> & { newId: () => string; findFfmpeg: () => Ffmpeg };
type ShownStep = Shown & { view: SwipeView };
/** What every command of a swipe shares (`video-mega-swipe.ts`). */
export interface Tools<D> {
  path: string;
  disconnected: (p: Parsed, wait: SwipeWait, result?: "absent" | null) => FlowResult;
  bad: (line: string) => FlowResult;
  answer: (p: Parsed, code: number, lines: string[], facts: object) => FlowResult;
  refused: (p: Parsed, res: ApiResponse<unknown>) => FlowResult;
  url: (path: string, query: Record<string, string | number | undefined>) => string;
  named: (p: Parsed) => { swipeId?: string };
  printShown: (p: Parsed, deps: D, shown: ShownStep, before: string[], allNotes: boolean, after: After | null) => Promise<FlowResult>;
}

interface FilmAnswer { view: SwipeView; quote: FilmQuote | null; buys: Buys | null; say: string[]; cut: string }
type Filmed = SwipeView & { film: FilmView };
type Input = { body: object } | { fault: string };

const command = (view: SwipeView): CommandOf => (verb, flags) => commandOf(verb, view, flags);

/** The files that were made and are not in Exodus any more. A command that was asked for them did not do its work. */
const goneFacts = (gone: readonly string[]): After =>
  ({ lines: gone.map((line) => outsideLine(line, 200)), facts: gone.length > 0 ? { gone } : {}, ...(gone.length > 0 ? { error: gone.join(" ") } : {}) });

/** What `show film` and `show edit` say after the step itself. */
export function afterShown({ view, step, gone = [] }: ShownStep): After | null {
  if (!view.film || (step !== "film" && step !== "edit")) return null;
  const { lines, ...more } = goneFacts(gone);
  return { ...more, lines: [...lines, ...filmLines(view.film, command(view))] };
}

/** `undo`, `change` and `redo` of these two steps: what is possible in their place. Null for every other step. */
export function filmStepLine(p: Parsed): string | null {
  const [step] = p.positional;
  const swipe = one(p, "swipe");
  const run = (words: string) => `${COMMAND} ${words}${swipe ? ` --swipe ${outsideLine(swipe, 80)}` : ""}`;
  if (step === "film") return `A filmed clip is paid, so it stays, and nothing changes it. You can film one clip again, at its own price: ${run("film --clip <C1>")}. Nothing was spent.`;
  if (step === "edit") return `The clips stay as they are, and the settings of the cut can change: ${run("edit --captions <on|off> --speed <none|1.15> --music <on|off> --pauses <keep|trim|light|medium|hard> --ending <none|end-card>")}. To go back, set the old ones. A new cut has its own price. Nothing was spent.`;
  return null;
}

function filmInput(p: Parsed): Input {
  const clip = one(p, "clip");
  const all = p.bools.has("all");
  if (clip !== undefined && all) return { fault: "Use --all or --clip, not both." };
  return { body: { ...(all ? { all } : {}), ...(clip === undefined ? {} : { clip }) } };
}

const PAUSES = ["keep", "trim", "light", "medium", "hard"];
const ENDINGS = ["none", "end-card"];

function editInput(p: Parsed): Input {
  const [captions, speed, music, pauses, ending] = ["captions", "speed", "music", "pauses", "ending"].map((name) => one(p, name));
  for (const [name, value, may] of [["captions", captions, ["on", "off"]], ["music", music, ["on", "off"]], ["pauses", pauses, PAUSES], ["ending", ending, ENDINGS]] as const) {
    if (value !== undefined && !(may as readonly string[]).includes(value)) return { fault: `--${name} takes one of: ${may.join(", ")}.` };
  }
  if (speed !== undefined && speed !== "none" && !/^\d(\.\d{1,3})?$/.test(speed)) return { fault: "--speed takes none, or a number such as 1.15." };
  const model = one(p, "model");
  const quality = one(p, "quality");
  const settings = {
    ...(model === undefined ? {} : { model }), ...(quality === undefined ? {} : { quality }),
    ...(captions === undefined ? {} : { captions: captions === "on" }), ...(speed === undefined ? {} : { speed: speed === "none" ? 1 : Number(speed) }),
    ...(music === undefined ? {} : { music: music === "on" }), ...(pauses === undefined ? {} : { pauses }), ...(ending === undefined ? {} : { ending }),
  };
  if (Object.keys(settings).length === 0) return { body: {} };
  return one(p, "quote") === undefined ? { body: { settings } } : { fault: "Your settings are saved already. Run the exact command that the price came with." };
}

/** The price, and the one exact command that says yes to it. */
function offer(deps: Deps, { view, quote, buys }: FilmAnswer): More {
  if (!quote || !buys) return { lines: [], facts: {} };
  const verb = buys.what === "cut" ? "edit" : buys.what === "all" && buys.of > 1 ? "film --all" : "film";
  // More than one clip again is every clip that the film waits for, and `film` alone means those.
  const flags: [string, string][] = [...(buys.what === "again" && buys.clips.length === 1 ? [["clip", buys.clips[0]] as [string, string]] : []), ["quote", quote.id], ["request", deps.newId()]];
  const yes = commandOf(verb, view, flags);
  // Before the money: nobody pays for clips and learns after it that their computer cannot edit them. A new cut needs none.
  const ffmpeg = buys.what === "cut" ? null : ffmpegLine(deps.findFfmpeg());
  return { lines: [...(ffmpeg ? [ffmpeg] : []), ...filmPrice(quote, buys, command(view)), "Say yes with exactly this command:", yes], facts: { ...(ffmpeg ? { ffmpeg } : {}), quote, buys, command: yes } };
}

const MOST_LOST = 1_700;
const saidOf = ({ say }: FilmAnswer): string[] => say.map((line) => outsideLine(line, MOST_LOST));
/** A refusal can have the member's own words in it, when the sheet lost them in the same call. So it prints on one line. */
function noFilm<D>(p: Parsed, tools: Tools<D>, res: ApiResponse<unknown>): FlowResult {
  const no = tools.refused(p, res);
  return p.bools.has("json") ? no : { ...no, lines: no.lines.map((line) => outsideLine(line)) };
}

export async function filmOrEdit<D extends Deps>(verb: FilmVerb, p: Parsed, deps: D, tools: Tools<D>): Promise<FlowResult> {
  const input = verb === "film" ? filmInput(p) : editInput(p);
  if ("fault" in input) return tools.bad(input.fault);
  const [quoteId, requestId] = [one(p, "quote"), one(p, "request")];
  if (quoteId !== undefined && requestId === undefined) return tools.bad("--quote goes with --request: run the exact command that the price came with.");
  const path = `${tools.path}/${verb}`;
  const body = { ...tools.named(p), ...input.body, requestId: requestId ?? deps.newId(), ...(quoteId ? { quoteId } : {}) };
  const wait = swipeWait(deps, { ...tools.named(p), requestId: body.requestId, check: "film" });
  // Only a paid press has an id on the job. Do not replay a settings change or a bill lookup.
  const res = quoteId ? await wait.start(path, body) : await deps.post(path, body);
  if (!res || res === "absent") return tools.disconnected(p, wait, res);
  if (!res.ok) return noFilm(p, tools, res);
  const now = res.data as FilmAnswer;
  const { view } = now;
  if (isFilming(view.film)) return waitForFilm(p, deps, tools, view, verb, wait);
  const settings = verb === "edit" ? [`Settings of the next cut: ${outsideLine(now.cut, 300)}.`] : [];
  if (now.quote) {
    const { lines, facts } = offer(deps, now);
    const why = view.film?.waits && view.film.say ? [outsideLine(view.film.say, 600)] : [];
    return tools.answer(p, 0, [namesLine(view), ...saidOf(now), ...why, ...settings, ...lines], { swipe: view, say: now.say, cut: now.cut, ...facts });
  }
  if (view.film && (verb === "film" || quoteId !== undefined || view.film.state === "done")) return ended(p, deps, tools, view as Filmed, verb, saidOf(now));
  // The settings are saved, and no film is there to cut with them.
  const next = view.film ? filmLines(view.film, command(view)) : ["They are used when the film is cut.", `The price of the film: ${commandOf("film", view)}`];
  return tools.answer(p, 0, [namesLine(view), ...saidOf(now), ...settings, ...next], { swipe: view, say: now.say, cut: now.cut });
}

/** A continuation only reads status, even if the film finishes before the next command. */
export async function waitForFilm<D extends Deps>(p: Parsed, deps: D, tools: Tools<D>, first: SwipeView, verb: FilmVerb, wait: SwipeWait): Promise<FlowResult> {
  const now = await wait.poll({ view: first }, tools.url("", { swipeId: first.swipeId }), ({ view }) => isFilming(view.film));
  if ("fault" in now) return tools.refused(p, now.fault);
  const { view } = now;
  if (!view.film) return tools.disconnected(p, wait);
  if (!isFilming(view.film)) return ended(p, deps, tools, view as Filmed, verb, []);
  const resume = wait.command(view.swipeId);
  const [progress] = filmLines(view.film, command(view));
  return tools.answer(p, 2, [namesLine(view), progress, `Go on with: ${resume}`], { swipe: view, working: true, command: resume });
}

/** `said`: what the sheet lost, or kept, when this call opened it. No later call says it again, so each caller prints it. */
interface Price extends More { view: SwipeView; said: string[]; fault: ApiResponse<unknown> | null }
const noPrice = (view: SwipeView, fault: Price["fault"] = null): Price => ({ view, said: [], lines: [], facts: {}, fault });

/** The price of what comes next. It can never spend: it sends no yes. */
async function priceOf(deps: Deps, path: string, verb: FilmVerb, view: SwipeView): Promise<Price> {
  const res = await deps.post(`${path}/${verb}`, { swipeId: view.swipeId, requestId: deps.newId() });
  if (!res.ok) return noPrice(view, res);
  const now = res.data as FilmAnswer;
  const { lines, facts } = offer(deps, now);
  return { view: lines.length > 0 ? now.view : view, said: saidOf(now), lines, facts: { ...facts, say: now.say }, fault: null };
}

/** What is there now that nothing is filmed or cut: the files with their notes, or why it stopped and how to go on. */
async function ended<D extends Deps>(p: Parsed, deps: D, tools: Tools<D>, view: Filmed, verb: FilmVerb, say: string[]): Promise<FlowResult> {
  const { film } = view;
  if (film.state !== "first-clip" && film.state !== "done") {
    // Status never calls a price route. A lost bill is checked only when the member asks for it.
    const ask = p.bools.has("wait") ? undefined : film.waits?.for;
    const price = ask === "clip" || ask === "cut" ? await priceOf(deps, tools.path, ask === "clip" ? "film" : "edit", view) : noPrice(view);
    const current = price.view.film ?? film;
    // Keep the reason for the stop even if the sheet moved on before the price was read.
    const [why, ...rest] = filmLines(current.say ? current : film, command(price.view));
    return tools.answer(p, 1, [namesLine(price.view), ...say, ...price.said, why, filmMoney(current), ...(price.lines.length > 0 ? price.lines : rest)], { swipe: price.view, error: current.say ?? film.say ?? why, ...price.facts });
  }
  const steps = film.state === "first-clip" ? ["film"] : verb === "edit" ? ["edit"] : ["film", "edit"];
  const parts: ShownStep[] = [];
  for (const step of steps) {
    const res = await deps.get(tools.url("/show", { swipeId: view.swipeId, step }));
    if (!res.ok) return tools.refused(p, res);
    parts.push(res.data as ShownStep);
  }
  // The files of the cut keep the version of the cut, so a newer film never writes over an older cut.
  const shown = { ...parts[0], notes: parts.flatMap((part) => part.notes), text: parts.map((part) => part.text).join("\n"), also: parts.slice(1) };
  const gone = goneFacts(parts.flatMap((part) => part.gone ?? []));
  const isGone = gone.error !== undefined;
  const price = film.state === "first-clip" && !isGone && !p.bools.has("wait") ? await priceOf(deps, tools.path, "film", shown.view) : noPrice(shown.view);
  return tools.printShown(p, deps, { ...shown, view: price.view }, [namesLine(price.view), ...say, ...price.said], true, {
    ...gone, lines: [...gone.lines, ...(price.lines.length > 0 ? price.lines : filmLines(film, command(view)))], facts: { ...price.facts, ...gone.facts },
  });
}

/** `next` after step 10. It never films by itself: it answers the price of the film, or for a filmed swipe what comes after it. */
export async function nextAfterTen<D extends Deps>(p: Parsed, deps: D, tools: Tools<D>, res: ApiResponse<unknown>): Promise<FlowResult> {
  const status = await deps.get(tools.url("", tools.named(p)));
  if (!status.ok) return tools.refused(p, res);
  const { view } = status.data as { view: SwipeView };
  const { film } = view;
  const no = tools.refused(p, res);
  if (film) {
    const lines = filmLines(film, command(view));
    return p.bools.has("json") ? tools.answer(p, 1, [], { ...(JSON.parse(no.lines[0]) as object), swipe: view, go: lines }) : { ...no, lines: [...no.lines, ...lines] };
  }
  const price = await priceOf(deps, tools.path, "film", view);
  // An older server has no film. Any other refusal says why this plan has no price, and what the sheet lost.
  if (price.fault) return price.fault.status === 404 ? no : noFilm(p, tools, price.fault);
  if (price.lines.length === 0) return no;
  return tools.answer(p, 0, [namesLine(price.view), ...price.said, "Steps 1 to 10 are done. Nothing was spent now.", `Look at the plan on its sheet, and tell Claude what to change: ${commandOf("sheet", price.view)}`, ...price.lines], { swipe: price.view, ...price.facts });
}
