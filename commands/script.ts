/**
 * `exodus script`: Luke's bots write hooks and scripts for the active brand, and a model finds ideas. The messages, the money and the results
 * are the server's (`convex/http/scriptwriter.ts`). This file checks the words of a command and waits for its run.
 *
 * - `hooks`, `write` and `ideas` answer a price and start nothing. The same command with `--quote` starts one run.
 * - A paid command is sent once. When its answer is lost, the same command finds the run it started.
 * - Exit codes: 0 done, 1 refused or stopped, 2 still working.
 */
import { apiGet, apiPost, getDashboardUrl, type ApiResponse } from "../lib/client.js";
import { MemberFileError, readMemberText } from "../lib/member-file.js";
import { outsideLine } from "../lib/outside-text.js";
import { pollCheckFirst } from "../lib/poll.js";
import { runInCliPollScope } from "../lib/telemetry.js";
import { COMMAND, isOpen, quoteLines, runLines, showCommand, type AdChoices, type OpenAnswer, type QuoteAnswer, type RunView, type StartAnswer } from "./script-lines.js";
import { IDEAS_FLAGS, IDEAS_HELP, IDEA_PLACES, placesOf } from "./script-ideas.js";
import { shellWord } from "./video-job-ad.js";
import { expandInputValue } from "./workflow/runFlags.js";

const HELP = {
  hooks: `exodus script hooks [options]
  Writes about ten hooks. Every option can be left out.
    --idea <text>            What the ad is about
    --hook-words <text>      Words the hooks should use
    --structure <name>       For example 'Timeline', or 'Timeline > Positive (1st Person)'
    --awareness <level>      unaware, problem-aware, solution-aware, product-aware, most-aware
    --funnel <step>          tof, mof or bof
    --follow-ad <text>       One whole ad to follow in place of a structure
    --own-rules <text>       Your rules for this run only
    --bot <name>             Ad Hook Bot (default), Mario or Marcio
    --model <id>             Default: the bot's own model`,
  write: `exodus script write [options]
  Writes whole scripts, at most 12 in one run. One ad from flags, or a list of ads from a file.
    --idea <text>            What the ad is about. An ad needs an idea, a hook, or both
    --hook <text>            The first line, word for word
    --structure <name>       For example 'Timeline > Positive (1st Person)'
    --awareness <level>      unaware, problem-aware, solution-aware, product-aware, most-aware
    --buyer <name>           One of the brand's buyers
    --mechanism <name>       One of the brand's mechanisms
    --offer <name>           One of the brand's offers. Without it the one used first goes
    --bot <name>             Mario, Marcio, Infinite Ad, Ad Script or Maria. Repeat it for more bots
    --model <id>             Default: each bot's own model. Repeat it for more models
    --count <n>              Scripts by each bot on each model. Default: 1
    --ads-file <file>        A JSON list in place of the flags above. Each ad has its own choices:
                             [{"idea": "...", "hook": "...", "structure": "...", "awareness": "...", "buyer": "...",
                               "mechanism": "...", "offer": "...", "bots": ["Mario"], "models": [], "count": 1}]`,
  ideas: IDEAS_HELP,
  show: `exodus script show [runId] [--wait] [--open <script number>]
  Shows every hook, script or idea of a run, and what it cost. Without an id: your newest run on this brand.
    --wait                   Wait until the run is done
    --open <script number>   Open a script that has a text in the Copy Editor`,
} as const;
const SHARED = `For hooks, write and ideas:
    --product <name>         Needed only when the brand has more than one product
    --facts-file <file>      Short facts about the product as text, or the product.json of Luke's kit
    --quote <id>             Starts the run at the price you saw. The first answer prints the whole command

They show the usual price and the most it can cost first, and start nothing. The same --quote never starts two runs.
A <text> can be @file: the text of that file, word for word. --json prints one JSON line.
Exit codes: 0 done, 1 refused or stopped, 2 still working (go on with the command it prints).`;

export const helpText = `exodus script — Write ad hooks and scripts with Luke's bots, price first\n\n${HELP.hooks}\n\n${HELP.write}\n\n${HELP.ideas}\n\n${HELP.show}\n\n${SHARED}`;
type Action = keyof typeof HELP;
type Press = Exclude<Action, "show">;
const isAction = (word: string | undefined): word is Action => word !== undefined && Object.hasOwn(HELP, word);
export function subcommandHelp(): string | null {
  const action = process.argv[3];
  if (!isAction(action)) return null;
  return action === "show" ? HELP.show : `${HELP[action]}\n\n${SHARED}`;
}

