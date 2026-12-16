/**
 * `exodus video job <verb>`: the new video engine's commands (copy-coders ENGINE-PLAN.md 11; Q98, CLI only; Q110 C4,
 * shown in `exodus video --help` and in the exodus-video skill). Each verb is one route of convex/http/videoJobs.ts.
 * A closed "video-engine" switch (404 ENGINE_OFF) prints "Video is for admins for now." on the beta channel and the
 * server's sentence on latest; a plain 404 from a server without the route prints missingRouteLine on both channels.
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
import { getChannel, pkgRef, type Channel } from "../lib/channel.js";
import type { ApiResponse } from "../lib/client.js";
import { formatApiError } from "../lib/format.js";
import { missingRouteLine, olderServerWords } from "../lib/route-support.js";
import { VIDEO_JOB_VALUE_FLAGS, nameFault, quoteFlagFault, videoModelBody, videoModelFlagFault } from "../lib/video-job-flags.js";
import { adLinkDeps, adLinkOf, adLinkRef, shellWord, type AdLinkDeps } from "./video-job-ad.js";
import { download } from "./video-job-download.js";
import { editOf, one, type Parsed } from "./video-job-edit.js";
import { jobLines, jobListLines, type JobListRow, type JobView } from "./video-job-lines.js";
import { money, quoteLines, type Quote } from "./video-job-quote.js";
import { replaceSourceFlag, resolvePrepSource, type SourceDeps } from "./video-job-source.js";
import { startOf } from "./video-job-start.js";
import { SWIPE_USAGE } from "./video-job-swipe.js";
import { JOB_WAIT_MAX_MINUTES, waitForJob } from "./video-job-wait.js";
import type { FlowResult, VideoDeps } from "./video-job-deps.js";

export const JOB_PATH = "/api/v2/video/job";

/** The lines `exodus video --help` shows in its Usage block (video.ts helpText), and `exodus video job --help`. */
export const JOB_USAGE = `  exodus video job prep --name "<name>" --product <productId> (--format <slug> [--choices-file <choices.json>] [--lines-file <lines.json>] | --ad-link <url> [--make-breakdown] | --top-ad <id> [--make-breakdown] | --competitor-ad <id> [--make-breakdown] | --video-file <path> [--make-breakdown] | --ad-library <id> | --upload <breakdownId>) [--audience "<who>"] [--mechanism "<how>"] [--closeness <mirror|rewrite>] [--actor "<who>" | --actor-type <id> --actor-look <id>] [--style <real-video|substyleId>] [--authority "<role>" | --authority-preset <id> [--authority-level says-it|wears-it|is-there]] [--swipe-file <choices.json>] [--quality 480p|720p|1080p] [--tier light|ultra] [--guided | --one-shot] [--notes "..."] [--quote <id>] [--json]
    The new video engine. "Prep it" ("Swipe it" from their ad): without --quote it prints the most it can cost, what the format sets, and a quote id; the same command with --quote <id> presses it. --choices-file gives a format start's style, actor, authority, closeness or place (a locked one cannot change), and may give the script's language and audience. --ad-link takes their ad's link: its breakdown in this brand is used, and waited for while it is read (free); with none, --make-breakdown breaks it down first (a few minutes), then quotes. --top-ad takes a Top ads id (tries Meta first, and falls back to the saved Top ads video when Meta drops the link). --competitor-ad takes a mined competitor video ad id from exodus video find. --video-file uploads a local video (MP4/MOV/WebM/MKV, up to 300 MB) and reads it with --make-breakdown. --upload takes a finished breakdown id from Video → Ad breakdowns → New breakdown (/video/breakdowns/new) in the dashboard, not a local file path. --lines-file gives a song's own lines (only a song takes them), as:
    {"lines": [
      {"speaker": "SINGER", "text": "My dog sleeps all night now"}
    ]}
${SWIPE_USAGE}
  exodus video job download <jobId> --out <path> [--editor] [--force] [--json]
    Save the finished film, or its editor ZIP with --editor. Only --force can replace a file.
  exodus video job get [<jobId>] [--wait [--timeout <minutes>]] [--json]
    Your jobs on this brand, or one job: its sheet with where each value came from, its presses and prices, its steps, notes and film. --wait polls every 3 s (every 10 s while a paid call runs) until the job stops prepping, shooting or editing (default timeout 30 minutes).
  exodus video job edit <jobId> --version <n> [--quality 480p|720p|1080p] [--tier light|ultra] [--captions on|off] [--caption-look bubble|yellow|purple-box] [--caption-words <1-8>] [--music on|off] [--speed <x>] [--pauses keep|trim|light|medium|hard] [--ending end-card|none] [--notes "..." | --clear-notes] [--face <castId>=<faceId>] [--voice <castId>=<voiceId>] [--script-file <script.json>] [--cut <n>=<action>]... [--safe-cut <n>]... [--json]
    A new version of the sheet. Edit settings, --quality and --tier (before Shoot it) mark nothing; --voice takes an offered id (v1 to v6); any other edit puts the plan out of date until redo --plan. On a stopped plan's draft, --version is the draft's number, and --cut, --safe-cut, --script-file and --notes change the draft for free.
  exodus video job shoot <jobId> --version <n> [--first-take] [--quote <id>] [--request <id>] [--json]
    "Shoot it": a quote, then --quote <id>. --first-take films the first shot alone. A press prints its request id; sent again with --request <id>, it is one press.
  exodus video job cancel <jobId> [--confirm <id>] [--json]
    Deletes the job's work for good, a done job's film too. Without --confirm it says what goes and prints the confirm id.
  exodus video job redo <jobId> (--shots <id,id> | --step <prep step> | --plan | --cut-without | --check-again) [--quote <id>] [--json]
    Shots again, a prep step again, "Update the plan", or the cut without a missing shot: a quote, then --quote <id>. --check-again is free and presses at once.
  exodus video job recut <jobId> [--quote <id>] [--json]
    The kept takes cut again with the newest edit settings: a quote, then --quote <id>.`;

