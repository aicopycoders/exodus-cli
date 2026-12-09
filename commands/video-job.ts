/**
 * `exodus video job <verb>`: the new video engine's commands (copy-coders ENGINE-PLAN.md 11; Q98, CLI only; Q110 C4,
 * shown in `exodus video --help` and in the exodus-video skill). Each verb is one route of convex/http/videoJobs.ts.
 * Admins only: the server's hidden feature flag "video-engine" answers any other key as a backend without the route,
 * and this file says so (`missingRouteLine`).
 *
 * A paid press is two commands (Q109 B14): without --quote the command prints the "at most" price and a quote id; the
 * same command with --quote <id> presses. The cancel is two commands the same way, with --confirm <id>: every cancel
 * deletes the job's work for good, and a done job's film with it. A press sends a request id (--request, or a new one,
 * printed), so the same press sent again is one press. The server prices every press; this file prints what it gets
 * and never holds or prints a prompt (ruling Q95). A format start may send its own choices (--choices-file, COP-583);
 * the server says what the format sets, and refuses a locked choice in its own sentence (LOCKED_CHOICE). The answer's
 * types are copied from convex/lib/videoJobs/view.ts, as video-checks.ts does: this package ships on its own schedule.
 */
import { randomUUID } from "node:crypto";
import type { ApiResponse } from "../lib/client.js";
import { consoleDot } from "../lib/console-dot.js";
import { formatApiError } from "../lib/format.js";
import { missingRouteLine } from "../lib/route-support.js";
import { adLinkDeps, adLinkOf, adLinkRef, shellWord, swipeFileFault, type AdLinkDeps } from "./video-job-ad.js";
import { jobLines, jobListLines, type JobListRow, type JobView } from "./video-job-lines.js";
import type { FlowResult, VideoDeps } from "./video.js";

export const JOB_PATH = "/api/v2/video/job";

/** The lines `exodus video --help` shows in its Usage block (video.ts helpText), and `exodus video job --help`. */
export const JOB_USAGE = `  exodus video job prep --name "<name>" --product <productId> (--format <slug> [--choices-file <choices.json>] [--lines-file <lines.json>] | --ad-link <url> [--make-breakdown] | --ad-library <id> | --upload <ref>) [--swipe-file <choices.json>] [--one-shot] [--notes "..."] [--quote <id>] [--json]
    The new video engine. "Prep it" ("Swipe it" from their ad): without --quote it prints the most it can cost, what the format sets, and a quote id; the same command with --quote <id> presses it. --choices-file gives a format start's style, actor, authority, closeness or place (a locked one cannot change), and may give the script's language and audience. --ad-link takes their ad's link: its breakdown in this brand is used, and waited for while it is read (free); with none, --make-breakdown breaks it down first (a few minutes), then quotes. --lines-file gives a song's own lines (only a song takes them), as:
    {"lines": [
      {"speaker": "SINGER", "text": "My dog sleeps all night now"}
    ]}
  exodus video job get [<jobId>] [--json]
    Your jobs on this brand, or one job: its sheet with where each value came from, its presses and prices, its steps, notes and film.
  exodus video job edit <jobId> --version <n> [--captions on|off] [--music on|off] [--speed <x>] [--pauses keep|trim|light|medium|hard] [--ending end-card|none] [--notes "..." | --clear-notes] [--face <castId>=<faceId>] [--voice <castId>=<voiceId>] [--script-file <script.json>] [--json]
    A new version of the sheet. Edit settings mark nothing; --voice takes an offered id (v1 to v6); any other edit puts the plan out of date until redo --plan.
  exodus video job shoot <jobId> --version <n> [--first-take] [--quote <id>] [--request <id>] [--json]
    "Shoot it": a quote, then --quote <id>. --first-take films the first shot alone. A press prints its request id; sent again with --request <id>, it is one press.
  exodus video job cancel <jobId> [--confirm <id>] [--json]
    Deletes the job's work for good, a done job's film too. Without --confirm it says what goes and prints the confirm id.
  exodus video job redo <jobId> (--shots <id,id> | --step <prep step> | --plan | --cut-without | --check-again) [--quote <id>] [--json]
    Shots again, a prep step again, "Update the plan", or the cut without a missing shot: a quote, then --quote <id>. --check-again is free and presses at once.
  exodus video job recut <jobId> [--quote <id>] [--json]
    The kept takes cut again with the newest edit settings: a quote, then --quote <id>.`;

