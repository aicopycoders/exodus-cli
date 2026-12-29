// `exodus swipe text|image|whole|add|result` (COP-467): the dashboard's own swipe, from the command line.
//
// The swipe pop-up's Text, Image and Whole-ad paths, on the member's own keys, through the dashboard's own handlers
// (/api/v2/swipe/*, which call the very code /api/creative-suite/swipe/* calls). The flags are the pop-up's choices.
// The server holds every cap (20 swipes a run, 10 a level) and every key check; the CLI sends one request id per
// command and re-sends that same id after a server fault, so a retry is never a second paid run.

import { imageMix } from "../commands/image-mix.js";
import type { FlagOccurrence } from "./args.js";
import type { OrderFolder } from "./image-order-folder.js";
import { resultIn } from "./image-order-wait.js";
import { isRecord, postOnce, viewIn, waitUntilDone } from "./post-and-wait.js";
import { isLocalPath } from "./read-bytes.js";
import { namesFolder } from "./script-files.js";
import { adsNamed, orderOfSeveral, ONE_AD, planSource, planSwipe, spelledOut, usage, waitOf, type AdSource, type FlowResult, type SwipePlan } from "./swipe-ask.js";
import { defaultSwipeAdDeps, errorLine, resolveAd, RUNS_PATH, TEXT_PATH, type SwipeAdDeps, type SwipeRunView } from "./swipe-door.js";
import { notRead, savePictures, swipePictures, SWIPES, wordsAre, wordsReadAlone, type Ids } from "./swipe-pictures.js";
import { isError } from "./text-flag.js";

export { planSource, planSwipe, VALUE_FLAGS } from "./swipe-ask.js";
export { ADS_PATH, defaultSwipeAdDeps, resolveAd, type SwipeAdDeps } from "./swipe-door.js";

const PIECE_LABEL: Record<string, string> = { transcript: "Spoken script", body: "Body copy", headline: "Headline", hook: "Hook" };

/** A finished (or still running) run of words, as the member reads it. */
function printRun(view: SwipeRunView, dashboardUrl: string): string[] {
  const lines = [`Text swipe ${view.runId}: ${view.status}${view.total !== null ? `, ${view.done} of ${view.total}` : ""}`];
  if (view.error && view.status === "failed") lines.push(`Why: ${view.error}`);
  if (view.partial) lines.push(`Some didn't come out: ${view.partial}`);
  for (const s of view.swipes) {
    lines.push("", `── ${PIECE_LABEL[s.piece] ?? s.piece} · ${s.level} #${s.n} ──`, s.copy);
  }
  lines.push("", `On the dashboard: ${dashboardUrl}/creative-suite/runs/${view.runId}`);
  return lines;
}

/** `later` is the command that reads the run. */
async function waitForRun(runId: string, later: string, deps: SwipeAdDeps, until: number): Promise<SwipeRunView | { lost: string }> {
  let said = -1;
  const waited = await waitUntilDone<SwipeRunView>(deps, `${RUNS_PATH}/${encodeURIComponent(runId)}`, until, (view) => {
    if (view.isTerminal || view.done === said) return;
    said = view.done;
    deps.say(`${runId}: ${view.status}${view.total !== null ? `, ${view.done} of ${view.total} done` : ""}…`);
  });
  if ("view" in waited) return waited.view;
  if ("refused" in waited) return { lost: errorLine(waited.refused) };
  return {
    lost: waited.stopped === "timeout"
      ? `Still running after the wait. Read it later with: ${later}`
      : `The dashboard didn't answer three times in a row. The swipe goes on; read it later with: ${later}`,
  };
}

function textBody({ text = {}, levels }: SwipePlan, { swipeAdId, wholeAdId, wordsId }: Ids) {
  return { swipeAdId, levels, ...text, idempotencyKey: wordsId, ...(wholeAdId ? { wholeAdId } : {}) };
}

/** The words of a swipe: refused, started, waited for in vain, or read. */
type Words = { refused: string } | { runId: string; later: string; view?: SwipeRunView; lost?: string };

