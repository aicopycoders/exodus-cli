// `exodus image page`: the images page beside the chat, worked by talking. Every command changes or reads one piece of
// work on the dashboard, and the page shows it and goes along. Making pictures is image-page-press.ts, a page for a
// finished picture image-page-change.ts, and presets image-page-presets.ts.
import { print } from "../lib/image-order-live.js";
import { failed, sentence, type Answer } from "../lib/image-order-wait.js";
import { cutOrFault, isRecord, postOnce } from "../lib/post-and-wait.js";
import { closest } from "../lib/strict-options.js";
import { resolveAd } from "../lib/swipe-door.js";
import { isError } from "../lib/text-flag.js";
import { HELP, NO_ID, notFor, readOpen, readPicks, readWords, type PicksAsk } from "./image-page-ask.js";
import { changePage } from "./image-page-change.js";
import { defaultPageDeps, NO_PAGE, noPageHere, noWork, pageOf, said, WORK_PATH, workIn, workPath, type PageDeps } from "./image-page-door.js";
import { changedKinds } from "./image-page-kinds.js";
import { pageLines, quoted, rowLine, type Kind, type Preset, type WorkRow } from "./image-page-lines.js";
import { makePictures } from "./image-page-make.js";
import { morePictures } from "./image-page-more.js";
import { oneOf } from "./image-page-new.js";
import { presetKinds, savePreset, showPresets } from "./image-page-presets.js";

export const imagePageHelp = `
exodus image page — Make new images, swipe an ad's picture or change a finished one, on a page beside the chat, by talking or by clicking

  exodus image page new [picks]              Start a page for new images and print its link (free)
  exodus image page swipe [<ad>] [picks]     Start a page for a swipe and print its link (free)
  exodus image page change [<picture>]       Start a page for a picture that is finished: its number in the last order (7), a file, an id or a link (free).
                                             Then change it with exodus image edit <id>, and the new version shows there
  exodus image page set <id> [picks]         Fill in or change picks; the page goes along
  exodus image page open <id> <step>         Show a step. New images: what, script, style, who, details, pictures. A swipe: pick in place of what
                                             and script. A change: image, change, pictures
  exodus image page open <id> --picture 3    Show one picture
  exodus image page show <id>                What is picked now, by talking or by clicking, and the pictures with their ids
  exodus image page make <id>                Say what the pictures cost, and the command that makes them
  exodus image page make <id> --quote <q>    Make them at that price, wait for them and save them in images/
  exodus image page more <id> --picture 3 --like 4   The same for 1 to 10 new pictures from a finished one: --like in its look and layout,
                                             --ideas 4 for new scenes that work the same way; style, people and product can change
  exodus image page list                     Your pages for this brand, newest first. When there are more, it gives the command for the older ones

  exodus image page save <id> --as "<name>"  Keep what is picked there as a preset, without the script or the ad. --replace when the name is taken
  exodus image page presets                  Your presets for this brand
  exodus image page presets --drop "<name>"  Delete one

Picks for new images, as in exodus image:
  --script <file>             The script they are for, or its words: --ad "<the ad's words>"
  --make "10 native, 5 copy-derived"   What to make, and how many of each. Native without a name is Reptile on the page
  --type, --format, --count   The same for one type, with the names of its templates, memes or visual formats
  --add "worker's selfie=3"   Add kinds to what is picked by their names, or more of one that is
  --drop "<name>"             Take a kind off, or every one of a type: --drop template
  --phone newer               The phone the native and copy-derived images look taken with; older is the usual one. Either takes a style off
  --realistic                 The realistic finish, for templates. --no-realistic turns it off

Picks for a swipe, as in exodus swipe image. <ad> is an ad in your swipe library, a picture file (the same as --image <file>),
or --top-ad <id or Meta Ad Library link>:
  --levels "L1=1,L3=1"        How close to their ad, and how many of each: L1 closest, L5 loosest
  --refs <id,id>              Library pictures of yours to put in, in place of your product photo, which goes in by itself.
                              --refs none takes them all out, --refs product puts that photo back
  --no-brand-info             Without your brand. --brand-info turns it back on

Picks for both:
  --preset "<name>"           Start new or swipe from a preset. Every other pick here wins over it
  --style "<name>"            The look (exodus image styles find "<words>")
  --person "<name>"           Who is in it: a name from exodus image people, or your own words
  --persona "<name>"          The saved buyer it speaks to
  --mechanism "<words>"       The reason it argues: a saved name, your own words or @file
  --direction "<words>"       Anything else you want on it, or @file
  --aspect 1:1|4:5|9:16       The shape. Left out: 1:1, and on a swipe the nearest to their ad's
  --model <id>                The picture model (exodus image models)
none takes a pick off, like --style none.

Changed picks need a new price. --no-wait returns at once, --out <folder> saves them there instead. The same command again
picks up an order that was cut. --json gives the whole page.
`.trim();