export const JOB_VERBS = ["prep", "get", "edit", "shoot", "cancel", "redo", "recut"] as const;
type Verb = (typeof JOB_VERBS)[number];
const isVerb = (word: string | undefined): word is Verb => word !== undefined && (JOB_VERBS as readonly string[]).includes(word);

const PREP_STEPS = ["study-ad", "write", "record-voice", "plan-shots", "cast-and-locations", "direct"];
const BOOLEAN_FLAGS = new Set(["json", "one-shot", "plan", "first-take", "cut-without", "check-again", "clear-notes", "make-breakdown"]);

/** What the commands use: the routes, the files, and for --ad-link's wait (COP-611) a clock and two printers. */
export type JobDeps = Pick<VideoDeps, "get" | "post" | "readFile"> & Partial<Pick<AdLinkDeps, "sleep" | "now" | "say" | "onStop">>;

interface Parsed {
  positional: string[];
  flags: Map<string, string[]>;
  bools: Set<string>;
}

/** `--name value`, `--name=value`; a flag given twice keeps both; the flags in BOOLEAN_FLAGS take no value. */
export function parseJobArgs(args: readonly string[]): Parsed | string {
  const parsed: Parsed = { positional: [], flags: new Map(), bools: new Set() };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith("--")) {
      parsed.positional.push(arg);
      continue;
    }
    const [name, inline] = arg.slice(2).split(/=(.*)/s, 2);
    if (BOOLEAN_FLAGS.has(name)) {
      if (inline !== undefined) return `--${name} takes no value.`;
      parsed.bools.add(name);
      continue;
    }
    const value = inline ?? args[++i];
    if (value === undefined || (inline === undefined && value.startsWith("--"))) return `--${name} needs a value.`;
    parsed.flags.set(name, [...(parsed.flags.get(name) ?? []), value]);
  }
  return parsed;
}

const one = (p: Parsed, name: string): string | undefined => p.flags.get(name)?.at(-1);
const usageResult = (line: string): FlowResult => ({ code: 1, lines: [line], usage: true });
const money = (cents: number): string => `$${(cents / 100).toFixed(2)}`;

/** The server's own sentence for a refused call, or the backend-not-updated line for a route it does not have. */
export function jobApiError(res: ApiResponse<unknown>): string {
  const behind = missingRouteLine(res, "exodus video job");
  if (behind) return behind;
  const err = (res.data as { error?: { message?: unknown } } | null)?.error;
  return typeof err?.message === "string" ? err.message : formatApiError(res);
}

interface Quote {
  kind: string;
  line: string;
  maxCents: number;
  fake: boolean;
  /** "Prep it" only: what the format sets, each locked or yours to change (COP-583). */
  formatSets?: string[];
  quoteId: string;
}

interface Answer {
  job?: JobView;
  jobs?: JobListRow[];
  quote?: Quote;
  pressed?: { pressId: string; maxCents: number; again: boolean };
  cancel?: { state: string; film: boolean; cancelled: boolean; confirmId: string };
  cancelled?: { deleted: boolean; again: boolean };
  checkedAgain?: { to: string; closed: number };
  versionNumber?: number;
}

