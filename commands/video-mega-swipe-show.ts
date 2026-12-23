/**
 * How `exodus video mega-swipe` prints a swipe (video-mega-swipe.ts sends the calls):
 *
 *   Step 3 of 12 · Script · done · version 2
 *   <the result in readable words>
 *   Look at: <one note, only when there is one>
 *   Spent $2.10 of at most $10.00
 *   You can: save · redo · undo · next
 *
 * The words of a result, of a note and of an ad come from models and web pages, so they print as outside text.
 */
import path from "node:path";
import { outsideBlock, outsideLine } from "../lib/outside-text.js";
import { shellWord } from "./video-job-ad.js";
import { filmLines, filmMoney, type FilmView } from "./video-mega-swipe-film-lines.js";

/** The numbers of a call that did not fit the yes. `waitCents`: a part of what is used has no bill yet. */
export interface Room { pool: string; needCents: number; usedCents: number; maxCents: number; waitCents?: number; missing?: number }

/** What the server answers (`convex/lib/megaSwipe/view.ts`), copied: the CLI ships on its own. */
export interface SwipeView {
  swipeId: string;
  at?: string;
  state: string;
  ad: { name: string; link: string | null };
  product: string;
  steps: { id: string; n: number; title: string; state: "done" | "old" | "open" | "running" | "todo"; version: number | null; notes: number }[];
  running: { step: string; startedAt: number } | null;
  /** `final`: the same step would stop here again. */
  stopped: { step: string; code: string; say: string; room: Room | null; final: boolean } | null;
  spent: { aiCents: number; aiMaxCents: number; mediaCents: number; mediaMaxCents: number; earlierCents: number; aboveCents: number; earlierAboveCents: number; fake: boolean } | null;
  next: string | null;
  undo: { step: string; version: number } | null;
  /** This answer read the results, so it knows an old step and the next one. */
  planned: boolean;
  /** Why this ad cannot be filmed at all. Null when it can, and when this answer did not read it. */
  cannotFilm: string | null;
  /** Why no command makes or changes a step any more: it was filmed. */
  filmed?: string | null;
  /** How the film stands. Absent before "Shoot it". */
  film?: FilmView;
}

/** What one request did. `waits`: the swipe still waits after the stop of this run. A run that is done has `say` when something is missing in its version. */
export interface RunView { step: string; state: "running" | "done" | "failed"; version: number | null; say: string | null; room: Room | null; waits: boolean }

export interface MegaQuote { id: string; maxCents: number; mediaMaxCents: number; fake: boolean }

/** How to go on after a stop (`StopOffer` of `convex/megaSwipe.ts`). */
export interface WayOn { view: SwipeView; quote: MegaQuote | null; redo: Redo | null }
/** What a redo asked for. `more`: four more faces of one person. */
export interface Redo { version: number; note: string | null; more?: { person: string; look: string } | null }

export interface Shown {
  step: string;
  version: number;
  inUse: boolean;
  madeBy: string;
  note: string | null;
  notes: string[];
  text: string;
  /** The whole step as JSON. Null or absent when its data stays on the server. */
  result?: string | null;
  files: { name: string; mime: string; url: string }[];
  /** How many files of this version Exodus does not have any more. Film and Edit name each one in `gone`. */
  missing?: number;
  /** Film and Edit: each file that is not in Exodus any more, as a sentence. */
  gone?: string[];
  /** Another step that prints with this one. Its files keep its own name and version. */
  also?: Pick<Shown, "step" | "version" | "files">[];
}

/** While it is made, the step of the film that is there says so, and not "done". */
const BEING: Readonly<Record<string, string>> = { film: "being filmed now", edit: "being cut now" };

export const COMMAND = "exodus video mega-swipe";
/** A longer text goes to a file, so that it never fills the member's chat. */
export const MOST_PRINTED_CHARS = 30_000;

const dollars = (cents: number): string => `$${(cents / 100).toFixed(2)}`;

export const namesLine = (view: SwipeView): string => `Swipe of ${outsideLine(view.ad.name, 80)} for ${outsideLine(view.product, 80)}`;

export type Flags = readonly (readonly [name: string, value: string | number])[];