const BASE = "/api/v2/member/script";
/** Two minutes less than Claude Code's ten, as `exodus video mega-swipe` waits. */
const WAIT_MS = 8 * 60_000;
const POLL_MS = 3_000;
const MOST_SCRIPTS = 12;
const AWARENESS = ["unaware", "problem aware", "solution aware", "product aware", "most aware"];
const FUNNEL = ["tof", "mof", "bof"];
const AD_TEXTS = ["idea", "hook", "structure", "awareness", "buyer", "mechanism", "offer"] as const;
const AD_FLAGS = [...AD_TEXTS, "bot", "model", "count"];
const FLAGS: Record<Action, string[]> = {
  hooks: ["idea", "hook-words", "structure", "awareness", "funnel", "follow-ad", "own-rules", "bot", "model", "product", "facts-file", "quote"],
  write: [...AD_FLAGS, "ads-file", "product", "facts-file", "quote"],
  ideas: IDEAS_FLAGS,
  show: ["open"],
};

/** What the member is told in place of a result. `command` is the way on when the run may still be going. */
class ScriptError extends Error {
  constructor(message: string, readonly status?: number, readonly command?: string) { super(message); }
}
interface Result { code: number; lines: string[]; facts: object }
interface Given { values: Map<string, string[]>; wait: boolean; positional: string[] }

function parse(action: Action, args: string[]): Given {
  const given: Given = { values: new Map(), wait: false, positional: [] };
  for (let i = 0; i < args.length; i++) {
    if (!args[i].startsWith("--")) {
      given.positional.push(args[i]);
      continue;
    }
    const [name, inline] = args[i].slice(2).split(/=(.*)/s, 2);
    if (name === "json" && inline === undefined) continue;
    if (name === "wait" && inline === undefined && action === "show") {
      given.wait = true;
      continue;
    }
    if (!FLAGS[action].includes(name)) throw new ScriptError(`${COMMAND} ${action} does not take --${name}. See ${COMMAND} ${action} --help.`);
    const value = inline ?? args[++i];
    if (!value?.trim() || (inline === undefined && value.startsWith("--"))) throw new ScriptError(`--${name} needs a value.`);
    given.values.set(name, [...(given.values.get(name) ?? []), value]);
  }
  const extra = given.positional[action === "show" ? 1 : 0];
  if (extra !== undefined) throw new ScriptError(`${COMMAND} ${action} does not take "${extra}". Put a text with spaces in quotes.`);
  return given;
}

/** The value of a flag, or the text of the file that `@<file>` names. */
function textOf(given: Given, name: string): string | undefined {
  const value = given.values.get(name)?.at(-1);
  if (value === undefined) return undefined;
  try {
    return expandInputValue(name, value, (file) => readMemberText(file));
  } catch (error) {
    // The reader's sentences name the flag of a workflow run: `--input idea`.
    throw new ScriptError((error as Error).message.replace(/^--input /, "--"));
  }
}

function fileOf(given: Given, name: string): string | undefined {
  const file = given.values.get(name)?.at(-1);
  if (file === undefined) return undefined;
  try {
    return readMemberText(file);
  } catch (error) {
    if (error instanceof MemberFileError) throw new ScriptError(`--${name}: ${error.message}`);
    throw error;
  }
}

/** The level in the server's words. The rest of the CLI writes it with a dash. */
function awarenessOf(value: string | undefined): string | undefined {
  const level = value?.trim().toLowerCase().replaceAll("-", " ");
  if (level !== undefined && !AWARENESS.includes(level)) throw new ScriptError(`Awareness is one of: ${AWARENESS.map((name) => name.replace(" ", "-")).join(", ")}.`);
  return level;
}

/** One ad as the member gave it. The server checks its names; this says in plain words what the server could only refuse. */
function adOf(value: unknown, name: string): AdChoices {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new ScriptError(`${name} is not an ad: write it as {"idea": "...", "bots": ["Mario"]}.`);
  const known: string[] = [...AD_TEXTS, "bots", "models", "count"];
  const other = Object.keys(value).find((field) => !known.includes(field));
  if (other !== undefined) throw new ScriptError(`${name} has a field "${outsideLine(other, 40)}" that is not one of: ${known.join(", ")}.`);
  const ad = value as Record<string, unknown>;
  for (const field of AD_TEXTS) if (ad[field] !== undefined && typeof ad[field] !== "string") throw new ScriptError(`${name}: ${field} must be a text.`);
  for (const field of ["bots", "models"]) {
    const names = ad[field];
    if (names !== undefined && !(Array.isArray(names) && names.every((one) => typeof one === "string" && one.trim()))) throw new ScriptError(`${name}: ${field} must be a list of names.`);
  }
  if (ad.count !== undefined && !(Number.isInteger(ad.count) && (ad.count as number) >= 1)) throw new ScriptError(`${name}: count must be a whole number of 1 or more.`);
  const checked = ad as unknown as AdChoices;
  if (!checked.idea?.trim() && !checked.hook?.trim()) throw new ScriptError(`${name} needs an idea or a hook.`);
  if (!checked.bots?.length) throw new ScriptError(`${name} names no bot.`);
  return { ...checked, ...(checked.awareness === undefined ? {} : { awareness: awarenessOf(checked.awareness) }) };
}

