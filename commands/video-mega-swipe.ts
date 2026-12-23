/**
 * `exodus video mega-swipe`: a member swipes an ad with Claude Code, one step at a time. The steps, the money and the
 * versions are the server's (`convex/http/megaSwipe.ts`). This file checks the words of a command and waits for its own step.
 *
 * - A command that spends money runs in Claude Code only, and one yes covers steps 1 to 10.
 * - A price is only read (`/offer`). A paid command is never sent to learn one, and a paid command that is sent again
 *   answers what its own run did. So a stop prints the command that runs the step again.
 * - `change`, `redo` and `undo` name the version that was read. When it is an old one, nothing changes and the new one prints.
 * - Exit codes: 0 done, 1 refused or stopped, 2 still working.
 */
import { randomUUID } from "node:crypto";
import { getDashboardUrl, type ApiResponse } from "../lib/client.js";
import { openBrowser } from "../lib/device-login.js";
import { decodeFault, findFfmpeg, type Ffmpeg } from "../lib/ffmpeg.js";
import { brandOutputDir, resolveActiveBrand } from "../lib/layout.js";
import { readMemberText } from "../lib/member-file.js";
import type { FlowResult, VideoDeps } from "./video-job-deps.js";
import { one, type Parsed } from "./video-job-edit.js";
import { isRecord } from "./video-job-upload.js";
import { jobApiError } from "./video-job.js";
import { EDIT_FILE_FLAGS, pullEdit, uploadEdit } from "./video-mega-swipe-edit.js";
import { afterShown, FILM_FLAGS, filmOrEdit, filmStepLine, nextAfterTen, waitForFilm, type Tools } from "./video-mega-swipe-film.js";
import { linkAd, MEGA_SWIPE_PATH, sendFile, startTexts, wordsOf } from "./video-mega-swipe-input.js";
import { dataOf, saveStep, writeStep } from "./video-mega-swipe-save.js";
import { sheetAnswer, type OpenedSheet } from "./video-mega-swipe-sheet.js";
import {
  CHANGEABLE, COMMAND, canDo, choiceLines, commandOf, namesLine, offerLines, redoFlags, savePlan, shownLines, statusLines, stoppedLines, titleOf, wayOf, wayOnLines, wayWith, wentOnLines, workingLines,
  type After, type AfterStop, type Flags, type MegaQuote, type Room, type RunView, type Shown, type SwipeView, type WayOn,
} from "./video-mega-swipe-show.js";
import { MEGA_SWIPE_USAGE } from "./video-mega-swipe-usage.js";
import { inSwipeBrand, stepCheck, swipeWait, unconfirmed, type StepInput, type SwipeScope, type SwipeWait } from "./video-mega-swipe-wait.js";

export { MEGA_SWIPE_PATH, MEGA_SWIPE_USAGE };
export const CLAUDE_CODE_ONLY = "Swiping works in Claude Code only.";

const VERBS = ["start", "next", "status", "undo", "show", "change", "save", "redo", "sheet", "film", "edit", "pull", "upload"] as const;
type Verb = (typeof VERBS)[number];
const STEPS = ["breakdown", "strategy", "script", "script-check", "cast", "voice", "pictures", "shot-plan", "plan-check", "video-prompts", "film", "edit"];
/** The commands that work in Claude Code only: the start, each one that spends money, and the edit that Claude makes. */
const IN_CLAUDE_CODE: readonly Verb[] = ["start", "next", "redo", "film", "edit", "pull", "upload"];
const FLAGS: Readonly<Record<Verb, readonly string[]>> = {
  start: ["ad-link", "file", "draft", "product", "buyer", "mechanism", "cast", "exclude", "request"],
  next: ["quote", "request", "at"],
  status: ["request", "check", "brand", "workspace", "at"],
  undo: ["version"],
  show: ["version", "out"],
  save: ["version", "file", "request"],
  change: ["version", "voice", "picture", "field", "words", "words-file", "pick"],
  redo: ["version", "note", "note-file", "more", "look", "quote", "request", "at"],
  sheet: [],
  ...FILM_FLAGS, ...EDIT_FILE_FLAGS,
};