/**
 * One flag with its value as one word of the shell. A value that starts with "--" would read as the next flag, and zsh
 * reads a word that starts with "=" as the path of a program, so both stand behind the "=" of their flag.
 */
export const flagWord = (name: string, value: string): string => `--${name}${/^(--|=)/.test(value) ? "=" : " "}${shellWord(value)}`;

/** One command, ready to run. It always names its swipe. */
export const commandOf = (verb: string, view: Pick<SwipeView, "swipeId">, flags: Flags = []): string =>
  [COMMAND, verb, "--swipe", view.swipeId, ...flags.map(([name, value]) => flagWord(name, String(value)))].join(" ");

/** The last lines of an answer, and the same facts for `--json`. */
export interface More { lines: string[]; facts: object }

/** What prints under a version. An `error` makes the exit code 1. `way`: the way on in these lines, so no other one prints. */
export interface After extends More { error?: string; way?: Way }

/** A way on after a stop, with the verb of its command. "You can" and `--json` name that verb and no other one. */
export interface AfterStop extends More { verb: "next" | "redo" | "status" }

const requestFlags = (at: string, requestId: string): Flags => [["at", at], ["request", requestId]];

export const nextCommand = (view: SwipeView, requestId: string): string =>
  view.at ? commandOf("next", view, requestFlags(view.at, requestId)) : commandOf("status", view);

/** The price, and the one exact command that says yes to it. */
export function offerLines(view: SwipeView, quote: MegaQuote, requestId: string, verb: string, flags: Flags): More {
  if (!view.at) return wentOnLines(view);
  const command = commandOf(verb, view, [...flags, ["quote", quote.id], ...requestFlags(view.at, requestId)]);
  return { lines: [priceLine(quote), "Say yes with exactly this command:", command], facts: { quote, command } };
}

/** The flags of a redo, so that the same one can be run again. */
export const redoFlags = ({ version, note, more }: Redo): Flags => [
  ["version", version], ...(note ? [["note", note] as const] : []),
  ...(more ? [["more", more.person] as const, ...(more.look === "normal" ? [] : [["look", more.look] as const])] : []),
];

/**
 * After a stop: the command that runs the step again as it was asked for, or its price when it needs a new yes. Both
 * name a new request, so the same line sent two times makes one run.
 */
export function wayOnLines(view: SwipeView, step: string, { view: offer, quote, redo }: WayOn, requestId: string): AfterStop {
  if (offer.swipeId !== view.swipeId || !offer.at) return wentOnLines(view);
  // A lost file can put another step first. A stopped redo can still run before a later step.
  const numberOf = (id: string) => view.steps.find(one => one.id === id)?.n ?? Infinity;
  if (view.next && view.next !== step && (!redo || numberOf(view.next) < numberOf(step))) {
    if (!view.at) return wentOnLines(view);
    const command = nextCommand(view, requestId);
    return { verb: "next", lines: [`Go on with ${titleOf(view, view.next)} first:`, command], facts: { command } };
  }
  const verb = redo ? "redo" : "next";
  const words = redo ? `redo ${step}` : "next";
  const flags: Flags = redo ? redoFlags(redo) : [];
  if (quote) return { verb, ...offerLines(offer, quote, requestId, words, flags) };
  const command = commandOf(words, offer, [...flags, ...requestFlags(offer.at, requestId)]);
  return { verb, lines: ["Run this step again with:", command], facts: { command } };
}

/** A version that waits for the member: the form of the free change that goes on. `say` names the text of a voice that is wrong. */
export function choiceLines(view: SwipeView, step: string, say: string): Way {
  const field = say.includes("sample text") && !say.includes("description") ? "sample_text" : "description";
  const flags = step === "voice" ? `--voice <person> --field ${field} --words '<new words>'` : "--picture <name> --pick <the face, or 1 or 2 for a place>";
  const form = `${commandOf(`change ${step}`, view, [["version", versionOf(view, step)]])} ${flags}`;
  return { verb: null, lines: [`This is free, then go on with next: ${form}`], facts: { choose: form } };
}