export const JOB_VERBS = ["prep", "get", "download", "edit", "shoot", "cancel", "redo", "recut"] as const;
type Verb = (typeof JOB_VERBS)[number];
const isVerb = (word: string | undefined): word is Verb => word !== undefined && (JOB_VERBS as readonly string[]).includes(word);

const PREP_STEPS = ["study-ad", "write", "record-voice", "plan-shots", "cast-and-locations", "direct"];
/** Registered video model ids accepted by `--video-model` (mirrors `video/engine/videoModels.ts` VIDEO_MODEL_IDS; server re-validates). */
export const VIDEO_MODEL_CLI_IDS = ["seedance-2-5", "fal-seedance-2-5", "fal-seedance-2-5-flash", "happywan", "happywan-prime"] as const;
const BOOLEAN_FLAGS = new Set(["json", "guided", "one-shot", "plan", "first-take", "cut-without", "check-again", "clear-notes", "make-breakdown", "wait"]);

/** What the commands use: the routes, the files, the dashboard URL, and for waits/uploads optional IO hooks. */
export type JobDeps = Pick<VideoDeps, "get" | "post" | "readFile"> &
  Partial<
    Pick<VideoDeps, "dashboardUrl" | "statFile" | "readFileBytes" | "uploadBytes"> &
      Pick<AdLinkDeps, "sleep" | "now" | "say" | "onStop"> &
      Pick<SourceDeps, "downloadVideo">
  >;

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
    if (!VIDEO_JOB_VALUE_FLAGS.has(name)) {
      return `Unknown option: --${name}`;
    }
    const value = inline ?? args[++i];
    if (value === undefined || (inline === undefined && value.startsWith("--"))) return `--${name} needs a value.`;
    parsed.flags.set(name, [...(parsed.flags.get(name) ?? []), value]);
  }
  return parsed;
}

const usageResult = (line: string): FlowResult => ({ code: 1, lines: [line], usage: true });

