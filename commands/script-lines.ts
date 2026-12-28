/**
 * What `exodus script` prints (script.ts sends the calls). Hooks, scripts and names come from bots and from the brand,
 * so they print as outside text.
 */
import { outsideBlock, outsideLine } from "../lib/outside-text.js";
import { ideaLines, type IdeaLine } from "./script-ideas.js";
import { shellWord } from "./video-job-ad.js";
import { money } from "./video-job-quote.js";

export const COMMAND = "exodus script";

// The answers of the server (`convex/lib/scriptwriter/wire.ts`), copied: the CLI ships on its own.
interface Price { usualCents: number; highestCents: number; runOnCents: number }
interface ChatPrice { bot: string; model: string; usualCents: number; highestCents: number }
type Provider = "openrouter" | "anthropic";
type ChatState = "waiting" | "sending" | "answered" | "finished" | "asked" | "refused" | "uncertain" | "maybe-paid" | "failed";

export interface AdChoices {
  idea?: string; hook?: string; structure?: string; awareness?: string; buyer?: string; mechanism?: string; offer?: string;
  bots: string[]; models?: string[]; count?: number;
}
export interface QuoteAnswer {
  brand: string;
  quote: Price & { quoteId: string; provider: Provider; ads: (Price & { scripts: ChatPrice[]; sends: string[]; notSent: string[] })[] };
  missing: string[];
  textsVersion: string;
}
export interface StartAnswer { brand: string; runId: string; repeated: boolean }
export interface RunView {
  brand: string;
  run: {
    id: string; kind: "hooks" | "write" | "ideas"; state: "queued" | "running" | "finished" | "failed" | "dead";
    createdAt: number; endedAt?: number; textsVersion: string;
    ads: AdChoices[];
    quote: Price & { provider: Provider; ads: Price[] };
    costs: { paidCents: number; maybePaidCents: number };
    error?: string;
    /** `text` is the member's own where `original` holds the bot's. An older server sends neither that nor the stars. */
    hooks?: HookLine[];
    ideas?: IdeaLine[];
    /** `said`: what the bot answered in place of a script or of hooks. An older server does not send it. */
    scripts: {
      number: number; ad: number; bot: string; model?: string; state: ChatState; text?: string; said?: string; hook?: string; error?: string;
      copyId?: string; paidCents: number; maybePaidCents: number;
    }[];
  };
}
interface HookLine { number: number; text: string; original?: string; starred?: boolean }
export interface OpenAnswer { brand: string; copyId: string; repeated: boolean }

type Kind = RunView["run"]["kind"];
const STATE_WORDS: Record<ChatState, string> = {
  waiting: "waiting",
  sending: "being written",
  answered: "being written",
  finished: "finished",
  asked: "the bot asked something and wrote no script",
  refused: "the bot refused to write it",
  uncertain: "check this one: it may not be a whole script, or it does not open with the chosen hook",
  "maybe-paid": "broke off after it was sent. It may have been charged, and it is never sent again by itself",
  failed: "stopped before it was done",
};
/** What a run that writes no scripts says in place of a word on scripts. */
const OTHER_WORDS: Record<Exclude<Kind, "write">, Partial<Record<ChatState, string>>> = {
  hooks: {
    asked: "the bot wrote no hooks", refused: "the bot refused to write them",
    uncertain: "check these: the bot stopped early, so they may not be its last or not all of them",
  },
  ideas: {
    asked: "no ideas came back", refused: "the model refused to find ideas",
    uncertain: "check these: they are paid for, and they are not in the idea list",
  },
};
const stateWords = (kind: Kind, state: ChatState): string => (kind === "write" ? undefined : OTHER_WORDS[kind]?.[state]) ?? STATE_WORDS[state] ?? outsideLine(state);
/** The bot is done with this script and left a text, so it opens in the Copy Editor (`openScript` of the server). */
const opens = ({ state, text }: RunView["run"]["scripts"][number]): boolean => !!text && !["waiting", "sending", "answered"].includes(state);
const RUN_WORDS: Record<RunView["run"]["state"], string> = {
  queued: "waiting to start", running: "running", finished: "finished", failed: "stopped", dead: "stopped: it went silent",
};

/** With `runOnCents` the "highest" is only what the run usually stays under: a bot that does not stop by itself can pass it. */
const usualAndHighest = ({ usualCents, highestCents }: Pick<Price, "usualCents" | "highestCents">, runOnCents: number): string =>
  `usual ${money(usualCents)}, ${runOnCents > 0 ? "usually under" : "highest"} ${money(highestCents)}`;
const list = (names: string[]): string => names.map((name) => outsideLine(name)).join(", ");
const botOn = ({ bot, model }: { bot: string; model?: string }): string => [bot, ...(model ? [model] : [])].map((name) => outsideLine(name)).join(" on ");
export const isOpen = ({ run }: RunView): boolean => run.state === "queued" || run.state === "running";
export const showCommand = (runId: string, rest = ""): string => `${COMMAND} show ${shellWord(runId)}${rest}`;

const KIND_WORDS = { hooks: "Hook", write: "Script", ideas: "Idea" } as const;
/** The one chat of a run that writes no scripts. */
const CHAT_WORDS = { hooks: "Hooks", ideas: "Ideas" } as const;