/** After a stop that the swipe is past already. */
export function wentOnLines(view: SwipeView): AfterStop {
  const command = commandOf("status", view);
  return { verb: "status", lines: ["The swipe went on after that. See where it is now:", command], facts: { command } };
}

export function priceLine(quote: MegaQuote): string {
  const price = `This costs at most ${dollars(quote.maxCents)} for steps 1 to 10, and at most ${dollars(quote.mediaMaxCents)} for voices and pictures. You pay only what your providers bill.`;
  return quote.fake ? `${price} This is a test: nothing is spent.` : price;
}

function spentLines({ spent, film }: SwipeView): string[] {
  const filmed = film ? [filmMoney(film)] : [];
  if (!spent) return filmed;
  const more = [
    ...(spent.mediaCents > 0 ? [`${dollars(spent.mediaCents)} of at most ${dollars(spent.mediaMaxCents)} for voices and pictures`] : []),
    ...(spent.earlierCents > 0 ? [`${dollars(spent.earlierCents)} before this yes`] : []),
    ...(spent.fake ? ["a test, no real money"] : []),
  ];
  return [
    [`Spent ${dollars(spent.aiCents)} of at most ${dollars(spent.aiMaxCents)}`, ...more].join(" · "),
    ...(spent.aboveCents > 0 ? [`A provider billed ${dollars(spent.aboveCents)} more than the most that we expected for a call. That is in what you spent.`] : []),
    ...(spent.earlierAboveCents > 0 ? [`A provider billed ${dollars(spent.earlierAboveCents)} more than the most that we expected for a call of an earlier yes. That is in what you spent before this yes.`] : []),
    ...filmed,
  ];
}

/** The steps with paid files take a pick or new words: `CHANGE` of `convex/lib/megaSwipe/change/index.ts`. */
export const CHANGEABLE = ["voice", "pictures"];
/** These are saved whole: `SAVINGS` of `video/engine/mega-swipe/save.ts`. */
export const SAVEABLE = ["breakdown", "strategy", "script", "cast", "shot-plan", "video-prompts"];

/** Steps 1 to 10 are made, and none is old. */
const prepared = (view: SwipeView): boolean => view.steps.filter((step) => step.n <= 10 && step.state === "done").length === 10;

/** What comes next: what "You can" names, the step that it makes, and under it why, a sentence and at most one command. */
interface Due { verb: "next" | "redo" | "sheet"; step: string | null; why?: string; say?: string; command?: string }

/**
 * What the plan asks for next, before a stop counts. This is the list of the reasons, and the first one that holds decides:
 * a new reason is one more line here, and every answer, `--json` and "You can" follow it.
 */
function dueOf(view: SwipeView): Due {
  if (view.cannotFilm) return filmNever(view, view.cannotFilm);
  if (!prepared(view) || !view.planned) return { verb: "next", step: view.next };
  return { verb: "sheet", step: null, say: "The plan is ready. Go on with:", command: commandOf("sheet", view) };
}

const versionOf = (view: SwipeView, id: string): number => view.steps.find((step) => step.id === id)?.version ?? 1;

/** Every step after the breakdown is refused, so only a new breakdown can help. */
const filmNever = (view: SwipeView, why: string): Due => ({
  verb: "redo", step: "breakdown", why, say: "Only if the breakdown is wrong about that, make it again:",
  command: commandOf("redo breakdown", view, [["version", versionOf(view, "breakdown")]]),
});

/** How a swipe goes on. `verb` is null when nothing goes on from here. */
export interface Way extends More { verb: Due["verb"] | "status" | null }

/**
 * The one place that decides which command a member is offered: what is due, and what a stop makes of it.
 *
 * - A stop that waits has its own command, `wayOn`, with its verb, and of the plan only what is wrong prints. Without `wayOn` it is not
 *   known, so no paid command prints: another redo would pay again for an answer that is there.
 * - Nothing offers a step that would stop again.
 */