export type MegaSwipeDeps = Pick<VideoDeps, "get" | "post" | "readFile" | "readFileBytes" | "statFile" | "uploadBytes" | "downloadToFile" | "mkdirp" | "writeFile" | "sleep" | "now"> & SwipeScope & {
  env: Readonly<Record<string, string | undefined>>;
  /** The text of an ordinary file in the member's folder, for `@<file>`. */
  readText: (file: string) => string;
  outputDir: (slug?: string) => string;
  newId: () => string;
  dashboardUrl: () => string;
  openBrowser: (link: string) => boolean;
  findFfmpeg: () => Ffmpeg;
  decodeFault: (program: string, film: string) => string | null;
};

const bad = (line: string): FlowResult => ({ code: 1, lines: [line], usage: true });

function parse(verb: Verb, args: readonly string[]): Parsed | string {
  const parsed: Parsed = { positional: [], flags: new Map(), bools: new Set() };
  for (let i = 0; i < args.length; i++) {
    const [name, inline] = args[i].slice(2).split(/=(.*)/s, 2);
    if (!args[i].startsWith("--")) parsed.positional.push(args[i]);
    else if (args[i] === "--json" || (args[i] === "--wait" && verb === "status") || (args[i] === "--no-browser" && verb === "sheet") || (args[i] === "--all" && verb === "film")) parsed.bools.add(name);
    else if (name !== "swipe" && !FLAGS[verb].includes(name)) return `${COMMAND} ${verb} does not take --${name}.`;
    else {
      const raw = inline ?? args[++i];
      const value = name === "draft" ? raw?.trim() : raw;
      if (!value || (inline === undefined && value.startsWith("--"))) return `--${name} needs a value.`;
      parsed.flags.set(name, [...(parsed.flags.get(name) ?? []), value]);
    }
  }
  const most = ["show", "change", "save", "redo", "undo"].includes(verb) ? 1 : 0;
  return parsed.positional.length > most ? `${COMMAND} ${verb} does not take "${parsed.positional[most]}".` : parsed;
}

interface Answer { view: SwipeView; quote?: MegaQuote | null; why?: string | null; room?: Room | null; run?: RunView | null }