/** `laterFor` is told their run as soon as they have one, for the command that reads it. */
async function writeWords(plan: SwipePlan, ids: Ids, deps: SwipeAdDeps, laterFor = SWIPES.result): Promise<Words> {
  const res = await postOnce(deps, TEXT_PATH, textBody(plan, ids));
  if (!res.ok || !isRecord(res.data) || typeof res.data.runId !== "string") return { refused: errorLine(res) };
  const { runId } = res.data, later = laterFor(runId);
  if (!plan.wait) return { runId, later };
  deps.say(`Text swipe started: ${runId} (on your own keys). Waiting for it…`);
  const view = await waitForRun(runId, later, deps, deps.now() + plan.timeoutMs);
  return "lost" in view ? { runId, later, lost: view.lost } : { runId, later, view };
}

const cameOut = ({ status }: SwipeRunView, made: readonly unknown[]) => status !== "failed" && (status !== "cancelled" || made.length > 0);
const wentWell = (words: Words) => "runId" in words && !words.lost && (!words.view || cameOut(words.view, words.view.swipes));

/** What --json says of the words, in the shape it always had. */
const wordsJson = (words: Words, wait: boolean) => ({
  runs: "refused" in words || (wait && !words.view) ? [] : [words.view ?? { half: "text", runId: words.runId }],
  refused: "refused" in words ? [{ half: "text", error: words.refused }] : [],
  ...(wait ? { waits: "lost" in words ? [words.lost] : [] } : {}),
});

function wordsLines(words: Words, dashboardUrl: string): string[] {
  if ("refused" in words) return [`Text swipe refused: ${words.refused}`];
  if (words.view) return printRun(words.view, dashboardUrl);
  return words.lost ? [words.lost] : [`Text swipe started: ${words.runId}`, `Read it when it's done: ${words.later}`];
}

/** `exodus swipe text`: make (or find) the ad, start the swipe, wait for it, print it. */
async function textFlow(plan: SwipePlan, deps: SwipeAdDeps): Promise<FlowResult> {
  const fail = (line: string, extra: Record<string, unknown> = {}): FlowResult => ({
    code: 1,
    lines: plan.json ? [JSON.stringify({ ok: false, error: line, ...extra })] : [line],
  });
  const ad = await resolveAd(plan.source, deps);
  if (isError(ad)) return fail(ad.error);
  const { swipeAdId } = ad, words = await writeWords(plan, { swipeAdId, wordsId: deps.newId() }, deps);
  if ("refused" in words) return fail(words.refused, plan.source.kind === "id" ? {} : { swipeAdId });
  const ok = wentWell(words);
  return { code: ok ? 0 : 1, lines: plan.json ? [JSON.stringify({ ok, swipeAdId, ...wordsJson(words, plan.wait) })] : wordsLines(words, deps.dashboardUrl) };
}

const WORDS_EXTRA = "The words of a whole ad are extra. They run on your OpenRouter and Genesis keys, and have no price to ask for.";

/**
 * `exodus swipe image`, and `whole`: the pictures, and the ad's words as one whole ad with them. The words start once
 * the pictures' order is in, so a refused one (a person nobody knows, a missing key) leaves nothing half made.
 */