export function wayOf(view: SwipeView, wayOn: AfterStop | null = null): Way {
  if (view.filmed || view.film) return filmWay(view);
  const due = dueOf(view);
  const why = due.why ? [due.why] : [];
  if (view.stopped && !view.stopped.final) {
    return wayOn ? { verb: wayOn.verb, lines: [...why, ...wayOn.lines], facts: { ...closed(null, why).facts, ...wayOn.facts } }
      : closed("status", [...why, "This swipe waits after a stop. How to go on is not in this answer, so ask for it with:"], commandOf("status", view));
  }
  if (view.stopped && view.stopped.step === due.step) return closed(null, why);
  if (why.length > 0) return closed(due.verb, [...why, ...(due.say ? [due.say] : [])], due.command);
  return { verb: due.verb, lines: due.command ? [due.say ?? "Go on with:", due.command] : [], facts: due.command ? { command: due.command } : {} };
}

/** After "Shoot it" no step is made or changed any more. How the film stands says how it goes on. */
function filmWay({ filmed, film, ...view }: SwipeView): Way {
  const go = film ? filmLines(film, (verb, flags) => commandOf(verb, view as SwipeView, flags)) : [];
  return { verb: null, lines: [...go, ...(filmed ? [filmed] : [])], facts: { ...(filmed ? { why: filmed } : {}), ...(film ? { go } : {}) } };
}

/** The plain way is closed. `--json` has the same sentences as the text. */
const closed = (verb: Way["verb"], says: string[], command?: string): Way =>
  ({ verb, lines: [...says, ...(command ? [command] : [])], facts: { ...(says.length > 0 ? { why: says.join(" ") } : {}), ...(command ? { command } : {}) } });

/** `shown`: the version that prints. Without it a whole swipe prints. `way`: the way on that prints with it. */
export function canDo(view: SwipeView, shown: Pick<Shown, "step" | "inUse"> | null = null, { verb }: Pick<Way, "verb"> = wayOf(view)): string[] {
  const step = shown?.inUse ? shown.step : undefined;
  // Of an ad that cannot be filmed only the breakdown is made again, so "redo" stands for no other step. A step that
  // stopped has no plain redo: after a final stop it would stop again, and else `status` has the command that goes on.
  const mayRedo = step !== undefined && (!view.cannotFilm || step === "breakdown") && view.stopped?.step !== step;
  const last = shown && view.cannotFilm && verb === "redo" ? null : verb;
  if (view.filmed || view.film) return [];
  return [
    ...(step && CHANGEABLE.includes(step) ? ["change"] : []),
    ...(step && SAVEABLE.includes(step) ? ["save"] : []),
    ...(mayRedo && last !== "redo" ? ["redo"] : []),
    ...(view.undo ? ["undo"] : []),
    ...(last ? [last] : []),
    // The film can also be priced without a look at the sheet.
    ...(last === "sheet" ? ["film"] : []),
  ];
}

const canLine = (can: string[]): string[] => (can.length > 0 ? [`You can: ${can.join(" · ")}`] : []);

/**
 * The way on that prints with one version of a step. The breakdown of an ad that cannot be filmed says why in its own
 * note. A step whose run waits after a stop names the status. After the film each version says that it
 * was filmed, and Film and Edit say themselves how the film goes on.
 */
export const wayWith = (view: SwipeView, { step, inUse }: Pick<Shown, "step" | "inUse">): More => {
  if (view.filmed || view.film) return view.filmed && step !== "film" && step !== "edit" ? { lines: [view.filmed], facts: { why: view.filmed } } : { lines: [], facts: {} };
  const waits = view.stopped?.step === step && !view.stopped.final;
  return inUse && (waits || (view.cannotFilm ? step !== "breakdown" : step === "video-prompts")) ? wayOf(view) : { lines: [], facts: {} };
};

export const titleOf = (view: SwipeView, id: string): string => view.steps.find((one) => one.id === id)?.title ?? id;

const stepLine = (view: SwipeView, id: string, tail: string): string =>
  `Step ${view.steps.find((one) => one.id === id)?.n ?? "?"} of ${view.steps.length} · ${titleOf(view, id)} · ${tail}`;

/** A breakdown has up to 100 pictures, and the faces of all people can be 40. So many files are one line. */
const savedLines = (saved: string[]): string[] => (saved.length > 10 ? [`Saved: ${saved.length} files in ${path.dirname(saved[0])}`] : saved.map((file) => `Saved: ${file}`));