/** `exodus video mega-swipe <verb> ...`: `args` are the words after `mega-swipe`. */
export async function megaSwipeCommand(args: readonly string[], deps: MegaSwipeDeps, localBrand?: string): Promise<FlowResult> {
  const verb = VERBS.find((one) => one === args[0]);
  if (!verb) return bad(`${COMMAND} takes one of: ${VERBS.join(", ")}.`);
  if (IN_CLAUDE_CODE.includes(verb) && deps.env.CLAUDECODE !== "1") return { code: 1, lines: [args.includes("--json") ? JSON.stringify({ ok: false, error: CLAUDE_CODE_ONLY }) : CLAUDE_CODE_ONLY] };
  const p = parse(verb, args.slice(1));
  if (typeof p === "string") return bad(p);
  if (!!one(p, "brand") !== !!one(p, "workspace")) return bad("Use the complete status command, including its brand and workspace.");
  if (one(p, "brand") || (localBrand !== undefined && (IN_CLAUDE_CODE.includes(verb) || p.bools.has("wait")))) {
    deps = inSwipeBrand(deps, localBrand ?? "", p);
  }
  if (verb === "sheet") return sheet(p, deps);
  if (verb === "pull") return pullEdit(p, deps, tools);
  if (verb === "upload") return uploadEdit(p, deps, tools);
  if (verb === "film" || verb === "edit") return filmOrEdit(verb, p, deps, tools);
  const instead = verb === "undo" || verb === "change" || verb === "save" || verb === "redo" ? filmStepLine(p) : null;
  if (instead) return refuse(p, instead);
  const [step] = p.positional;
  const version = one(p, "version");
  if (verb === "undo" && step === undefined && version === undefined) return whatUndoes(p, deps);
  if (["show", "change", "save", "redo", "undo"].includes(verb)) {
    const steps = verb === "change" ? CHANGEABLE : STEPS;
    if (!step || !steps.includes(step)) return bad(`${COMMAND} ${verb} needs a step: ${steps.join(", ")}.`);
  }
  if (version !== undefined && !/^[1-9]\d{0,5}$/.test(version)) return bad("--version is the number of a version, such as 2.");
  if (["change", "save", "redo", "undo"].includes(verb) && !version) return bad(`${COMMAND} ${verb} needs --version <n>: the version that you read.`);

  if (verb === "start") return start(p, deps);
  if (verb === "next") return paid(p, deps, "next", {}, []);
  if (verb === "status") return status(p, deps);
  if (verb === "undo") return undo(p, deps, step, Number(version));
  if (verb === "show") return show(p, deps, step, version);
  if (verb === "change") return change(p, deps, step, Number(version));
  if (verb === "save") return saveStep(p, deps, tools, step, Number(version));
  const note = wordsOf(p, "note", deps.readText);
  if ("fault" in note) return bad(note.fault);
  const [person, look] = [one(p, "more"), one(p, "look")];
  if (look !== undefined && (!person || !["normal", "exaggerated"].includes(look))) return bad("--look is normal or exaggerated, and it goes with --more <person>.");
  if (person && (step !== "pictures" || note.words)) return bad("--more goes with redo pictures and without a note.");
  const more = person ? { person, look: look ?? "normal" } : null;
  const wanted = { version: Number(version), note: note.words || null, more };
  return paid(p, deps, `redo ${step}`, { step, version: wanted.version, ...(wanted.note ? { note: wanted.note } : {}), ...(more ? { more } : {}) }, redoFlags(wanted));
}

const isJson = (p: Parsed): boolean => p.bools.has("json");
const named = (p: Parsed): { swipeId?: string } => (one(p, "swipe") ? { swipeId: one(p, "swipe") } : {});

/** The answer as words, or the same facts as one JSON line. */
const answer = (p: Parsed, code: number, lines: string[], facts: object): FlowResult =>
  ({ code, lines: isJson(p) ? [JSON.stringify({ ok: code === 0, ...facts })] : lines });

function refuse(p: Parsed, line: string, status?: number): FlowResult {
  return { code: 1, lines: isJson(p) ? [JSON.stringify({ ok: false, ...(status ? { status } : {}), error: line })] : [line] };
}
const refused = (p: Parsed, res: ApiResponse<unknown>): FlowResult => refuse(p, jobApiError(res, COMMAND), res.status);

function disconnected(p: Parsed, wait: SwipeWait, result?: "absent" | null): FlowResult {
  const { lines, facts } = result === "absent" ? wait.notStarted() : unconfirmed(wait.command());
  return answer(p, result === "absent" ? 1 : 2, lines, facts);
}

const codeOf = (res: ApiResponse<unknown>): unknown => (isRecord(res.data) && isRecord(res.data.error) ? res.data.error.code : undefined);

const url = (path: string, query: Record<string, string | number | undefined>): string => {
  const words = Object.entries(query).flatMap(([name, value]) => (value === undefined ? [] : [`${name}=${encodeURIComponent(value)}`]));
  return `${MEGA_SWIPE_PATH}${path}${words.length > 0 ? `?${words.join("&")}` : ""}`;
};

// ── Start ────────────────────────────────────────────────────────────────────────────────────────────────────────────

