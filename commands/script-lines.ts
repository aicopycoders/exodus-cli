/**
 * What `exodus script` prints (script.ts sends the calls). Hooks, scripts and names come from bots and from the brand,
 * so they print as outside text.
 */
import { changeName, versionChoices, outputOf, type ScriptRunKind } from "../lib/script-kinds.js";
import { outsideBlock, outsideLine } from "../lib/outside-text.js";
import { IDEAS_HELP, ideaLines, type IdeaLine } from "./script-ideas.js";
import { shellWord } from "./video-job-ad.js";
import { money } from "./video-job-quote.js";

export const COMMAND = "exodus script";

export const HOOKS_HELP = `exodus script hooks [options]
  Writes about ten hooks. Every option can be left out.
    --for-ad <@file|runId#number>  Get new openings. Leave a blank line after the first paragraph. Your ad stays unchanged.
                                  Leave out --idea, --structure and --follow-ad.
    --more <runId>           Ten more like the starred hooks in that chat, with the same bot and product
    --pick 2,5               With --more, use these numbers in place of stars
    --notes <text|@file>     With --more, tell the bot what to change
    --idea <text>            What the ad is about
    --hook-words <text>      Words to follow, such as a saved idea’s hook in @hook.txt
    --structure <name>       For example 'Timeline', or 'Timeline > Positive (1st Person)'
    --awareness <level>      unaware, problem-aware, solution-aware, product-aware, most-aware
    --funnel <step>          tof, mof or bof
    --follow-ad <text>       One whole ad to follow in place of a structure
    --own-rules <text>       Your rules for this run only
    --bot <name>             Ad Hook Bot (default), Mario or Marcio
    --model <id>             Default: the bot's own model`;

const HELP = {
  check: `exodus script check [--product <name>] [--product-id <id>] [--json [--texts]]
  See what this brand has and what it needs for ideas, hooks, outlines and scripts. Free.
  Choose a product by name or id. Leave both out to see the choices.
  Add --texts to --json for saved facts, offers, buyer names and reasons with their stars.`,
  save: `exodus script save facts|offers|ad --file <file> --brand <slug> [--product-id <id>] [--json]
  Free. Facts are one per line. Offers are a JSON list like [{"name":"Pair","text":"Two for one","default":true}].
  Use the brand from script check. Save only your own ads, one per file.
  To replace facts or offers, review both versions first, then use the printed command with --replace <mark>.`,
  hooks: HOOKS_HELP,
  outline: `exodus script outline --hook <text> [--idea <text>] [--notes <text>] [--model <id>]
  Get editable beats for one ad. Only your OpenRouter or Anthropic key is needed.
  Edit the beats and pass them to script write with --outline @beats.txt.`,
  write: `exodus script write --sheet <id> [--change @file] [--quote <id>] [--no-wait] [--json]
  Get a price first. Accept it to write and save a script, lyrics or screen words. A requested change is a new purchase.

  exodus script write [options]
  Writes whole scripts, at most 12 in one run. One ad from flags, or a list of ads from a file.
  From an idea, start with exodus script hooks and pick a first line before paying for scripts.
  Go straight to write if you have a first line or want to skip hooks. Each run has its own price.
    --idea <text>            What the ad is about. An ad needs an idea, a hook, or both
    --hook <text>            The first line, word for word
    --outline <text|@file>   Optional beats, one per line. You can write your own
    --god-tier <1-16>        Apply the format to --idea. Include the cast in the idea.
    --follow-ad <text>       Follow another ad’s beats only. Use @file instead of --structure.
    --structure <name>       For example 'Timeline > Positive (1st Person)'
    --awareness <level>      unaware, problem-aware, solution-aware, product-aware, most-aware
    --buyer <name>           One of the brand's buyers
    --mechanism <name>       One of the brand's mechanisms
    --offer <name>           One of the brand's offers. Without it the one used first goes
    --bot <name>             Mario, Marcio, Infinite Ad, Ad Script or Maria. Repeat it for more bots
    --model <id>             Default: each bot's own model. Repeat it for more models
    --count <n>              Scripts by each bot on each model. Default: 1
    --ads-file <file>        A JSON list in place of the flags above. Each ad has its own choices:
                             [{"idea": "...", "hook": "...", "outline": "...", "structure": "...", "awareness": "...", "buyer": "...",
                               "mechanism": "...", "offer": "...", "bots": ["Mario"], "models": [], "count": 1}]`,
  versions: `exodus script versions (--of <runId>#<number> | --ad @file) --change <id>[=<value>]
  Use a finished script or an ad file. Each --change makes a separate version.
  Repeat --bot <name> or --model <id> for more writers. Default is Mario on his usual model.
  --count <n> makes that many per change, bot and model. Default is 1. At most 12 scripts.
  Give length a value and offer a saved offer name. For other choices leave the value
  out for the bot to decide, or use your own words. Fixed changes take no value.
${versionChoices.map(c => "    " + c.id + " · " + c.name + (c.fixed ? " (fixed)" : "  " + c.options.map(o => o.id).join(", "))).join("\n")}
  Example: --change length=half --change actor --change angle=@file --change simplify`,
  ideas: IDEAS_HELP,
  show: `exodus script show <runId> --sheet <id> [--wait] [--json]
  exodus script show [runId] [--wait] [--brand <slug>] [--open <script number>]
  Shows every hook, outline, script or idea of a run, and what it cost. Without an id: your newest run on this brand.
    --wait                   Wait until the run is done
    --brand <slug>           Use this brand for this call only
    --open <script number>   Open a script that has a text in the Copy Editor`,
} as const;
const SHARED = `For hooks, outline, write, versions and ideas:
    --product <name>         Needed only when the brand has more than one product
    --facts-file <file>      Short facts as text or product.json (versions use saved facts)
    --quote <id>             Starts the run at the price you saw. The first answer prints the whole command
    --no-wait                With --quote only, print the run's page and wait command at once and exit 0

They show the usual price and the most it can cost first, and start nothing. The same --quote never starts two runs.
A <text> can be @file: the text of that file, word for word. --json prints one JSON line.
Exit codes: 0 done or started with --no-wait, 1 refused or stopped, 2 still working (go on with the command it prints).`;