/** The lines of an answer. `again` is the command to run with the quote's or the confirm's id. */
function answerLines(body: Answer, again: (flag: string, id: string) => string, requestId?: string): string[] {
  const lines: string[] = [];
  if (body.quote) {
    lines.push(`${consoleDot(body.quote.line)}.${body.quote.fake ? " This price is fake: no real call is paid." : ""}`);
    if (body.quote.formatSets && body.quote.formatSets.length > 0) lines.push("The format sets:", ...body.quote.formatSets.map((line) => `  ${line}`));
    lines.push(`To press it: ${again("--quote", body.quote.quoteId)}`);
    return lines;
  }
  if (body.cancel) {
    if (body.cancel.cancelled) lines.push("The job is cancelled already. Confirming changes nothing.");
    else if (body.cancel.film) lines.push("Cancelling deletes this job's film for good, with its versions and pictures. Only the money rows stay.");
    else lines.push("Cancelling stops the job and deletes its work for good, its versions and pictures. Only the money rows stay.");
    lines.push(`To confirm: ${again("--confirm", body.cancel.confirmId)}`);
    return lines;
  }
  if (body.cancelled) {
    lines.push(body.cancelled.again ? "The job was cancelled before. Nothing new happened." : "The job is cancelled.");
    lines.push(body.cancelled.deleted ? "Its work is deleted for good." : "Its work is deleted once its open paid calls end.");
    return lines;
  }
  if (body.jobs) return jobListLines(body.jobs);
  if (body.pressed) {
    lines.push(body.pressed.again ? "The server already had this press. Nothing new was started." : `Pressed: at most ${money(body.pressed.maxCents)}.`);
  }
  if (body.checkedAgain) lines.push(`Checked again: the job went back to ${body.checkedAgain.to}; ${body.checkedAgain.closed} lost call(s) count at their hold.`);
  if (body.versionNumber !== undefined) lines.push(`Saved as version ${body.versionNumber}.`);
  if (body.job) lines.push(...jobLines(body.job));
  if (requestId && body.pressed) lines.push(`Request id: ${requestId}. Sent again with --request ${requestId}, it is one press.`);
  return lines;
}

async function answer(res: ApiResponse<unknown>, json: boolean, again: (flag: string, id: string) => string, requestId?: string): Promise<FlowResult> {
  if (!res.ok) {
    const line = jobApiError(res);
    return { code: 1, lines: json ? [JSON.stringify({ ok: false, status: res.status, error: line })] : [line] };
  }
  const body = (res.data ?? {}) as Answer;
  if (json) return { code: 0, lines: [JSON.stringify({ ok: true, ...body, ...(requestId && body.pressed ? { requestId } : {}) })] };
  const lines = answerLines(body, again, requestId);
  if (lines.length === 0) return { code: 1, lines: ["The server's answer was empty. Try again in a minute."] };
  return { code: 0, lines };
}

/** The command line as typed, with `flag id` added: the second of the two commands. */
function againLine(args: readonly string[]): (flag: string, id: string) => string {
  // --make-breakdown goes with the first command only: the press with --quote refuses it (landing fix).
  const kept = args.filter((arg) => arg !== "--json" && arg !== "--make-breakdown");
  return (flag, id) => ["exodus video job", ...kept.map(shellWord), flag, id].join(" ");
}

/** A paid press's body part: nothing (the quote), or the quote's id with a request id. */
function pressPart(p: Parsed, newId: () => string): { body: Record<string, string>; requestId?: string } {
  const quoteId = one(p, "quote");
  if (!quoteId) return { body: {} };
  const requestId = one(p, "request") ?? newId();
  return { body: { quoteId, requestId }, requestId };
}

/** A JSON file the command sends as it is; the server reads it with its own schema. */
function jsonFile(p: Parsed, name: string, readFile: (path: string) => string): { value: unknown } | string | undefined {
  const path = one(p, name);
  if (!path) return undefined;
  try {
    return { value: JSON.parse(readFile(path)) as unknown };
  } catch (err) {
    return `--${name} could not be read as JSON: ${err instanceof Error ? err.message : String(err)}`;
  }
}

const LINES_SHAPE = 'a song\'s lines are {"lines":[{"speaker":"SINGER","text":"..."}]}, 1 to 60 lines of at most 300 characters';
const isLine = (line: unknown): boolean => {
  const { speaker, text } = (typeof line === "object" && line !== null ? line : {}) as { speaker?: unknown; text?: unknown };
  return typeof speaker === "string" && speaker.trim().length > 0 && speaker.length <= 60 && typeof text === "string" && text.trim().length > 0 && text.length <= 300;
};