/**
 * One version of a step. `allNotes` prints each note, and not only the first one. `way`: the way on that the caller prints
 * under it, after a stop. Without it the one of the swipe prints.
 */
export function shownLines(view: SwipeView, shown: Shown, saved: string[], allNotes: boolean, way: Way | null = null): string[] {
  const { verb } = way ?? wayOf(view);
  const now = view.steps.find((step) => step.id === shown.step)?.state;
  const old = now === "old";
  const state = !shown.inUse ? "an earlier version" : old ? "old" : now === "open" ? "not complete" : (now === "running" && BEING[shown.step]) || "done";
  const [first, ...rest] = shown.notes.map((note) => outsideLine(note, 400));
  return [
    stepLine(view, shown.step, `${state} · version ${shown.version}`),
    ...(shown.note ? [`You asked for: ${outsideLine(shown.note, 400)}`] : []),
    ...(shown.text ? outsideBlock(shown.text) : []),
    ...savedLines(saved),
    ...(shown.missing ? [`${shown.missing} ${shown.missing > 1 ? "files" : "file"} of this version ${shown.missing > 1 ? "are" : "is"} missing.${shown.inUse && now === "open" && verb === "next" ? " Go on with next to get what is missing." : ""}`] : []),
    ...(first ? [`Look at: ${first}`] : []),
    ...(allNotes ? rest.map((note) => `Look at: ${note}`) : rest.length > 0 ? [`${rest.length} more to look at: ${commandOf(`show ${shown.step}`, view)}`] : []),
    ...(old ? [`An earlier step changed after this one was made.${view.cannotFilm ? "" : " Go on with next to make it again."}`] : []),
    ...spentLines(view),
    ...canLine(canDo(view, shown, { verb })),
    ...(way ? [] : wayWith(view, shown).lines),
  ];
}

/** `wayOn`: how to go on after the stop of this swipe. */
export function statusLines(view: SwipeView, wayOn: AfterStop | null = null): string[] {
  const words = { done: "done", old: view.cannotFilm ? "old" : "old, it is made again", open: "not complete yet", running: "being made now", todo: "not made yet" };
  return [
    namesLine(view),
    ...view.steps.map(({ n, title, state, version, notes }) =>
      [`${String(n).padStart(2)} · ${title} · ${words[state]}`, ...(version === null ? [] : [`version ${version}`]), ...(notes > 0 ? [`${notes} to look at`] : [])].join(" · ")),
    ...(view.stopped ? [stepLine(view, view.stopped.step, "stopped"), view.stopped.say] : []),
    ...spentLines(view),
    ...(view.running ? [] : canLine(canDo(view, null, wayOf(view, wayOn)))),
    ...(view.running ? [] : wayOf(view, wayOn).lines),
  ];
}

export const stoppedLines = (view: SwipeView, step: string, say: string): string[] => [namesLine(view), stepLine(view, step, "stopped"), say, ...spentLines(view)];

export const workingLines = (view: SwipeView, command: string): string[] => [
  `${view.running ? stepLine(view, view.running.step, "still working") : "Still working"}. It goes on without you.`,
  `Go on with: ${command}`,
];

/** A plain file name of ours for a file that the server names. */
export const safeName = (name: string): string => path.basename(name).replace(/[^\p{L}\p{N}._-]+/gu, "-").replace(/^[.-]+/, "") || "file";

/** Where the files of one version go, under the brand's output folder. */
export function savePlan(folder: string, view: SwipeView, shown: Shown): { folders: string[]; files: { url: string; to: string }[]; text: string | null } {
  const dirOf = ({ step, version }: Pick<Shown, "step" | "version">) => path.join(folder, "swipes", safeName(view.swipeId), `${step}-v${version}`);
  const files = [shown, ...(shown.also ?? [])].flatMap((part) => part.files.map(({ name, url }, i) => ({ url, to: path.join(dirOf(part), `${i + 1}-${safeName(name)}`) })));
  const text = shown.text.length > MOST_PRINTED_CHARS ? path.join(dirOf(shown), `${shown.step}.txt`) : null;
  return { folders: [...new Set([...files.map(({ to }) => to), ...(text ? [text] : [])].map((to) => path.dirname(to)))], files, text };
}