export const helpText = `exodus script — Write ad hooks and scripts with Luke's bots, price first\n\n${Object.values(HELP).join("\n\n")}\n\n${SHARED}`;
export type Action = keyof typeof HELP;
export const isPress = (action: Action): action is ScriptRunKind => Object.hasOwn(outputOf, action);
export const isAction = (word: string | undefined): word is Action => word !== undefined && Object.hasOwn(HELP, word);
export function subcommandHelp(): string | null {
  const action = process.argv[3];
  if (!isAction(action)) return null;
  if (action === "versions") return HELP.versions +
    "\n  For new openings, use script hooks --for-ad <@file|runId#number>." +
    "\n  Not available yet: structure, mechanism, beats, blocks, positioning and awareness.\n\n" + SHARED;
  return isPress(action) ? `${HELP[action]}\n\n${SHARED}` : HELP[action];
}

// The answers of the server (`convex/lib/scriptwriter/wire.ts`), copied: the CLI ships on its own.
interface Price { usualCents: number; highestCents: number; runOnCents: number }
interface ChatPrice { bot: string; model: string; usualCents: number; highestCents: number }
type Provider = "openrouter" | "anthropic";
type ChatState = "waiting" | "sending" | "answered" | "finished" | "asked" | "refused" | "uncertain" | "maybe-paid" | "failed";