async function start(p: Parsed, deps: MegaSwipeDeps): Promise<FlowResult> {
  const [link, file, draft, product] = ["ad-link", "file", "draft", "product"].map((name) => one(p, name));
  if ([link, file, draft].filter((given) => given !== undefined).length !== 1) return bad(`${COMMAND} start needs one of --ad-link, --file or --draft.`);
  let body: { draftId: string } | { requestId: string; productId: string; ad: object };
  if (draft === undefined) {
    if (!product) return bad(`${COMMAND} start needs --product <productId>. List yours with: exodus video products`);
    const words = startTexts(p, deps.readText);
    if ("fault" in words) return bad(words.fault);
    const ad = link === undefined ? await sendFile(file, deps) : linkAd(link);
    if ("fault" in ad) return ad.usage ? bad(ad.fault) : refuse(p, ad.fault);
    body = { requestId: one(p, "request") ?? deps.newId(), productId: product, ad, ...words };
  } else body = { draftId: draft };
  const check = "draftId" in body ? { swipeId: body.draftId } : { requestId: body.requestId };
  const wait = swipeWait(deps, { ...check, check: "start" });
  const res = await wait.start(`${MEGA_SWIPE_PATH}/start`, body);
  if (!res || res === "absent") return disconnected(p, wait, res);
  if (!res.ok) return refused(p, res);
  return started(p, deps, wait, res);
}

function started(p: Parsed, deps: MegaSwipeDeps, wait: SwipeWait, res: ApiResponse<unknown>): FlowResult | Promise<FlowResult> {
  const { view, quote } = res.data as { view: SwipeView; quote: MegaQuote };
  // A draft that was opened before can be past its first yes. Only the status knows how that one goes on.
  if (view.spent) return status({ ...p, flags: new Map([["swipe", [view.swipeId]]]) }, deps, wait);
  const { lines, facts } = offerLines(view, quote, one(p, "request") ?? deps.newId(), "next", []);
  const page = `${deps.dashboardUrl().replace(/\/+$/, "")}/swipe/${view.swipeId}`;
  return answer(p, 0, [`${namesLine(view)} is ready to start.`, `Give the member this link before you ask about the price. Each step shows there as it is made: ${page}`, ...lines], { swipe: view, page, ...facts });
}

// ── A step that is paid for ──────────────────────────────────────────────────────────────────────────────────────────

async function paid(p: Parsed, deps: MegaSwipeDeps, verb: string, more: StepInput, flags: Flags): Promise<FlowResult> {
  const quoteId = one(p, "quote");
  const original = one(p, "request");
  if (quoteId !== undefined && !original) return bad("--quote goes with --request: run the exact command that the price came with.");
  const requestId = original ?? deps.newId();
  const at = one(p, "at");
  const wait = swipeWait(deps, { ...named(p), requestId, check: stepCheck(more), at, fresh: !original && !at, step: more.step });
  // Only the free start's own request can use 0. A fresh command replaces it with its snapshot before sending.
  const body = { ...named(p), ...more, requestId, at: at ?? "0", ...(quoteId ? { quoteId } : {}) };
  const res = await wait.start(`${MEGA_SWIPE_PATH}/${verb.split(" ")[0]}`, body);
  if (!res || res === "absent") return disconnected(p, wait, res);
  if (!res.ok && verb === "next" && ["PREPARED", "FILMED"].includes(String(codeOf(res)))) return nextAfterTen(p, deps, tools, res);
  if (!res.ok) return codeOf(res) === "OLD_VERSION" ? oldVersion(p, deps, res) : refused(p, res);
  const first = res.data as Answer;
  if (first.quote) {
    const { view, quote, why, room } = first;
    const { lines, facts } = offerLines(view, quote, requestId, verb, flags);
    return answer(p, 0, [namesLine(view), ...(why ? [why] : []), ...lines], { swipe: view, ...(why ? { why, room } : {}), ...facts });
  }
  return waitForRun(p, deps, wait, first, requestId);
}

async function waitForRun(p: Parsed, deps: MegaSwipeDeps, wait: SwipeWait, first: Answer, requestId: string): Promise<FlowResult> {
  const now = await wait.poll(first, url("", { swipeId: first.view.swipeId, requestId }), (answer) => answer.run?.state === "running");
  if ("fault" in now) return refused(p, now.fault);
  const { view, run } = now;
  if (!run) return seen(p, deps, view);
  if (run.state === "running") return working(p, view, wait.command(view.swipeId));
  return run.state === "failed" ? stopped(p, deps, view, { ...run, say: run.say ?? "This step stopped." }, run.waits) : made(p, deps, view, run.step, run.version, { say: run.say, waits: run.waits });
}