/** The price of a run that was not started, and the one command that starts it. */
export function quoteLines(kind: RunView["run"]["kind"], { brand, quote, missing }: QuoteAnswer, command: string): string[] {
  const lines = [`Brand: ${outsideLine(brand)}`];
  let number = 0;
  const { highestCents, runOnCents } = quote;
  quote.ads.forEach((ad, i) => {
    if (kind === "write") lines.push(`Ad ${i + 1}: ${ad.scripts.length} ${ad.scripts.length === 1 ? "script" : "scripts"} · ${usualAndHighest(ad, runOnCents)}`);
    // Numbered as `show` numbers them.
    for (const script of ad.scripts) lines.push(`  ${kind === "write" ? `Script ${++number}` : CHAT_WORDS[kind]} · ${botOn(script)} · ${usualAndHighest(script, runOnCents)}`);
    lines.push(`  The bot gets: ${list(ad.sends)}`);
    if (ad.notSent.length > 0) {
      lines.push(kind === "ideas" ? `  Nothing to read yet, so the ideas come from the rest: ${list(ad.notSent)}.` : `  Not found, so not sent: ${list(ad.notSent)}. Check the name before you pay.`);
    }
  });
  if (missing.length > 0) lines.push(`This brand does not have these yet, so the bot goes without them: ${list(missing)}.`);
  lines.push(
    `Total price: ${usualAndHighest(quote, runOnCents)}${runOnCents > 0 ? `, at most ${money(highestCents + runOnCents)}` : ""}, on your ${quote.provider === "openrouter" ? "OpenRouter" : "Anthropic"} key.`,
    `The run stops before a call that could pass ${money(highestCents)}.${runOnCents > 0 ? ` Only if a bot does not stop by itself can it cost more, and then at most ${money(highestCents + runOnCents)}.` : ""}`,
    "Nothing was started and nothing was spent. The price is good for 30 minutes.",
    "Only after a clear yes to this price, run exactly this command:",
    command,
  );
  return lines;
}

/** What was paid, beside the price of the yes. */
function costLine({ costs, quote }: RunView["run"]): string {
  const most = quote.highestCents + quote.runOnCents;
  const paid = `Paid ${money(costs.paidCents)}${costs.maybePaidCents > 0 ? `, and up to ${money(costs.maybePaidCents)} more that may have been charged` : ""}.`;
  const price = quote.runOnCents > 0 ? `The price was usually under ${money(quote.highestCents)}, at most ${money(most)}.` : `The highest price was ${money(most)}.`;
  return `${paid} ${price}${costs.paidCents + costs.maybePaidCents > most + 0.5 ? " This is more than the highest price: tell the member, and report it with exodus feedback." : ""}`;
}

function adLine(ad: AdChoices, number: number): string {
  const choices = (["idea", "hook", "structure", "awareness", "buyer", "mechanism", "offer"] as const).flatMap((name) => (ad[name] ? [`${name} "${outsideLine(ad[name], 80)}"`] : []));
  return `Ad ${number}: ${choices.join(", ")}`;
}

const numbered = (hooks: Pick<HookLine, "number" | "text">[]): string[] => outsideBlock(hooks.map(({ number, text }) => `${number}. ${text}`).join("\n"));

/** What the member did with the hooks on the run's page. */
function markLines(hooks: HookLine[]): string[] {
  const names = (some: HookLine[]) => some.map(({ number }) => `hook ${number}`).join(", ");
  const starred = hooks.filter((hook) => hook.starred);
  const changed = hooks.flatMap((hook) => (hook.original === undefined ? [] : [{ ...hook, text: hook.original }]));
  return [
    ...(starred.length ? [`The member starred on the page: ${names(starred)}.`] : []),
    ...(changed.length ? [`The member changed on the page: ${names(changed)}. The words above are theirs, so use those. The bot wrote:`, ...numbered(changed)] : []),
  ];
}

/** A run as it stands: every hook or script it has, whole, and what it cost. */
export function runLines(view: RunView): string[] {
  const { run } = view;
  const lines = [
    `Brand: ${outsideLine(view.brand)}`,
    `${KIND_WORDS[run.kind]} run ${outsideLine(run.id)}: ${RUN_WORDS[run.state] ?? outsideLine(run.state)}${run.state === "finished" && run.error ? ", but not as planned" : ""}`,
  ];
  if (run.error) lines.push(outsideLine(run.error));
  if (run.hooks?.length) {
    lines.push(`${run.hooks.length} hooks. Show the member every one, word for word:`, ...numbered(run.hooks), ...markLines(run.hooks));
  }
  if (run.ideas?.length) lines.push(`${run.ideas.length} new ideas, all in the idea list:`, ...ideaLines(run.ideas));
  let ad = 0;
  for (const script of run.scripts) {
    // The one chat of a hook or ideas run has nothing to say once its work is there, unless a part of it needs a word. A
    // text here is a paid reply that is in no list.
    if (run.kind !== "write" && script.state === "finished" && !script.error && !script.text) continue;
    if (run.kind === "write" && script.ad !== ad) {
      ad = script.ad;
      if (run.ads[ad - 1]) lines.push(adLine(run.ads[ad - 1], ad));
    }
    lines.push(`${run.kind === "write" ? `Script ${script.number}` : CHAT_WORDS[run.kind]} · ${botOn(script)} · ${stateWords(run.kind, script.state)}`);
    if (script.error) lines.push(outsideLine(script.error));
    if (run.kind === "write" && opens(script) && script.state !== "finished" && script.state !== "uncertain") lines.push("The text it left may not be the whole script. Read it before you use it.");
    lines.push(...outsideBlock(script.text));
    if (script.said) lines.push(`What the bot said, which is no ${run.kind === "write" ? "script" : "list of hooks"}:`, ...outsideBlock(script.said));
    if (script.copyId) lines.push(`It is in the Copy Editor: exodus copy open ${shellWord(script.copyId)}`);
  }
  lines.push(costLine(run));
  if (run.kind === "write" && run.scripts.some((script) => opens(script) && !script.copyId)) {
    lines.push(`To edit a script in the Copy Editor: ${showCommand(run.id, " --open <script number>")}`);
  }
  return lines;
}