export interface AdChoices {
  change?: string; of?: string;
  outline?: string;
  idea?: string; hook?: string; followAd?: string; godTier?: number; structure?: string; awareness?: string; buyer?: string; mechanism?: string; offer?: string;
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
    id: string; kind: ScriptRunKind; state: "queued" | "running" | "finished" | "failed" | "dead";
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

type Kind = (typeof outputOf)[ScriptRunKind];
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
const OTHER_WORDS: Record<Exclude<Kind, "scripts">, Partial<Record<ChatState, string>>> = {
  outline: { asked: "the bot asked a question instead of writing an outline", uncertain: "check the outline, it may be incomplete" },
  hooks: {
    asked: "the bot wrote no hooks", refused: "the bot refused to write them",
    uncertain: "check these: the bot stopped early, so they may not be its last or not all of them",
  },
  ideas: {
    asked: "no ideas came back", refused: "the model refused to find ideas",
    uncertain: "check these: they are paid for, and they are not in the idea list",
  },
};
const stateWords = (kind: Kind, state: ChatState): string => (kind === "scripts" ? undefined : OTHER_WORDS[kind]?.[state]) ?? STATE_WORDS[state] ?? outsideLine(state);
/** The bot is done with this script and left a text, so it opens in the Copy Editor (`openScript` of the server). */
const opens = ({ state, text }: RunView["run"]["scripts"][number]): boolean => !!text && !["waiting", "sending", "answered"].includes(state);
const RUN_WORDS: Record<RunView["run"]["state"], string> = {
  queued: "waiting to start", running: "running", finished: "finished", failed: "stopped", dead: "stopped: it went silent",
};

/** With `runOnCents` the "highest" is only what the run usually stays under: a bot that does not stop by itself can pass it. */
const usualAndHighest = ({ usualCents, highestCents }: Pick<Price, "usualCents" | "highestCents">, runOnCents: number): string =>
  `usual ${money(usualCents)}, ${runOnCents > 0 ? "usually under" : "highest"} ${money(highestCents)}`;
const list = (names: string[]): string => names.map((name) => outsideLine(name)).join(", ");

type Product = { id: string; name: string };
export interface CheckAnswer {
  brand: { slug: string; name: string };
  product: Product | { pick: Product[] } | null;
  facts: number | null;
  offers: number | null;
  mechanisms: number;
  buyers: number;
  rules: number;
  bestAds: { own: number; borrowed: number; unknown: number };
  sources: { id: string; on: boolean; has: number }[];
  missing: { ideas: string[]; outline: string[]; hooksAndScripts: string[] };
  next: "product" | "facts" | "key" | null;
  optional: string[];
}

export function checkLines(answer: CheckAnswer): string[] {
  const { brand, product, bestAds, missing, next } = answer;
  const named = ({ name, id }: Product) => `${outsideLine(name)} (${outsideLine(id)})`;
  const needs = (items: string[]) => items.length ? "need " + list(items) : "ready";
  const step = { product: product ? "pick a product" : "add a product", facts: "add facts", key: "add a key in Settings" };
  return [
    `Brand: ${outsideLine(brand.name)} (${outsideLine(brand.slug)})`,
    ...(!product ? ["Product: none"] : "pick" in product ? ["Pick a product:", ...product.pick.map(named)] : ["Product: " + named(product)]),
    `Facts: ${answer.facts ?? "pick a product first"}`, `Offers: ${answer.offers ?? "pick a product first"}`,
    `Mechanisms: ${answer.mechanisms}`, `Buyers: ${answer.buyers}`, `Rules: ${answer.rules}`,
    `Best ads: ${bestAds.own} own, ${bestAds.borrowed} borrowed, ${bestAds.unknown} unknown`,
    ...answer.sources.map(({ id, on, has }) => id === "matrix" ? `Gaps (matrix): ${has ? "ready" : "add best ads"}, ${has} best ${has === 1 ? "ad" : "ads"}` :
      id === "stories" ? `Stories: ${answer.facts ? "ready" : "add facts"}, ${has} shows` :
      id === "niches" ? `Niches: ${!has ? "add a buyer" : answer.facts ? "ready" : "add facts"}, ${has} ${has === 1 ? "buyer" : "buyers"}` :
      `${outsideLine(id)}: ${on ? "on" : "off"}, ${has}`),
    "Ideas: " + needs(missing.ideas),
    "Outline: " + needs(missing.outline),
    "Hooks and scripts: " + needs(missing.hooksAndScripts),
    "Optional: " + (list(answer.optional) || "nothing missing"),
    "Next: " + (next ? step[next] : "nothing"),
  ];
}

const botOn = ({ bot, model }: { bot: string; model?: string }): string => [bot, ...(model ? [model] : [])].map((name) => outsideLine(name)).join(" on ");
export const isOpen = ({ run }: RunView): boolean => run.state === "queued" || run.state === "running";
export const showCommand = (runId: string, rest = ""): string => `${COMMAND} show ${shellWord(runId)}${rest}`;

const KIND_WORDS = { hooks: "Hook", scripts: "Script", ideas: "Idea", outline: "Outline" } as const;
/** The one chat of a run that writes no scripts. */
const CHAT_WORDS = { hooks: "Hooks", ideas: "Ideas", outline: "Outline" } as const;

/** The price of a run that was not started, and the one command that starts it. */
export function quoteLines(runKind: ScriptRunKind, { brand, quote, missing }: QuoteAnswer, command: string, ads?: AdChoices[]): string[] {
  const kind = outputOf[runKind];
  const lines = [`Brand: ${outsideLine(brand)}`];
  let number = 0;
  const { highestCents, runOnCents } = quote;
  quote.ads.forEach((ad, i) => {
    if (kind === "ideas" && quote.ads.length > 1) lines.push(`Part ${i + 1}`);
    if (kind === "scripts") lines.push(`Ad ${i + 1}: ${ad.scripts.length} ${ad.scripts.length === 1 ? "script" : "scripts"} · ${usualAndHighest(ad, runOnCents)}`);
    // Numbered as `show` numbers them.
    for (const script of ad.scripts) lines.push(`  ${kind === "scripts" ? `Script ${++number}` : CHAT_WORDS[kind]} · ${botOn(script)} · ${usualAndHighest(script, runOnCents)}`);
    lines.push(`  The bot gets: ${list(ad.sends)}`);
    const choices = ads?.[i];
    if (choices) {
      const unused = [];
      if (!missing.includes("buyers") && !choices.buyer?.trim()) unused.push('buyer (--buyer or "buyer" in the ads file)');
      if (!missing.includes("mechanisms") && !choices.mechanism?.trim()) unused.push('reason why it works (--mechanism or "mechanism" in the ads file)');
      if (unused.length) lines.push(`  Saved but unused in this ad: ${unused.join(", ")}.`);
    }
    if (ad.notSent.length > 0) {
      lines.push(kind === "ideas" ? `  Not sent: ${list(ad.notSent)}.` : `  Not found, so not sent: ${list(ad.notSent)}. Check the name before you pay.`);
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
  if (ad.change) return outsideLine(`Version ${number} · ${changeName(ad.change)}${ad.of ? " · from " + ad.of : ""}`);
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
  const kind = outputOf[run.kind];
  const lines = [
    `Brand: ${outsideLine(view.brand)}`,
    `${KIND_WORDS[kind]} run ${outsideLine(run.id)}: ${RUN_WORDS[run.state] ?? outsideLine(run.state)}${run.state === "finished" && run.error ? ", but not as planned" : ""}`,
  ];
  if (run.error) lines.push(outsideLine(run.error));
  if (run.hooks?.length) {
    lines.push(`${run.hooks.length} hooks. Show the member every one, word for word:`, ...numbered(run.hooks), ...markLines(run.hooks));
  }
  if (run.ideas?.length) lines.push(`${run.ideas.length} new ideas, all in the idea list:`, ...ideaLines(run.ideas));
  let ad = 0;
  for (const script of run.scripts) {
    if (kind === "ideas" && run.scripts.length > 1) {
      const keys = (run.ideas ?? []).filter((idea) => (idea.part ?? 1) === script.number).map((idea) => outsideLine(idea.key));
      lines.push(`Part ${script.number}${keys.length ? " · " + keys.join(", ") : ""}`);
    }
    // The one chat of a hook or ideas run has nothing to say once its work is there, unless a part of it needs a word. A
    // text here is a paid reply that is in no list.
    if (kind !== "scripts" && script.state === "finished" && !script.error && !script.text) continue;
    if (kind === "scripts" && script.ad !== ad) {
      ad = script.ad;
      if (run.ads[ad - 1]) lines.push(adLine(run.ads[ad - 1], ad));
    }
    lines.push(`${kind === "scripts" ? `Script ${script.number}` : CHAT_WORDS[kind]} · ${botOn(script)} · ${stateWords(kind, script.state)}`);
    if (script.error) lines.push(outsideLine(script.error));
    if (kind === "scripts" && opens(script) && script.state !== "finished" && script.state !== "uncertain") lines.push("The text it left may not be the whole script. Read it before you use it.");
    lines.push(...outsideBlock(script.text));
    if (script.said) lines.push(kind === "outline" ? "What the bot said instead of an outline:"
      : `What the bot said, which is no ${kind === "scripts" ? "script" : "list of hooks"}:`, ...outsideBlock(script.said));
    if (script.copyId) lines.push(`It is in the Copy Editor: exodus copy open ${shellWord(script.copyId)}`);
  }
  lines.push(costLine(run));
  if (kind === "scripts" && run.scripts.some((script) => opens(script) && !script.copyId)) {
    lines.push(`To edit a script in the Copy Editor: ${showCommand(run.id, " --open <script number>")}`);
  }
  return lines;
}