/** COP-611: a song's lines, from --lines-file or the choices file's `script` (not both), checked before anything is sent. */
function scriptOf(p: Parsed, choices: unknown, readFile: (path: string) => string): { lines?: unknown; formatChoices?: unknown } | string {
  const file = jsonFile(p, "lines-file", readFile);
  if (typeof file === "string") return file;
  const inChoices = typeof choices === "object" && choices !== null && "script" in choices ? (choices as { script: unknown }).script : undefined;
  if (file && inChoices !== undefined) return "Your lines are both in --lines-file and in the choices file's script: keep one.";
  const rest = inChoices === undefined ? choices : Object.fromEntries(Object.entries(choices as object).filter(([key]) => key !== "script"));
  const formatChoices = rest && Object.keys(rest).length === 0 ? undefined : rest;
  const lines = file ? file.value : inChoices;
  if (lines === undefined) return { formatChoices };
  const list = typeof lines === "object" && lines !== null ? (lines as { lines?: unknown }).lines : undefined;
  if (!Array.isArray(list) || list.length < 1 || list.length > 60 || !list.every(isLine)) return `${file ? "--lines-file" : "The choices file's script"} does not read: ${LINES_SHAPE}.`;
  return { lines, formatChoices };
}

function startOf(p: Parsed, readFile: (path: string) => string): Record<string, unknown> | string {
  const ads = (["ad-link", "ad-library", "upload"] as const).filter((name) => p.flags.has(name));
  const format = one(p, "format");
  // One start: a format beside their ad is a later item (the main session, Dec 6: U4).
  if (ads.length + (format ? 1 : 0) !== 1) return "video job prep needs one of --format <slug>, --ad-link <url>, --ad-library <id>, --upload <ref>.";
  const notes = one(p, "notes");
  const picks = notes ? { notes } : {};
  if (format) {
    const choices = jsonFile(p, "choices-file", readFile);
    if (typeof choices === "string") return choices;
    const script = scriptOf(p, choices?.value, readFile);
    if (typeof script === "string") return script;
    const formatChoices = choices && script.formatChoices;
    return { start: { from: "format" }, format: { id: format }, ...(formatChoices ? { formatChoices } : {}), ...(script.lines ? { script: script.lines } : {}), picks };
  }
  if (p.flags.has("choices-file")) return "--choices-file is for a format start: a swipe's choices go in its --swipe-file.";
  if (p.flags.has("lines-file")) return "--lines-file is for a song's format start: a swipe takes no lines of yours.";
  const source = ads[0] === "ad-link" ? "link" : ads[0];
  const swipeFile = one(p, "swipe-file");
  if (!swipeFile) return "A swipe needs its choices: --swipe-file <choices.json> (audience, mechanism, closeness, and actor, style, authority if picked).";
  let swipe: unknown;
  try {
    swipe = JSON.parse(readFile(swipeFile));
  } catch (err) {
    return `--swipe-file could not be read as JSON: ${err instanceof Error ? err.message : String(err)}`;
  }
  return swipeFileFault(swipe) ?? { start: { from: "ad", source, ref: one(p, ads[0]) }, swipe, picks };
}

/** How the edit treats the pauses inside a take, by today's cut's names (the engine's `EDIT_PAUSES`, copied: the CLI ships on its own). */
const EDIT_PAUSES: readonly string[] = ["keep", "trim", "light", "medium", "hard"];

function onOff(p: Parsed, name: string): boolean | undefined | string {
  const value = one(p, name);
  if (value === undefined) return undefined;
  return value === "on" || value === "off" ? value === "on" : `--${name} takes on or off.`;
}

/** `--face <castId>=<faceId>` and `--voice <castId>=<voiceId>`: the pairs, or a usage line. */
function pairs(p: Parsed, name: string, right: string): Array<[string, string]> | string {
  const out: Array<[string, string]> = [];
  for (const flag of p.flags.get(name) ?? []) {
    const [castId, value] = flag.split("=", 2);
    if (!castId || !value) return `--${name} takes <castId>=<${right}>.`;
    out.push([castId, value]);
  }
  return out;
}

type EditBody = { kind: "body"; edit: Record<string, unknown> } | { kind: "usage"; line: string } | { kind: "refused"; res: ApiResponse<unknown> };