/** Plain line shown on the beta CLI when a non-admin hits a video engine route (404 ENGINE_OFF). */
export const BETA_ADMINS_ONLY_LINE = "Video is for admins for now.";

/** The server's own sentence for a refused call, or an honest line for a missing route, ENGINE_OFF on beta, or a closed feature gate. */
export function jobApiError(res: ApiResponse<unknown>, command = "exodus video job", channel: Channel = getChannel()): string {
  const behind = missingRouteLine(res, command, channel) ?? olderServerWords(res);
  if (behind) return behind;
  const rawErr = (res.data as { error?: unknown } | null)?.error;
  if (typeof rawErr === "string") return rawErr;
  const err = (rawErr && typeof rawErr === "object" ? rawErr : undefined) as { code?: unknown; message?: unknown } | undefined;
  if (res.status === 401 && (err?.message === undefined || err.message === "Invalid or missing API key")) {
    return `Invalid API key. Run npx ${pkgRef(channel)} setup. For manual setup, open Settings → Developers.`;
  }
  if (channel === "beta" && res.status === 404 && err?.code === "ENGINE_OFF") {
    return BETA_ADMINS_ONLY_LINE;
  }
  if (res.status === 404 && err?.code === "NOT_FOUND" && err?.message === "Not found") {
    return "Video is not available for this key on this brand. Ask an admin to turn on the Video feature, or check the brand with: exodus brand current.";
  }
  return typeof err?.message === "string" ? err.message : formatApiError(res);
}