function adsOf(given: Given): AdChoices[] {
  const file = fileOf(given, "ads-file");
  let ads: AdChoices[];
  if (file === undefined) {
    const count = given.values.get("count")?.at(-1);
    const texts = Object.fromEntries(AD_TEXTS.flatMap((name) => (given.values.has(name) ? [[name, textOf(given, name)]] : [])));
    ads = [adOf({ ...texts, bots: given.values.get("bot") ?? [], ...(given.values.has("model") ? { models: given.values.get("model") } : {}), ...(count === undefined ? {} : { count: Number(count) }) }, "This ad")];
  } else {
    if (AD_FLAGS.some((name) => given.values.has(name))) throw new ScriptError("Use --ads-file or the flags of one ad, not both.");
    let list: unknown;
    try { list = JSON.parse(file); } catch { throw new ScriptError("--ads-file is not valid JSON."); }
    if (!Array.isArray(list) || list.length === 0) throw new ScriptError("--ads-file must be a JSON list with at least one ad.");
    ads = list.map((ad, i) => adOf(ad, `Ad ${i + 1}`));
  }
  const scripts = ads.reduce((all, ad) => all + ad.bots.length * Math.max(ad.models?.length ?? 0, 1) * (ad.count ?? 1), 0);
  if (scripts > MOST_SCRIPTS) throw new ScriptError(`One run writes at most ${MOST_SCRIPTS} scripts. This one asks for ${scripts}.`);
  return ads;
}

function requestOf(action: Press, given: Given): object {
  const shared = { product: textOf(given, "product"), facts: fileOf(given, "facts-file"), quoteId: given.values.get("quote")?.at(-1) };
  if (action === "write") return { ads: adsOf(given), ...shared };
  if (action === "ideas") {
    const sources = placesOf(given.values.get("from"));
    if (sources === null) throw new ScriptError(`--from is one of: ${IDEA_PLACES.join(", ")}.`);
    return { sources, model: textOf(given, "model"), ...shared };
  }
  const funnel = textOf(given, "funnel")?.trim().toLowerCase();
  if (funnel !== undefined && !FUNNEL.includes(funnel)) throw new ScriptError(`Funnel is one of: ${FUNNEL.join(", ")}.`);
  return {
    idea: textOf(given, "idea"), hookWords: textOf(given, "hook-words"), structure: textOf(given, "structure"), awareness: awarenessOf(textOf(given, "awareness")), funnel,
    followAd: textOf(given, "follow-ad"), ownRules: textOf(given, "own-rules"), bot: textOf(given, "bot"), model: textOf(given, "model"), ...shared,
  };
}

/** The server's answer, or null when none came: the request may have arrived all the same. */
async function send<T>(call: () => Promise<ApiResponse<T>>): Promise<T | null> {
  let res: ApiResponse<T>;
  try {
    res = await call();
  } catch {
    return null;
  }
  const error = (res.data as { error?: unknown } | null)?.error;
  if (res.ok) return error === undefined ? res.data : null;
  if (res.status >= 500 || (typeof error === "string" && error.startsWith("Could not reach "))) return null;
  // No request left this computer: the key or the setup is missing.
  if (res.status === 0) throw new ScriptError(typeof error === "string" ? error : "Check your setup with exodus doctor.");
  const { code, message } = (typeof error === "object" && error !== null ? error : {}) as { code?: unknown; message?: unknown };
  if (res.status === 404 && code !== "NOT_FOUND") throw new ScriptError("This server does not support exodus script yet.", 404);
  throw new ScriptError(outsideLine(message) || `The server refused the request (${res.status}).`, res.status);
}
const options = (brand?: string) => ({ redirect: "error" as const, signal: AbortSignal.timeout(60_000), ...(brand ? { activeBrandOverride: brand } : {}) });
const read = (id?: string, brand?: string) => send(() => apiGet<RunView>(`${BASE}/show${id ? `?id=${encodeURIComponent(id)}` : ""}`, options(brand)));

/** The page of a run on the dashboard: its hooks and scripts to star and to edit. */
const pageOf = (id: string): string => `${getDashboardUrl()}/scripts/${encodeURIComponent(id)}`;
const pageLine = (id: string): string => `Its page: ${pageOf(id)}`;