async function picturesFlow(plan: SwipePlan, deps: SwipeAdDeps): Promise<FlowResult> {
  let writing: Promise<Words> | undefined;
  const whole = plan.kind === "whole";
  const write = async (made: Ids, on: SwipeAdDeps, folder: OrderFolder): Promise<Words> => {
    const words = await writeWords(plan, made, on, (runId) => (wordsAre(folder, "started"), resultIn(folder, runId, SWIPES, on.cwd)));
    if ("view" in words && words.view) wordsAre(folder, "read");
    return words;
  };
  const { answer, ids, run } = await swipePictures(plan, deps, whole ? (...order) => void (writing = write(...order)) : undefined);
  const read = plan.json ? JSON.parse(answer.lines[0]) as Record<string, unknown> : {}, well = plan.json && run?.isTerminal && cameOut(run, run.images);
  // A swipe that came out went well, whatever became of its files here: that trouble has a field of its own, as in `swipe result`.
  const { error: problem, ...rest } = read, said: Record<string, unknown> = well ? { ...rest, ok: true, problem } : read, code = well ? 0 : answer.code;
  // Once it was waited for, a run is listed when it is finished. Before that, `waits` says why the wait stopped.
  const stopped = run?.isTerminal ? [] : [said.error], [row] = (said.runs ?? []) as object[];
  const pictures = !plan.wait || run?.isTerminal ? [{ half: "image", runId: said.orderId, ...row, ...run }] : [];
  if (!writing || !ids) {
    if (whole && plan.order.price && !code) return { code: 0, lines: plan.json ? [JSON.stringify({ ...said, notes: [WORDS_EXTRA] })] : [...answer.lines, WORDS_EXTRA] };
    if (!plan.json || !ids) return answer;
    if (!said.orderId) return { code, lines: [JSON.stringify({ ...said, swipeAdId: ids.swipeAdId })] };
    return { code, lines: [JSON.stringify({ ...said, swipeAdId: ids.swipeAdId, runs: pictures, refused: [], ...(plan.wait ? { waits: stopped } : {}) })] };
  }
  const words = await writing, ok = !code && wentWell(words);
  if (plan.json) {
    const { runs, refused, waits } = wordsJson(words, plan.wait);
    return { code: ok ? 0 : 1, lines: [JSON.stringify({
      ...said, ok, swipeAdId: ids.swipeAdId, wholeAdId: ids.wholeAdId, runs: [...pictures, ...runs], refused, ...(waits ? { waits: [...stopped, ...waits] } : {}),
    })] };
  }
  const link = `${deps.dashboardUrl}/creative-suite/runs/whole-ad/${encodeURIComponent(ids.wholeAdId!)}`;
  return { code: ok ? 0 : 1, lines: [...answer.lines, "", ...wordsLines(words, deps.dashboardUrl), "", `The whole ad on the dashboard: ${link}`] };
}

/** `exodus swipe add`: make a swipe-library ad from a Top ad or a paste, and print its id (free). */
async function addFlow(source: AdSource, json: boolean, deps: SwipeAdDeps): Promise<FlowResult> {
  const ad = await resolveAd(source, deps);
  if (isError(ad)) return { code: 1, lines: json ? [JSON.stringify({ ok: false, error: ad.error })] : [ad.error] };
  return {
    code: 0,
    lines: json
      ? [JSON.stringify({ ok: true, swipeAdId: ad.swipeAdId })]
      : [`Swipe ad: ${ad.swipeAdId}`, `Swipe it: exodus swipe text ${ad.swipeAdId}  (or image / whole)`],
  };
}

/** `exodus swipe result <runId>`: one read of a swipe run, finished or not. The files of a picture run are saved. */
async function resultFlow(runId: string, flags: Record<string, string | boolean>, deps: SwipeAdDeps): Promise<FlowResult> {
  const json = !!flags["json"], out = flags["out"], minutes = waitOf(flags);
  if (isError(minutes)) return usage(minutes.error);
  if (out !== undefined && (typeof out !== "string" || !isLocalPath(out))) return usage("--out takes a folder on this computer.");
  const res = await deps.get(`${RUNS_PATH}/${encodeURIComponent(runId)}`).catch(() => null);
  if (!res) return { code: 1, lines: ["The dashboard didn't answer. Try again in a moment."] };
  const view = viewIn<SwipeRunView>(res);
  if (!view) {
    const line = await notRead(res, runId, out, deps);
    return { code: 1, lines: json ? [JSON.stringify({ ok: false, status: res.status, error: line })] : [line] };
  }
  if (view.kind === "image") return savePictures(view, out, flags["wait"] === true || flags["timeout"] !== undefined ? minutes : 0, json, deps);
  await wordsReadAlone(view, out, deps);
  if (json) return { code: 0, lines: [JSON.stringify(view)] };
  return { code: 0, lines: printRun(view, deps.dashboardUrl) };
}