function sheetUrlOf(job: JobView | undefined, dashboardUrl?: string): string | undefined {
  if (!job || job.state === "cancelled" || !dashboardUrl) return undefined;
  return `${dashboardUrl.replace(/\/+$/, "")}/make/${job.jobId}`;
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
function answerLines(body: Answer, again: (flag: string, id: string) => string, requestId?: string, dashboardUrl?: string): string[] {
  const lines: string[] = [];
  if (body.quote) return quoteLines(body.quote, again);
  if (body.cancel) {
    if (body.cancel.cancelled) lines.push("The job is cancelled already. Confirming changes nothing.");
    else if (body.cancel.film) lines.push("Cancelling deletes this job's film for good, with its versions, script and pictures. Only the job name, step status and money rows stay.");
    else lines.push("Cancelling stops the job and deletes its work for good, its versions, script and pictures. Only the job name, step status and money rows stay.");
    lines.push(`To confirm: ${again("--confirm", body.cancel.confirmId)}`);
    return lines;
  }
  if (body.cancelled) {
    lines.push(body.cancelled.again ? "The job was cancelled before. Nothing new happened." : "The job is cancelled.");
    lines.push(body.cancelled.deleted ? "Its work is deleted for good." : "Its work is deleted once its open paid calls end.");
    return lines;
  }
  if (body.jobs) return jobListLines(body.jobs, dashboardUrl);
  if (body.pressed) {
    lines.push(body.pressed.again ? "The server already had this press. Nothing new was started." : `Pressed: at most ${money(body.pressed.maxCents)}.`);
  }
  if (body.checkedAgain) lines.push(`Checked again: the job went back to ${body.checkedAgain.to}; ${body.checkedAgain.closed} lost call(s) count at their hold.`);
  if (body.versionNumber !== undefined) lines.push(`Saved as version ${body.versionNumber}.`);
  if (body.job) lines.push(...jobLines(body.job, sheetUrlOf(body.job, dashboardUrl)));
  if (requestId && body.pressed) lines.push(`Request id: ${requestId}. Sent again with --request ${requestId}, it is one press.`);
  return lines;
}

async function answer(
  res: ApiResponse<unknown>,
  json: boolean,
  again: (flag: string, id: string) => string,
  requestId?: string,
  dashboardUrl?: string,
  resolvedSource?: { source: string; ref: string },
): Promise<FlowResult> {
  if (!res.ok) {
    const line = jobApiError(res);
    return {
      code: 1,
      lines: json
        ? [JSON.stringify({ ok: false, ...(res.status ? { status: res.status } : {}), error: line })]
        : [line],
    };
  }
  const body = (res.data ?? {}) as Answer;
  const sheetUrl = sheetUrlOf(body.job, dashboardUrl);
  if (json) {
    const pressCommand = resolvedSource && body.quote ? again("--quote", body.quote.quoteId) : undefined;
    const payload = { ok: true, ...body, ...(sheetUrl ? { sheetUrl } : {}), ...(requestId && body.pressed ? { requestId } : {}), ...(resolvedSource ? { resolvedSource } : {}), ...(pressCommand ? { pressCommand } : {}) };
    return { code: 0, lines: [JSON.stringify(payload)] };
  }
  const lines = answerLines(body, again, requestId, dashboardUrl);
  if (lines.length === 0) return { code: 1, lines: ["The server's answer was empty. Try again in a minute."] };
  return { code: 0, lines };
}

/** The command line as typed, with `flag id` added: the second of the two commands. */
function againLine(args: readonly string[]): (flag: string, id: string) => string {
  // --make-breakdown goes with the first command only: the press with --quote refuses it (landing fix).
  const kept = args.filter((arg) => arg !== "--json" && arg !== "--make-breakdown");
  return (flag, id) => ["exodus video job", ...kept.map(shellWord), flag, id].join(" ");
}

/** A paid press's body part: nothing (the quote), a usage error for bad/empty --quote, or the quote's id with a request id. */
function pressPart(p: Parsed, newId: () => string): { body: Record<string, string>; requestId?: string } | { usage: string } {
  if (!p.flags.has("quote")) return { body: {} };
  const quoteId = one(p, "quote");
  const bad = quoteFlagFault(quoteId);
  if (bad) return { usage: bad };
  const requestId = one(p, "request") ?? newId();
  return { body: { quoteId: quoteId!, requestId }, requestId };
}

/** Runs `exodus video job ...` as the video command's other verbs do: a usage error on stderr. `args` start at "job". */
export async function runJobCommand(
  args: readonly string[],
  deps: Pick<VideoDeps, "get" | "post" | "readFile" | "sleep" | "now"> &
    Partial<Pick<VideoDeps, "dashboardUrl" | "statFile" | "readFileBytes" | "uploadBytes">>,
): Promise<void> {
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
  const json = args.slice(1).includes("--json");
  if (result.usage) {
    if (json) console.log(JSON.stringify({ ok: false, error: result.lines[0] ?? "" }));
    else console.error(`Error: ${result.lines[0] ?? ""}`);
    process.exit(1);
  }
  const write = result.code !== 0 && !json ? console.error : console.log;
  for (const line of result.lines) write(line);
  if (result.code !== 0) process.exit(result.code);
}

/** `exodus video job <verb> ...`: `args` are the words after `job`. */
export async function jobCommand(args: readonly string[], deps: JobDeps, newId: () => string = () => `cli-${randomUUID()}`): Promise<FlowResult> {
  const [verb, ...rest] = args;
  if (!isVerb(verb)) return usageResult(`video job takes one of: ${JOB_VERBS.join(", ")}. See: exodus video job --help`);
  if (verb === "download") return download(rest, deps);
  const p = parseJobArgs(rest);
  if (typeof p === "string") return usageResult(p);
  const json = p.bools.has("json");
  const again = againLine(args);
  if (verb !== "get" && p.bools.has("wait")) return usageResult("--wait goes with get: exodus video job get <jobId> --wait");
  if (p.flags.has("timeout") && (verb !== "get" || !p.bools.has("wait"))) {
    return usageResult("--timeout goes with get --wait: exodus video job get <jobId> --wait --timeout <minutes>");
  }

  if (verb === "prep") {
    const name = one(p, "name");
    const productId = one(p, "product");
    if (!name || !productId) return usageResult("video job prep needs --name <name> and --product <productId>.");
    const badName = nameFault(name);
    if (badName) return usageResult(badName);
    if (p.bools.has("guided") && p.bools.has("one-shot")) return usageResult("Use --guided or --one-shot, not both.");
    const choices = startOf(p, deps.readFile);
    if (typeof choices === "string") return usageResult(choices);
    const quality = one(p, "quality");
    if (quality !== undefined) {
      if (quality !== "480p" && quality !== "720p" && quality !== "1080p") {
        return usageResult("--quality is one of 480p, 720p, 1080p.");
      }
      choices.quality = quality;
    }
    const videoModel = one(p, "video-model");
    const modelFault = videoModelFlagFault(videoModel, one(p, "tier"), VIDEO_MODEL_CLI_IDS);
    if (modelFault) return usageResult(modelFault);
    const press = pressPart(p, newId);
    if ("usage" in press) return usageResult(press.usage);
    // COP-611: their ad's source is read into its done breakdown, after every other flag and file was checked.
    const canMakeBreakdown = p.flags.has("ad-link") || p.flags.has("top-ad") || p.flags.has("competitor-ad") || p.flags.has("video-file");
    if (p.bools.has("make-breakdown") && !canMakeBreakdown) {
      return usageResult("--make-breakdown is for --ad-link, --top-ad, --competitor-ad, or --video-file.");
    }
    if (p.bools.has("make-breakdown") && press.requestId) {
      return usageResult("--make-breakdown goes with the first command, the quote: leave it out with --quote.");
    }
    let pressAgain = again;
    const typed = one(p, "ad-link");
    if (typed !== undefined) {
      const value = adLinkOf(typed);
      if ("bad" in value) return usageResult(value.bad);
      const start = choices.start as { ref: string };
      start.ref = "id" in value ? value.id : typed;
      if ("link" in value) {
        // The breakdowns route is not behind the engine switch: ask a free engine route first, so a key the switch
        // keeps out neither pays for a breakdown nor waits on one before hearing that video is for admins.
        const open = await deps.get(`${JOB_PATH}/products`);
        if (!open.ok) return answer(open, json, again);
        const withMake = again("--make-breakdown", "").trimEnd();
        const ref = await adLinkRef(value.link, p.bools.has("make-breakdown"), withMake, adLinkDeps(deps), jobApiError);
        if (ref.kind === "stop") return { code: 1, lines: json ? [JSON.stringify({ ok: false, error: ref.lines.join(" ") })] : ref.lines };
        start.ref = ref.ref;
      }
    }
    const prepSource = await resolvePrepSource(p, Boolean(press.requestId), again("--make-breakdown", "").trimEnd(), JOB_PATH, deps, jobApiError);
    if (prepSource.kind === "usage") return usageResult(prepSource.line);
    if (prepSource.kind === "api-error") return answer(prepSource.res, json, again);
    if (prepSource.kind === "stop") return { code: 1, lines: json ? [JSON.stringify({ ok: false, error: prepSource.lines.join(" ") })] : prepSource.lines };
    let resolvedSource: { source: string; ref: string } | undefined;
    if (prepSource.kind === "ref") {
      const start = choices.start as { source: string; ref: string };
      start.source = prepSource.source;
      start.ref = prepSource.ref;
      resolvedSource = { source: prepSource.source, ref: prepSource.ref };
      pressAgain = againLine(replaceSourceFlag(args, prepSource.fromFlag, one(p, prepSource.fromFlag) ?? "", prepSource.rewriteFlag, prepSource.ref));
    }
    const res = await deps.post(`${JOB_PATH}/prep`, {
      name,
      mode: p.bools.has("one-shot") ? "one-shot" : "guided",
      productId,
      choices,
      ...videoModelBody(videoModel, one(p, "tier")),
      ...press.body,
    });
    const done = await answer(res, json, pressAgain, press.requestId, deps.dashboardUrl, resolvedSource);
    // The server's sentence names no flag (an app member has none): the CLI says which of its inputs to leave out.
    if (!res.ok && !json && /^Only a song takes your own lines/.test(done.lines[0] ?? "")) done.lines.push(p.flags.has("lines-file") ? "Leave --lines-file out." : "Leave the choices file's script out.");
    return done;
  }

  const jobId = p.positional[0];
  if (verb === "get") {
    if (p.bools.has("wait")) {
      if (!jobId) return usageResult("video job get --wait needs a job id: exodus video job get <jobId> --wait");
      const timeoutRaw = one(p, "timeout");
      let timeoutMinutes: number | undefined;
      if (timeoutRaw !== undefined) {
        const trimmed = timeoutRaw.trim();
        const parsedTimeout = Number(trimmed);
        if (!/^\d+$/.test(trimmed) || !Number.isSafeInteger(parsedTimeout) || parsedTimeout < 1 || parsedTimeout > JOB_WAIT_MAX_MINUTES) {
          return usageResult(`--timeout must be a whole number of minutes from 1 to ${JOB_WAIT_MAX_MINUTES}.`);
        }
        timeoutMinutes = parsedTimeout;
      }
      const waited = await waitForJob(JOB_PATH, jobId, adLinkDeps(deps), jobApiError, timeoutMinutes === undefined ? undefined : { timeoutMinutes });
      if (waited.kind === "done" || waited.kind === "error") return answer(waited.res, json, again, undefined, deps.dashboardUrl);
      const sheetUrl = sheetUrlOf(waited.job ?? undefined, deps.dashboardUrl);
      if (json) {
        return {
          code: 1,
          lines: [JSON.stringify({ ok: false, error: waited.lines.join(" "), ...(waited.job ? { job: waited.job } : {}), ...(sheetUrl ? { sheetUrl } : {}) })],
        };
      }
      return { code: 1, lines: [...(waited.job ? jobLines(waited.job, sheetUrl) : []), ...waited.lines] };
    }
    return answer(await deps.get(jobId ? `${JOB_PATH}?jobId=${encodeURIComponent(jobId)}` : JOB_PATH), json, again, undefined, deps.dashboardUrl);
  }
  if (!jobId) return usageResult(`video job ${verb} needs a job id: exodus video job ${verb} <jobId>`);
  if (verb === "cancel") {
    const confirmId = one(p, "confirm");
    return answer(await deps.post(`${JOB_PATH}/cancel`, { jobId, ...(confirmId ? { confirmId } : {}) }), json, again, undefined, deps.dashboardUrl);
  }
  if (verb === "recut") {
    const press = pressPart(p, newId);
    if ("usage" in press) return usageResult(press.usage);
    return answer(await deps.post(`${JOB_PATH}/recut`, { jobId, ...press.body }), json, again, press.requestId, deps.dashboardUrl);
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
    if ("usage" in press) return usageResult(press.usage);
    return answer(await deps.post(`${JOB_PATH}/redo`, { jobId, target: targets[0], ...press.body }), json, again, "requestId" in press ? press.requestId : undefined, deps.dashboardUrl);
  }

  const version = Number(one(p, "version"));
  if (!Number.isInteger(version) || version < 1) return usageResult(`video job ${verb} needs --version <n>, the version the sheet or draft showed.`);
  if (verb === "shoot") {
    const press = pressPart(p, newId);
    if ("usage" in press) return usageResult(press.usage);
    const body = { jobId, version, ...(p.bools.has("first-take") ? { firstTakeOnly: true } : {}), ...press.body };
    return answer(await deps.post(`${JOB_PATH}/shoot`, body), json, again, press.requestId, deps.dashboardUrl);
  }
  const edit = await editOf(p, jobId, version, deps, JOB_PATH);
  if (edit.kind === "usage") return usageResult(edit.line);
  if (edit.kind === "refused") return answer(edit.res, json, again, undefined, deps.dashboardUrl);
  return answer(await deps.post(`${JOB_PATH}/edit`, { jobId, edit: edit.edit }), json, again, undefined, deps.dashboardUrl);
}