const working = (p: Parsed, view: SwipeView, command: string): FlowResult =>
  answer(p, 2, [namesLine(view), ...workingLines(view, command)], { swipe: view, working: true, command });

/** What a step made. `say` is what is missing in it, and then the way to go on prints too. */
async function made(p: Parsed, deps: MegaSwipeDeps, view: SwipeView, step: string, version: number | null, { say, waits = true }: { say?: string | null; waits?: boolean } = {}): Promise<FlowResult> {
  const way = say ? (waits ? (view.stopped?.final ? choiceLines(view, step, say) : wayOf(view, await wayOn(deps, view))) : wentOnLines(view)) : null;
  return printStep(p, deps, view, step, version, say && way ? { error: say, lines: [say, ...way.lines], facts: way.facts, way } : null);
}

async function printStep(p: Parsed, deps: MegaSwipeDeps, view: SwipeView, step: string, version: number | null, after: After | null): Promise<FlowResult> {
  const res = await deps.get(url("/show", { swipeId: view.swipeId, step, version: version ?? undefined }));
  // A step with no words of its own yet still says that it is done.
  if (!res.ok) return codeOf(res) === "NO_SHOW" ? seen(p, deps, view) : refused(p, res);
  return printShown(p, deps, res.data as Shown & Answer, [namesLine(view)], false, after);
}

/**
 * The one sentence that says why a step stopped, and the exact next command: the one that stopped only answers its own run
 * when it is sent again. `waits` is false for a stop that the swipe is past already.
 */
async function stopped(p: Parsed, deps: MegaSwipeDeps, view: SwipeView, { step, say, room }: { step: string; say: string; room: Room | null }, waits = true): Promise<FlowResult> {
  const next = waits ? wayOf(view, await wayOn(deps, view)) : wentOnLines(view);
  return answer(p, 1, [...stoppedLines(view, step, say), ...next.lines], { swipe: view, step, error: say, ...(room ? { room } : {}), ...next.facts });
}

/** How to go on after the stop of a swipe, or null when that could not be read. This only reads: it can never start a run. */
async function wayOn(deps: MegaSwipeDeps, view: SwipeView): Promise<AfterStop | null> {
  if (!view.stopped || view.stopped.final) return null;
  const res = await deps.get(url("/offer", { swipeId: view.swipeId, step: view.stopped.step }));
  if (!res.ok) return codeOf(res) === "NOT_WAITING" ? wentOnLines(view) : null;
  return wayOnLines(view, view.stopped.step, res.data as WayOn, deps.newId());
}

// ── Free commands ────────────────────────────────────────────────────────────────────────────────────────────────────

async function status(p: Parsed, deps: MegaSwipeDeps, previous?: SwipeWait): Promise<FlowResult> {
  const [requestId, check] = [one(p, "request"), one(p, "check")];
  const draft = check === "start" && one(p, "swipe");
  if (!!requestId !== (!!check && !draft)) return bad("Use the complete status command, including its request and check.");
  const watch = previous ?? swipeWait(deps, { ...named(p), requestId, check, at: one(p, "at") });
  const res = check ? await watch.check() : await watch.read(url("", named(p)));
  if (!res || res === "absent") return disconnected(p, watch, res);
  if (!res.ok) return refused(p, res);
  if (check === "start") return started(p, deps, watch, res);
  const first = res.data as Answer;
  const wait = p.bools.has("wait");
  if (wait && requestId && first.run) return waitForRun(p, deps, watch, first, requestId);
  if (wait && first.view.film) return waitForFilm(p, deps, tools, first.view, "film", watch);
  const now = wait ? await watch.poll(first, url("", { swipeId: first.view.swipeId }), (answer) => !!answer.view.running) : first;
  if ("fault" in now) return refused(p, now.fault);
  const { view } = now;
  if (wait && view.running) return working(p, view, watch.command(view.swipeId));
  const open = view.stopped && view.steps.find(({ id }) => id === view.stopped?.step)?.state === "open";
  if (wait && view.stopped) return open ? made(p, deps, view, view.stopped.step, null, view.stopped) : stopped(p, deps, view, view.stopped);
  if (first.view.running && !view.running) return made(p, deps, view, first.view.running.step, null);
  return seen(p, deps, view);
}