export const swipeAdHelp = `
Swipe an ad with the dashboard's own swipe (the same as the Swipe pop-up: Text, Image, Whole ad),
on your own keys. Nothing here uses Genesis bots; those have their own commands.

  exodus swipe text  <ad> [--levels "L1=2,L3=1"] [--piece transcript|body|headline|hook|all|a,b]
                          [--persona "<saved persona>"] [--mechanism "<text or @file>"]
                          [--awareness unaware|problem-aware|solution-aware|product-aware|most-aware]
                          [--direction "<text or @file>"] [--no-brand-info]
  exodus swipe image <ad> --levels "L1=1,L3=1" [--persona "<saved persona>"] [--mechanism "<saved name, text or @file>"]
                          [--person "<name>"] [--style "<name>"] [--aspect 1:1|4:5|9:16] [--direction "<visual steer>"]
                          [--refs <imageId,imageId>] [--model <id>] [--no-brand-info]
                          [--price] [--yes] [--name "<label>"] [--out <folder>] [--request <id>]
  exodus swipe whole <ad> --levels "L1=1" [the text and image flags] [--image-direction "<visual steer>"]
  exodus swipe add   <ad>                    Make a swipe-library ad and print its id (free)
  exodus swipe result <runId>                Read a swipe run (finished or still going); saves its pictures here

<ad> is one of:
  <swipe-ad id>                              An ad in your swipe library (exodus genesis --list-swipes)
  <picture file>                             Their picture: .png, .jpg or .webp, up to 15 MB (the same as --image <file>)
  --top-ad <id or Meta Ad Library link>      A Top ads ad (exodus top-ads show <id>)
  --transcript/--body/--headline "<text or @file>" [--cta ..] [--brand-name "<their brand>"] [--image <file>]
                                             The ad itself: its words, its picture, or both
A value that starts with @ is read as a file in your Exodus folder; write @@ for text that itself starts with @.

Levels: L1 keeps the ad nearly line for line with your brand swapped in; L5 keeps only its idea. Up to 10 a level,
20 a run (all the copy counts each piece). Text starts at L1=1; image and whole need --levels.
Persona, mechanism, awareness and direction are the pop-up's fields. Leave --piece out for the piece the pop-up opens on.
--no-brand-info is its "Use my brand info" unticked. For words it swaps in your brand's name and leaves the rest as
theirs. For a picture it makes the picture without any brand: no name, no offer. Nothing on it is checked, so look
whether their name is still on it. To only swap the name on a picture, use --levels "L1=1" without it.

Pictures: --persona is the buyer it speaks to, --mechanism the reason it argues, --person who is in it (a name from
exodus image people, or your own words: age, looks, clothes), --style its look (exodus image styles find "<words>").
Leave --aspect out for the shape nearest to their ad's.
Several ads in one command (files, --image or --top-ad more than once, or a folder of pictures) are one order: one
price, one folder, one numbering. Get it again with exodus image result.
They are saved in images/, numbered closest first, with what changed on each line of the ad under each file. The command
says about what they cost and goes on; above $5 it asks for --yes. --price only says it. The same command again picks up
an order that was cut.

Each run spends on your own keys (text: your OpenRouter + Genesis keys; image: your Kie and OpenRouter keys), as on the
dashboard. The command waits for it (--no-wait to return at once, --timeout <minutes>) and prints the swipes;
--json for the machine-readable answer. A re-sent request never runs twice.
`.trim();

/** Wiring for exodus/commands/swipe.ts. */
export async function runSwipeAd(
  sub: "text" | "image" | "whole" | "add" | "result",
  ids: string[],
  typed: Record<string, string | boolean>,
  occurrences: FlagOccurrence[] = [],
  deps: SwipeAdDeps = defaultSwipeAdDeps(),
): Promise<FlowResult> {
  const flags = spelledOut(typed);
  if (typeof flags === "string") return usage(flags);
  if (sub === "result") {
    if (ids.length !== 1) return usage("Usage: exodus swipe result <runId>");
    return resultFlow(ids[0], flags, deps);
  }
  const ads = adsNamed(ids, occurrences), missing = flags["image"] === true || flags["top-ad"] === true;
  if (!missing && (ads.length > 1 || (sub === "image" && ads.some((ad) => namesFolder(deps.cwd, ad))))) {
    if (sub !== "image") return usage(ONE_AD);
    const args = orderOfSeveral(ads, flags, occurrences);
    return "code" in args ? args : imageMix(args, deps);
  }
  if (sub === "add") {
    const source = planSource(ids, flags, deps);
    if (isError(source)) return usage(source.error);
    return addFlow(source, !!flags["json"], deps);
  }
  const plan = planSwipe(sub, ids, flags, deps, occurrences);
  if ("code" in plan) return plan;
  return sub === "text" ? textFlow(plan, deps) : picturesFlow(plan, deps);
}