async function editOf(p: Parsed, jobId: string, version: number, deps: Pick<VideoDeps, "get" | "readFile">): Promise<EditBody> {
  const usage = (line: string): EditBody => ({ kind: "usage", line });
  const edit: Record<string, unknown> = { version };
  const settings = ["captions", "music", "speed", "pauses", "ending"].filter((name) => p.flags.has(name));
  if (settings.length > 0) {
    // The sheet holds the whole edit settings: the ones not named keep the sheet's value.
    const res = await deps.get(`${JOB_PATH}?jobId=${encodeURIComponent(jobId)}`);
    if (!res.ok) return { kind: "refused", res };
    const now = (res.data as { job?: JobView } | null)?.job?.sheet?.edit;
    if (!now) return usage("The job has no sheet yet.");
    const [captions, music] = [onOff(p, "captions"), onOff(p, "music")];
    for (const value of [captions, music]) if (typeof value === "string") return usage(value);
    const pauses = one(p, "pauses");
    if (pauses !== undefined && !EDIT_PAUSES.includes(pauses)) return usage(`--pauses is one of ${EDIT_PAUSES.join(", ")}.`);
    const speed = one(p, "speed") === undefined ? now.speed : Number(one(p, "speed"));
    if (!Number.isFinite(speed)) return usage("--speed must be a number.");
    edit.edit = { captions: captions ?? now.captions, music: music ?? now.music, speed, pauses: pauses ?? now.pauses, ending: one(p, "ending") ?? now.ending };
  }
  if (p.bools.has("clear-notes")) edit.notes = null;
  else if (one(p, "notes") !== undefined) edit.notes = one(p, "notes");
  const faces = pairs(p, "face", "faceId");
  const voices = pairs(p, "voice", "voiceId");
  if (typeof faces === "string") return usage(faces);
  if (typeof voices === "string") return usage(voices);
  if (faces.length > 0) edit.faces = faces.map(([castId, faceId]) => ({ castId, faceId }));
  if (voices.length > 0) edit.voices = voices.map(([castId, voiceId]) => ({ castId, voiceId }));
  const scriptFile = one(p, "script-file");
  if (scriptFile) {
    try {
      edit.script = JSON.parse(deps.readFile(scriptFile)) as unknown;
    } catch (err) {
      return usage(`--script-file could not be read as JSON: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (Object.keys(edit).length === 1) return usage("video job edit needs something to change: an edit setting, --notes, --clear-notes, --face, --voice or --script-file.");
  return { kind: "body", edit };
}

/** Runs `exodus video job ...` as the video command's other verbs do: a usage error on stderr. `args` start at "job". */
export async function runJobCommand(args: readonly string[], deps: Pick<VideoDeps, "get" | "post" | "readFile" | "sleep" | "now">): Promise<void> {
  // COP-611: stopped while their ad's breakdown is read, the command says its id and that a run again picks it up.
  let stopLine: string | null = null;
  const stopped = () => {
    if (stopLine) console.error(stopLine);
    process.exit(130);
  };
  process.once("SIGINT", stopped);
  const live = { ...deps, say: (line: string) => console.error(line), onStop: (line: string | null) => (stopLine = line) };
  let result: FlowResult;
  try {
    result = args[0] === "job" ? await jobCommand(args.slice(1), live) : usageResult(`video job takes one of: ${JOB_VERBS.join(", ")}.`);
  } finally {
    process.off("SIGINT", stopped);
  }
  if (result.usage) {
    console.error(`Error: ${result.lines[0] ?? ""}`);
    process.exit(1);
  }
  for (const line of result.lines) console.log(line);
  if (result.code !== 0) process.exit(result.code);
}

/** `exodus video job <verb> ...`: `args` are the words after `job`. */
export async function jobCommand(args: readonly string[], deps: JobDeps, newId: () => string = () => `cli-${randomUUID()}`): Promise<FlowResult> {
  const [verb, ...rest] = args;
  if (!isVerb(verb)) return usageResult(`video job takes one of: ${JOB_VERBS.join(", ")}. See: exodus video job --help`);
  const p = parseJobArgs(rest);
  if (typeof p === "string") return usageResult(p);
  const json = p.bools.has("json");
  const again = againLine(args);

  if (verb === "prep") {
    const name = one(p, "name");
    const productId = one(p, "product");
    if (!name || !productId) return usageResult("video job prep needs --name <name> and --product <productId>.");
    const choices = startOf(p, deps.readFile);
    if (typeof choices === "string") return usageResult(choices);
    const press = pressPart(p, newId);
    // COP-611: their ad's link is read into its done breakdown, after every other flag and file was checked.
    if (p.bools.has("make-breakdown") && !p.flags.has("ad-link")) return usageResult("--make-breakdown is for --ad-link <url>.");
    if (p.bools.has("make-breakdown") && press.requestId) return usageResult("--make-breakdown goes with the first command, the quote: leave it out with --quote.");
    const typed = one(p, "ad-link");
    if (typed !== undefined) {
      const value = adLinkOf(typed);
      if ("bad" in value) return usageResult(value.bad);
      const start = choices.start as { ref: string };
      start.ref = "id" in value ? value.id : typed;
      if ("link" in value) {
        const withMake = again("--make-breakdown", "").trimEnd();
        const ref = await adLinkRef(value.link, p.bools.has("make-breakdown"), withMake, adLinkDeps(deps), jobApiError);
        if (ref.kind === "stop") return { code: 1, lines: json ? [JSON.stringify({ ok: false, error: ref.lines.join(" ") })] : ref.lines };
        start.ref = ref.ref;
      }
    }
    const res = await deps.post(`${JOB_PATH}/prep`, { name, mode: p.bools.has("one-shot") ? "one-shot" : "guided", productId, choices, ...press.body });
    const done = await answer(res, json, again, press.requestId);
    // The server's sentence names no flag (an app member has none): the CLI says which of its inputs to leave out.
    if (!res.ok && !json && /^Only a song takes your own lines/.test(done.lines[0] ?? "")) done.lines.push(p.flags.has("lines-file") ? "Leave --lines-file out." : "Leave the choices file's script out.");
    return done;
  }

  const jobId = p.positional[0];
  if (verb === "get") return answer(await deps.get(jobId ? `${JOB_PATH}?jobId=${encodeURIComponent(jobId)}` : JOB_PATH), json, again);
  if (!jobId) return usageResult(`video job ${verb} needs a job id: exodus video job ${verb} <jobId>`);
  if (verb === "cancel") {
    const confirmId = one(p, "confirm");
    return answer(await deps.post(`${JOB_PATH}/cancel`, { jobId, ...(confirmId ? { confirmId } : {}) }), json, again);
  }
  if (verb === "recut") {
    const press = pressPart(p, newId);
    return answer(await deps.post(`${JOB_PATH}/recut`, { jobId, ...press.body }), json, again, press.requestId);
  }
  if (verb === "redo") {
    const shots = one(p, "shots");
    const step = one(p, "step");
    const targets = [
      shots ? { shots: shots.split(",").map((s) => s.trim()).filter(Boolean) } : null,
      step ? { step } : null,
      p.bools.has("plan") ? { plan: true } : null,
      p.bools.has("cut-without") ? { cutWithout: true } : null,
      p.bools.has("check-again") ? { checkAgain: true } : null,
    ].filter((target) => target !== null);
    if (targets.length !== 1) return usageResult("video job redo needs one of --shots <id,id>, --step <prep step>, --plan, --cut-without, --check-again.");
    if (step && !PREP_STEPS.includes(step)) return usageResult(`--step is one of ${PREP_STEPS.join(", ")}.`);
    const press = p.bools.has("check-again") ? { body: {} } : pressPart(p, newId);
    return answer(await deps.post(`${JOB_PATH}/redo`, { jobId, target: targets[0], ...press.body }), json, again, "requestId" in press ? press.requestId : undefined);
  }

  const version = Number(one(p, "version"));
  if (!Number.isInteger(version) || version < 1) return usageResult(`video job ${verb} needs --version <n>, the version the sheet showed.`);
  if (verb === "shoot") {
    const press = pressPart(p, newId);
    const body = { jobId, version, ...(p.bools.has("first-take") ? { firstTakeOnly: true } : {}), ...press.body };
    return answer(await deps.post(`${JOB_PATH}/shoot`, body), json, again, press.requestId);
  }
  const edit = await editOf(p, jobId, version, deps);
  if (edit.kind === "usage") return usageResult(edit.line);
  if (edit.kind === "refused") return answer(edit.res, json, again);
  return answer(await deps.post(`${JOB_PATH}/edit`, { jobId, edit: edit.edit }), json, again);
}