/** Where a swipe is, and the one command that goes on from there. */
async function seen(p: Parsed, deps: MegaSwipeDeps, view: SwipeView): Promise<FlowResult> {
  const next = await wayOn(deps, view);
  return answer(p, 0, statusLines(view, next), { swipe: view, ...wayOf(view, next).facts });
}

/** `undo` alone: which version goes, and the command that names it. So an undo that is sent twice goes back once. */
async function whatUndoes(p: Parsed, deps: MegaSwipeDeps): Promise<FlowResult> {
  const res = await deps.get(url("", named(p)));
  if (!res.ok) return refused(p, res);
  const { view } = res.data as Answer;
  if (view.filmed) return refuse(p, `Nothing was spent. ${view.filmed}`);
  if (view.running) return refuse(p, "A step is still being made. Wait until it is done.");
  if (!view.undo) return refuse(p, "There is nothing to undo: every step is at its first version.");
  const { step, version } = view.undo;
  const command = commandOf(`undo ${step}`, view, [["version", version]]);
  return answer(p, 0, [namesLine(view), `Undo takes back ${titleOf(view, step)}, version ${version}. Nothing changed yet. Run exactly this command:`, command], { swipe: view, undo: view.undo, command });
}

async function undo(p: Parsed, deps: MegaSwipeDeps, step: string, version: number): Promise<FlowResult> {
  const res = await deps.post(`${MEGA_SWIPE_PATH}/undo`, { ...named(p), step, version });
  if (!res.ok) return codeOf(res) === "OLD_VERSION" ? oldVersion(p, deps, res) : refused(p, res);
  const back = res.data as Answer & { step: string; version: number };
  const { view } = back;
  return answer(p, 0, [`${titleOf(view, back.step)} is back at version ${back.version}.`, ...statusLines(view)], { swipe: view, step: back.step, version: back.version, ...wayOf(view).facts });
}

async function show(p: Parsed, deps: MegaSwipeDeps, step: string, version: string | undefined): Promise<FlowResult> {
  const res = await deps.get(url("/show", { ...named(p), step, version }));
  if (!res.ok) return refused(p, res);
  const shown = res.data as Shown & Answer;
  const out = one(p, "out");
  if (out !== undefined) return writeStep(p, deps, tools, shown.view, shown, out);
  return printShown(p, deps, shown, [namesLine(shown.view)], true, afterShown(shown));
}

async function sheet(p: Parsed, deps: MegaSwipeDeps): Promise<FlowResult> {
  const res = await deps.post(`${MEGA_SWIPE_PATH}/sheet`, named(p));
  if (!res.ok) return refused(p, res);
  const opened = res.data as OpenedSheet;
  const way = wayOf(opened.view, await wayOn(deps, opened.view));
  const { code, lines, facts } = sheetAnswer(opened, way, { dashboardUrl: deps.dashboardUrl(), open: p.bools.has("no-browser") ? null : deps.openBrowser }, deps.newId);
  return answer(p, code, lines, facts);
}

async function change(p: Parsed, deps: MegaSwipeDeps, step: string, version: number): Promise<FlowResult> {
  const [field, pick] = [one(p, "field"), one(p, "pick")];
  const given = wordsOf(p, "words", deps.readText);
  if ("fault" in given) return bad(given.fault);
  const row = step === "voice" ? "voice" : "picture";
  const id = one(p, row);
  if (!id || !pick === !given.words || (pick && field)) return bad(`${COMMAND} change ${step} needs --${row} <id>, and then --pick, or the new words in --words or --words-file.`);
  const wanted = { [row]: id, ...(field ? { field } : {}), ...(pick ? { pick } : { words: given.words }) };
  const res = await deps.post(`${MEGA_SWIPE_PATH}/change`, { ...named(p), requestId: deps.newId(), step, version, change: wanted });
  if (!res.ok) return codeOf(res) === "OLD_VERSION" ? oldVersion(p, deps, res) : refused(p, res);
  const { view, version: now } = res.data as Answer & { version: number };
  return printStep(p, deps, view, step, now, null);
}