const NO_PICKS = 'Say what to fill in, like --levels "L1=1". The list: exodus image page --help';
const UNCHANGED = "Nothing was changed.";

/** The picks with their ad and the kinds in them. A picture of the member's own goes to the library first, which is free. */
async function withFound({ picks, ad, change: kinds, left }: PicksAsk, picked: Kind[], isNew: boolean, deps: PageDeps): Promise<{ picks: Record<string, unknown>; uploaded?: string } | { error: string }> {
  if (left) deps.say(left);
  if (kinds) {
    const now = await changedKinds(picked, kinds, isNew, deps);
    return isError(now) ? now : { picks: { ...picks, ...now } };
  }
  if (!ad) return { picks };
  if (ad.kind === "top") return { picks: { ...picks, topAd: ad.topAd } };
  const found = await resolveAd(ad, deps);
  if (isError(found)) return found;
  return { picks: { ...picks, swipeAdId: found.swipeAdId }, ...(ad.kind === "paste" ? { uploaded: found.swipeAdId } : {}) };
}

const start = (goal: Preset["goal"]) => async (args: readonly string[], json: boolean, deps: PageDeps): Promise<Answer> => {
  const ask = readPicks(args, 0, deps, goal);
  if (isError(ask)) return failed(json, ask.error);
  const { preset, ad, change: kinds } = ask, none = ad?.kind === "paste" || preset !== undefined ? await noPageHere(deps, json) : null;
  if (none) return none;
  const picked = preset !== undefined && kinds && !kinds.kinds ? await presetKinds(preset, json, deps) : [];
  if ("none" in picked) return picked.none;
  const ready = isError(picked) ? picked : await withFound(ask, picked, true, deps);
  if (isError(ready)) return failed(json, `${sentence(ready.error)}${NO_PAGE}`);
  const res = await postOnce(deps, WORK_PATH, { request: deps.newId(), ...(goal === "new" || preset !== undefined ? { goal } : {}), preset, picks: ready.picks }, cutOrFault);
  return said(res, json, deps, { since: NO_PAGE, uploaded: ready.uploaded, lines: ({ id, from }) => [`Started: ${id}${from ? `, from your preset ${quoted(from)}` : ""}`] });
};

/** PATCH, sent again when no answer came: the same change twice is one change. */
const change = (deps: PageDeps, id: string, body: object) => postOnce({ post: deps.patch, sleep: deps.sleep }, workPath(id), body, cutOrFault);
const read = (deps: PageDeps, id: string) => deps.get(workPath(id)).catch(() => null);