/** A run as it stands. Exit code 1 when it stopped, or ended with nothing to read. */
function ended(view: RunView): Result {
  const { run } = view;
  const made = !!run.hooks?.length || !!run.ideas?.length || run.scripts.some((script) => script.text);
  return { code: run.state === "finished" && made ? 0 : 1, lines: [...runLines(view), pageLine(run.id)], facts: { ...view, page: pageOf(run.id) } };
}

async function waitFor(id: string, brand?: string): Promise<Result> {
  const command = showCommand(id, " --wait");
  console.error(`If this command times out, go on with: ${command}`);
  console.error(`See it on its page while it works: ${pageOf(id)}`);
  const wait = await pollCheckFirst<RunView>({
    timeoutMs: WAIT_MS, stepMs: POLL_MS,
    check: async () => {
      const view = await runInCliPollScope(() => read(id, brand));
      return view && !isOpen(view) ? { done: true, value: view } : { done: false };
    },
  });
  if (!wait.timedOut) return ended(wait.value);
  return { code: 2, lines: [`Still working. It goes on without you. Go on with: ${command}`, pageLine(id)], facts: { runId: id, working: true, command, page: pageOf(id) } };
}

async function press(action: Press, args: string[]): Promise<Result> {
  const given = parse(action, args);
  const body = requestOf(action, given);
  const command = [COMMAND, action, ...args.map(shellWord)].join(" ");
  const answer = await send(() => apiPost<QuoteAnswer | StartAnswer>(`${BASE}/${action}`, body, options()));
  if (!given.values.has("quote")) {
    if (!answer || !("quote" in answer)) throw new ScriptError("No price came back. Nothing was started. Run the same command again.");
    const start = `${command} --quote ${shellWord(answer.quote.quoteId)}`;
    return { code: 0, lines: quoteLines(action, answer, start), facts: { ...answer, command: start } };
  }
  if (!answer || !("runId" in answer)) {
    throw new ScriptError("No answer came back, so the run may have started. Run exactly the same command again: one --quote starts one run, so nothing is paid twice.", undefined, command);
  }
  if (answer.repeated) console.error("This price was accepted before. This is the run it started; nothing new was started.");
  return waitFor(answer.runId, answer.brand);
}

async function show(args: string[]): Promise<Result> {
  const given = parse("show", args);
  const [id] = given.positional;
  const open = given.values.get("open")?.at(-1);
  if (open !== undefined && (given.wait || !/^[1-9]\d?$/.test(open))) throw new ScriptError("--open takes the number of one script, and goes without --wait.");
  if (given.wait && id) return waitFor(id);
  const view = await read(id);
  if (!view?.run) throw new ScriptError("The run could not be read. Try again in a minute.");
  if (open !== undefined) {
    const answer = await send(() => apiPost<OpenAnswer>(`${BASE}/open`, { id: view.run.id, script: Number(open) }, options(view.brand)));
    if (!answer?.copyId) throw new ScriptError("The Copy Editor did not answer. Run the same command again: a script gets one tab.");
    const command = `exodus copy open ${shellWord(answer.copyId)}`;
    return { code: 0, lines: [`Script ${open} is in the Copy Editor.`, `To read or change it here: ${command}`], facts: { ...answer, command } };
  }
  if (!isOpen(view)) return { ...ended(view), code: 0 };
  if (given.wait) return waitFor(view.run.id, view.brand);
  const command = showCommand(view.run.id, " --wait");
  return { code: 0, lines: [...runLines(view), pageLine(view.run.id), `To wait for the rest: ${command}`], facts: { ...view, working: true, command, page: pageOf(view.run.id) } };
}

export async function run(): Promise<void> {
  const [action, ...args] = process.argv.slice(3);
  const json = args.includes("--json") || action === "--json";
  try {
    if (!isAction(action)) throw new ScriptError(`${COMMAND} takes hooks, write, ideas or show. See ${COMMAND} --help.`);
    const { code, lines, facts } = action === "show" ? await show(args) : await press(action, args);
    if (json) console.log(JSON.stringify({ ok: code === 0, ...facts }));
    else for (const line of lines) console.log(line);
    if (code !== 0) process.exitCode = code;
  } catch (error) {
    if (!(error instanceof ScriptError)) throw error;
    const { message, status, command } = error;
    if (json) console.log(JSON.stringify({ ok: false, error: message, ...(status ? { status } : {}), ...(command ? { working: true, command } : {}) }));
    else for (const line of [message, ...(command ? [command] : [])]) console.error(line);
    process.exitCode = command ? 2 : 1;
  }
}