/** Nothing changed: the member read an old version. The one in use prints, so that the next command can name it. */
async function oldVersion(p: Parsed, deps: MegaSwipeDeps, res: ApiResponse<unknown>): Promise<FlowResult> {
  const line = jobApiError(res, COMMAND);
  const now = await deps.get(url("/show", { ...named(p), step: p.positional[0] }));
  if (!now.ok) return refuse(p, line, res.status);
  return printShown(p, deps, now.data as Shown & Answer, [line], true, { error: line, lines: [], facts: {} });
}

/** Saves the files of a version, then prints it. A long text goes to a file too. */
async function printShown(p: Parsed, deps: MegaSwipeDeps, { view, ...shown }: Shown & Answer, before: string[], allNotes: boolean, after: After | null): Promise<FlowResult> {
  const plan = savePlan(deps.outputDir(deps.brand?.activeBrandOverride), view, shown);
  const saved: string[] = [];
  for (const folder of plan.folders) deps.mkdirp(folder);
  for (const { url: from, to } of plan.files) {
    try {
      await deps.downloadToFile(from, to);
      saved.push(to);
    } catch {
      return refuse(p, "A file of this step could not be saved. Run the same show command again.");
    }
  }
  if (plan.text) {
    deps.writeFile(plan.text, shown.text);
    saved.push(plan.text);
  }
  const words = plan.text ? { ...shown, text: "" } : shown;
  const { step, version, inUse, madeBy, note, notes, text, missing } = words;
  const way = after?.way ?? null;
  return answer(p, after?.error ? 1 : 0, [...before, ...shownLines(view, words, saved, allNotes, way), ...(after?.lines ?? [])], {
    ...(after?.error ? { error: after.error } : {}), swipe: view, step, version, inUse, madeBy, note, notes, text, result: dataOf(shown), files: saved, missing, can: canDo(view, words, way ?? wayOf(view)),
    ...(way ? {} : wayWith(view, words).facts), ...after?.facts,
  });
}
const tools: Tools<MegaSwipeDeps> = { path: MEGA_SWIPE_PATH, bad, answer, refused, disconnected, url, named, printShown };

// ── The command line ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Runs `exodus video mega-swipe ...`; `args` start at "mega-swipe". */
export async function runMegaSwipeCommand(args: readonly string[], deps: Omit<MegaSwipeDeps, "env" | "readText" | "outputDir" | "newId" | "dashboardUrl" | "openBrowser" | "findFfmpeg" | "decodeFault">): Promise<void> {
  const local = resolveActiveBrand().slug ?? "";
  const mine = {
    env: process.env, readText: (file: string) => readMemberText(file), outputDir: (slug = local) => brandOutputDir({ slug }), newId: () => `cli-${randomUUID()}`,
    dashboardUrl: getDashboardUrl, openBrowser: (link: string) => openBrowser(link), findFfmpeg: () => findFfmpeg(), decodeFault,
  };
  const result = await megaSwipeCommand(args.slice(1), {
    ...deps, ...mine,
    get: (path, opts) => deps.get(path, { activeBrandOverride: local, ...opts }),
    post: (path, body, opts) => deps.post(path, body, { activeBrandOverride: local, ...opts }),
  }, local);
  const json = args.includes("--json");
  if (result.usage) {
    if (json) console.log(JSON.stringify({ ok: false, error: result.lines[0] ?? "" }));
    else console.error(`Error: ${result.lines[0] ?? ""}`);
    process.exit(1);
  }
  const write = result.code === 1 && !json ? console.error : console.log;
  for (const line of result.lines) write(line);
  if (result.code !== 0) process.exit(result.code);
}