async function set(args: readonly string[], json: boolean, deps: PageDeps): Promise<Answer> {
  const ask = readPicks(args, 1, deps), since = ` ${UNCHANGED}`;
  if (isError(ask)) return failed(json, ask.error);
  const { words: [id], picks, ad, change: kinds, only } = ask;
  if (!id) return failed(json, NO_ID);
  if (!ad && !kinds && !Object.keys(picks).length) return failed(json, NO_PICKS);
  // A pick that only one kind of page takes is held against the page first, so nothing is uploaded or looked up for the other.
  const res = only ? await read(deps, id) : null, work = workIn(res);
  if (only && !work) return noWork(res, json, { since });
  if (only && work && work.goal !== only.goal) return failed(json, `${notFor(work.goal, only)}${since}`);
  const ready = await withFound(ask, work?.picks.kinds ?? [], false, deps);
  if (isError(ready)) return failed(json, `${sentence(ready.error)}${since}`);
  return said(await change(deps, id, { picks: ready.picks }), json, deps, { since, uploaded: ready.uploaded });
}

async function open(args: readonly string[], json: boolean, deps: PageDeps): Promise<Answer> {
  const ask = readOpen(args);
  if (isError(ask)) return failed(json, ask.error);
  return ask.id ? said(await change(deps, ask.id, { open: ask.open }), json, deps) : failed(json, NO_ID);
}

async function show(args: readonly string[], json: boolean, deps: PageDeps): Promise<Answer> {
  const options = readWords(args, 1);
  if (isError(options)) return failed(json, options.error);
  const [id] = options.words;
  if (!id) return failed(json, NO_ID);
  return said(await read(deps, id), json, deps, { lines: pageLines });
}

async function list(args: readonly string[], json: boolean, deps: PageDeps): Promise<Answer> {
  const options = readWords(args, 0, { takes: ["before"], alsoCalled: { older: "before" } });
  if (isError(options)) return failed(json, options.error);
  const { before } = options.values;
  if (before !== undefined && !/^[1-9]\d{0,14}$/.test(before)) return failed(json, "--before takes the number that exodus image page list gave for the older ones.");
  const res = await deps.get(before ? `${WORK_PATH}?before=${before}` : WORK_PATH).catch(() => null), works = res?.ok && isRecord(res.data) && Array.isArray(res.data.works) ? res.data.works as WorkRow[] : null;
  if (!works) return noWork(res, json);
  const page = pageOf(deps), last = works.at(-1);
  if (json) return { code: 0, lines: [JSON.stringify({ ok: true, page, works })] };
  const none = before ? "No older ones." : "No pages yet. Start one with: exodus image page new, exodus image page swipe or exodus image page change";
  return { code: 0, lines: [...(last ? works.map(rowLine) : [none]), ...(last?.older ? [`Older ones: exodus image page list --before ${last.updatedAt}`] : []), `All of them: ${page}`] };
}

const ACTIONS = { swipe: start("swipe"), new: start("new"), change: changePage, set, open, show, make: makePictures, more: morePictures, list, save: savePreset, presets: showPresets };
type Action = keyof typeof ACTIONS;
const NAMES = Object.keys(ACTIONS) as Action[];

export async function imagePage(args: readonly string[], deps: PageDeps): Promise<Answer> {
  const at = args.findIndex((arg) => arg !== "--json"), typed = args[at], rest = args.filter((_, i) => i !== at);
  const json = args.includes("--json"), action = NAMES.find((name) => name === typed);
  if (typed === undefined) return failed(json, `Say what to do: ${oneOf(NAMES)}. See: ${HELP}`);
  if (!action) {
    const meant = closest(typed, NAMES);
    return failed(json, `"${typed}" isn't one of ${oneOf(NAMES)}.${meant ? ` Did you mean ${meant}?` : ` See: ${HELP}`}`);
  }
  const problem = deps.problem();
  return problem ? failed(json, problem) : ACTIONS[action](rest, json, deps);
}

export async function printImagePage(args: readonly string[]): Promise<void> {
  if (!args.length) return console.log(imagePageHelp);
  print(await imagePage(args, defaultPageDeps()), args.includes("--json"));
}
