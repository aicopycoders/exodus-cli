/**
 * `exodus script`: Luke's bots write hooks and scripts for the active brand, and a model finds ideas. The messages, the money and the results
 * are the server's (`convex/http/scriptwriter.ts`). This file checks the words of a command and waits for its run.
 *
 * - `hooks`, `write` and `ideas` answer a price and start nothing. The same command with `--quote` starts one run.
 * - A paid command is sent once. When its answer is lost, the same command finds the run it started.
 * - Exit codes: 0 done or started with --no-wait, 1 refused or stopped, 2 still working.
 */
import { sheetAnswer, sheetQuote, type SheetResponse, type SheetRun } from "./script-sheet.js";
import { tier } from "../lib/god-tier.js";
import { apiGet, apiPost, getDashboardUrl, type ApiResponse } from "../lib/client.js";
import { MemberFileError, readMemberText } from "../lib/member-file.js";
import { outsideLine } from "../lib/outside-text.js";
import { pollCheckFirst } from "../lib/poll.js";
import { type ScriptRunKind as Press } from "../lib/script-kinds.js";
import { runInCliPollScope } from "../lib/telemetry.js";
import { COMMAND, isAction, isPress, type Action, checkLines, isOpen, quoteLines, runLines, showCommand, type AdChoices, type CheckAnswer, type OpenAnswer, type QuoteAnswer, type RunView, type StartAnswer } from "./script-lines.js";
import { BANK_KEYS } from "./idea-action.js";
import { IDEAS_FLAGS, IDEA_PLACES, placesOf } from "./script-ideas.js";
import { shellWord } from "./video-job-ad.js";
import { expandInputValue } from "./workflow/runFlags.js";

export { helpText, subcommandHelp } from "./script-lines.js";

const BASE = "/api/v2/member/script";
/** Two minutes less than Claude Code's ten, as `exodus video mega-swipe` waits. */
const WAIT_MS = 8 * 60_000;
const POLL_MS = 3_000;
const MOST_SCRIPTS = 12;
const AWARENESS = ["unaware", "problem aware", "solution aware", "product aware", "most aware"];
const FUNNEL = ["tof", "mof", "bof"];
const AD_TEXTS = ["idea", "hook", "outline", "structure", "awareness", "buyer", "mechanism", "offer"] as const;
const AD_FLAGS = [...AD_TEXTS, "follow-ad", "god-tier", "bot", "model", "count"];
const FLAGS: Record<Action, string[]> = {
  check: ["product", "product-id"],
  save: ["file", "product-id", "brand", "replace"],
  hooks: ["for-ad", "more", "pick", "notes", "idea", "hook-words", "structure", "awareness", "funnel", "follow-ad", "own-rules", "bot", "model", "product", "facts-file", "quote"],
  write: ["sheet", "change", ...AD_FLAGS, "ads-file", "product", "facts-file", "quote"],
  versions: ["of", "ad", "change", "bot", "model", "count", "product", "quote"],
  outline: ["hook", "idea", "notes", "model", "product", "facts-file", "quote"],
  ideas: IDEAS_FLAGS,
  show: ["sheet", "open", "brand"],
};

/** What the member is told in place of a result. `command` is the way on when the run may still be going. */
class ScriptError extends Error {
  constructor(message: string, readonly status?: number, readonly command?: string) { super(message); }
}
interface Result { code: number; lines: string[]; facts: object }
interface Given { values: Map<string, string[]>; wait: boolean; positional: string[] }

function parse(action: Action, args: string[]): Given {
  const given: Given = { values: new Map(), wait: isPress(action), positional: [] };
  for (let i = 0; i < args.length; i++) {
    if (!args[i].startsWith("--")) {
      given.positional.push(args[i]);
      continue;
    }
    const [name, inline] = args[i].slice(2).split(/=(.*)/s, 2);
    if (name === "json" && inline === undefined) continue;
    if (action === "check" && args[i] === "--texts") continue;
    if (name === "wait" && inline === undefined && action === "show") {
      given.wait = true;
      continue;
    }
    if (name === "no-wait" && inline === undefined && isPress(action)) {
      given.wait = false;
      continue;
    }
    if (!FLAGS[action].includes(name)) throw new ScriptError(`${COMMAND} ${action} does not take --${name}. See ${COMMAND} ${action} --help.`);
    const value = inline ?? args[++i];
    if (name === "outline" && value !== undefined && !value.trim()) continue;
    if (!value?.trim() || (inline === undefined && value.startsWith("--"))) throw new ScriptError(`--${name} needs a value.`);
    const flag = action === "ideas" && name === "source" ? "from" : name;
    given.values.set(flag, [...(given.values.get(flag) ?? []), value]);
  }
  const extra = given.positional[action === "show" || action === "save" ? 1 : 0];
  if (extra !== undefined) throw new ScriptError(`${COMMAND} ${action} does not take "${extra}". Put a text with spaces in quotes.`);
  if (isPress(action) && !given.wait && !given.values.has("quote")) throw new ScriptError("--no-wait requires --quote.");
  if (given.values.has("sheet")) {
    const allowed = action === "show" ? ["sheet"] : ["sheet", "change", "quote"];
    for (const [name, values] of given.values) {
      if (!allowed.includes(name) || values.length !== 1) throw new ScriptError("Check --" + name + " with --sheet.");
    }
    if (action === "show" && !given.positional[0]) throw new ScriptError("Give a run ID with --sheet.");
    if (given.values.has("change") && !/^@[^@]/.test(given.values.get("change")![0])) throw new ScriptError("Give --change @file.");
  } else if (action === "write" && given.values.has("change")) throw new ScriptError("Use --change with --sheet.");
  return given;
}

/** The value of a flag, or the text of the file that `@<file>` names. */
function textOf(given: Given, name: string, value = given.values.get(name)?.at(-1)): string | undefined {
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
  const known: string[] = [...AD_TEXTS, "followAd", "bots", "models", "count"];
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
  if (checked.followAd !== undefined) {
    if (typeof checked.followAd !== "string" || !checked.followAd.trim() || checked.followAd.length > 20000)
      throw new ScriptError("Give an ad to follow of 1 to 20,000 characters.");
    if (checked.structure?.trim()) throw new ScriptError("Choose --follow-ad or --structure.");
  }
  if (!checked.outline?.trim()) delete checked.outline;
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
    const id = given.values.get("god-tier")?.at(-1);
    if (id) {
      const format = tier(id);
      if (!format || !texts.idea?.trim()) throw new ScriptError("Give --god-tier 1 to 16 with --idea including the cast and buyer.");
    }
    const ad = adOf({ ...texts, followAd: textOf(given, "follow-ad"), bots: given.values.get("bot") ?? [], ...(given.values.has("model") ? { models: given.values.get("model") } : {}), ...(count === undefined ? {} : { count: Number(count) }) }, "This ad");
    ads = [id ? { ...ad, godTier: Number(id) } : ad];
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

function requestOf(action: Press, given: Given) {
  const more = given.values.get("more")?.at(-1);
  if (more) {
    if ([...given.values.keys()].some(k => !["more", "pick", "notes", "quote"].includes(k))) {
      throw new ScriptError("With --more, use only --pick and --notes to guide the bot.");
    }
    const numbers = given.values.get("pick")?.join(",").split(",").map(n => n.trim());
    if (numbers?.some(n => !/^[1-9]\d*$/.test(n))) throw new ScriptError("Give hook numbers like --pick 2,5.");
    return { more, pick: numbers?.map(Number), notes: textOf(given, "notes"), quoteId: given.values.get("quote")?.at(-1) };
  }
  if (action !== "outline" && (given.values.has("pick") || given.values.has("notes"))) throw new ScriptError("Use --pick or --notes with --more and a run id.");
  const shared = { product: textOf(given, "product"), facts: fileOf(given, "facts-file"), quoteId: given.values.get("quote")?.at(-1) };
  if (action === "outline") {
    const hook = textOf(given, "hook");
    if (!hook?.trim()) throw new ScriptError("Give the first line with --hook.");
    return { hook, idea: textOf(given, "idea"), notes: textOf(given, "notes"), model: textOf(given, "model"), ...shared };
  }
  if (action === "write") return { ads: adsOf(given), ...shared };
  if (action === "versions") {
    const { values } = given;
    const of = values.get("of")?.at(-1), file = values.get("ad")?.at(-1);
    if (!!of === !!file || (file && !file.startsWith("@"))) throw new ScriptError("Give --of runId#2 or --ad @file.");
    const changes = values.get("change")?.map(change => {
      const [id, value] = change.split(/=(.*)/s, 2);
      return value === undefined ? change : id + "=" + textOf(given, "change", value);
    });
    if (!changes) throw new ScriptError("Pick at least one --change.");
    const count = Number(values.get("count")?.at(-1) ?? 1);
    if (!Number.isInteger(count) || count < 1) throw new ScriptError("Give a whole count of 1 or more.");
    return { of, ad: textOf(given, "ad"), changes, bots: values.get("bot"), models: values.get("model"), count, ...shared };
  }
  if (action === "ideas") {
    const sources = placesOf(given.values.get("from"));
    if (sources === null && given.values.get("from")?.some((value) => {
      const id = value.trim().toLowerCase();
      return id !== "swipe" && !IDEA_PLACES.includes(id) && Object.hasOwn(BANK_KEYS, id);
    })) {
      throw new ScriptError("That source is not ready yet.");
    }
    if (sources === null) throw new ScriptError(`--from is one of: ${IDEA_PLACES.join(", ")}.`);
    const raw = given.values.get("count")?.at(-1);
    const count = raw === undefined ? undefined : Number(raw);
    if (count !== undefined && (!Number.isInteger(count) || count < 1 || count > 25)) throw new ScriptError("Choose 1 to 25 ideas.");
    const file = fileOf(given, "evidence");
    let evidence: unknown;
    if (file !== undefined) {
      try { evidence = JSON.parse(file); } catch { throw new ScriptError("--evidence needs a JSON list."); }
      if (!Array.isArray(evidence)) throw new ScriptError("--evidence needs a JSON list.");
    }
    return { sources, count, evidence, model: textOf(given, "model"), ...shared };
  }
  const source = given.values.get("for-ad")?.at(-1);
  const funnel = textOf(given, "funnel")?.trim().toLowerCase();
  if (funnel !== undefined && !FUNNEL.includes(funnel)) throw new ScriptError(`Funnel is one of: ${FUNNEL.join(", ")}.`);
  return {
    ...(source?.startsWith("@") ? { ad: textOf(given, "for-ad") } : { of: source }),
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
const readSheet = (id: string, sheet: string) => send(() =>
  apiGet<SheetRun>(BASE + "/show?" + new URLSearchParams({ id, sheet }), options()));
const read = (id?: string, brand?: string) => send(() => apiGet<RunView>(`${BASE}/show${id ? `?id=${encodeURIComponent(id)}` : ""}`, options(brand)));

/** The page of a run on the dashboard: its hooks and scripts to star and to edit. */
const pageOf = (id?: string): string => `${getDashboardUrl()}/scripts${id ? "/" + encodeURIComponent(id) : ""}`;
const pageLine = (id?: string): string => `Its page: ${pageOf(id)}`;

async function check(args: string[]): Promise<Result> {
  const { values } = parse("check", args);
  const product = values.get("product")?.at(-1);
  const id = values.get("product-id")?.at(-1);
  if (product && id) throw new ScriptError("Choose a product by name or by id.");
  let query = id ? "?productId=" + encodeURIComponent(id) : product ? "?product=" + encodeURIComponent(product) : "";
  if (args.includes("--json") && args.includes("--texts")) query += (query ? "&" : "?") + "texts=1";
  const answer = await send(() => apiGet<CheckAnswer>(BASE + "/check" + query, options()));
  if (!answer) throw new ScriptError("The brand could not be checked. Try again in a minute.");
  return { code: 0, lines: [...checkLines(answer), pageLine()], facts: { ...answer, page: pageOf() } };
}

async function save(args: string[]): Promise<Result> {
  const given = parse("save", args);
  const [kind] = given.positional;
  const value = (name: string) => given.values.get(name)?.at(-1);
  const brand = value("brand")?.trim(), replace = value("replace");
  if (!["facts", "offers", "ad"].includes(kind)) throw new ScriptError("Choose facts, offers or ad.");
  if (!brand) throw new ScriptError("Use --brand <slug> with the brand you approved.");
  if (kind === "ad" && replace) throw new ScriptError("Only facts and offers take --replace.");
  const file = fileOf(given, "file");
  if (file === undefined) throw new ScriptError("Give the file with --file.");
  let content: unknown = kind === "facts" ? file.split("\n") : file;
  if (kind === "offers") {
    try { content = JSON.parse(file); } catch { throw new ScriptError("The offers file is not valid JSON."); }
    if (!Array.isArray(content)) throw new ScriptError("Give the offers as a JSON list.");
  }
  const body = { [kind]: content, productId: value("product-id"), replace };
  type Answer = { brand: string; product: string; productId: string; id?: string } | { productId: string; current: unknown[]; proposed: unknown[]; mark: string };
  const answer = await send(() => apiPost<Answer>(BASE + "/save", body, options(brand)));
  if (!answer) throw new ScriptError("No answer came back. Run script check before saving again.");
  if (!("mark" in answer)) return { code: 0, lines: [`Saved ${kind} for ${outsideLine(answer.brand)} (${outsideLine(answer.product)}).`], facts: answer };
  const command = [COMMAND, "save", kind, "--file", shellWord(value("file")!), "--brand", shellWord(brand), "--product-id", shellWord(answer.productId),
    "--replace", shellWord(answer.mark), ...(args.includes("--json") ? ["--json"] : [])].join(" ");
  const lines = ["Nothing saved. Review the change first.", "Saved now", JSON.stringify(answer.current, null, 2),
    "Proposed", JSON.stringify(answer.proposed, null, 2), "To replace it, run", command];
  return { code: 1, lines, facts: { ...answer, command } };
}

/** A run as it stands. Exit code 1 when it stopped, or ended with nothing to read. */
function ended(view: RunView): Result {
  const { run } = view;
  const made = !!run.hooks?.length || !!run.ideas?.length || run.scripts.some((script) => script.text);
  return { code: run.state === "finished" && made ? 0 : 1, lines: [...runLines(view), pageLine(run.id)], facts: { ...view, page: pageOf(run.id) } };
}

function workingFacts(runId: string, brand?: string) {
  const command = showCommand(runId, " --wait") + (brand ? ` --brand ${shellWord(brand)}` : "");
  return { runId, brand, working: true, command, page: pageOf(runId) };
}

async function waitFor(id: string, brand?: string): Promise<Result> {
  const facts = workingFacts(id, brand);
  const { command, page } = facts;
  console.error(`If this command times out, go on with: ${command}`);
  console.error(`See it on its page while it works: ${page}`);
  const wait = await pollCheckFirst<RunView | SheetRun>({
    timeoutMs: WAIT_MS, stepMs: POLL_MS,
    check: async () => {
      const view: RunView | SheetRun | null = await runInCliPollScope(() => read(id, brand));
      if (!view || ("runId" in view ? "working" in view : isOpen(view))) return { done: false };
      return { done: true, value: view };
    },
  });
  if (!wait.timedOut) return "runId" in wait.value ? sheetAnswer(wait.value, false, readSheet) : ended(wait.value);
  return { code: 2, lines: [`Still working. It goes on without you. Go on with: ${command}`, pageLine(id)], facts };
}

async function press(action: Press, args: string[]): Promise<Result> {
  const given = parse(action, args);
  const sheet = given.values.get("sheet")?.[0];
  if (sheet) {
    const quoteId = given.values.get("quote")?.[0];
    const body = { sheet, change: textOf(given, "change"), quoteId };
    const response = await send(() => apiPost<SheetResponse>(BASE + "/write", body, options()));
    if (!response) throw new ScriptError("No answer came back. Repeat the same command. One quote starts one run.");
    return "quoteId" in response ? sheetQuote(response, args) : sheetAnswer(response, given.wait, readSheet);
  }
  const body = requestOf(action, given);
  const command = [COMMAND, action, ...args.map(shellWord)].join(" ");
  const answer = await send(() => apiPost<QuoteAnswer | StartAnswer>(`${BASE}/${action}`, body, options()));
  if (!given.values.has("quote")) {
    if (!answer || !("quote" in answer)) throw new ScriptError("No price came back. Nothing was started. Run the same command again.");
    const start = `${command} --quote ${shellWord(answer.quote.quoteId)}`;
    const lines = quoteLines(action, answer, start, "ads" in body ? body.ads : undefined);
    return { code: 0, lines, facts: { ...answer, command: start } };
  }
  if (!answer || !("runId" in answer)) {
    throw new ScriptError("No answer came back, so the run may have started. Run exactly the same command again: one --quote starts one run, so nothing is paid twice.", undefined, command);
  }
  if (answer.repeated) console.error("This price was accepted before. This is the run it started; nothing new was started.");
  if (given.wait) return waitFor(answer.runId, answer.brand);
  const facts = workingFacts(answer.runId, answer.brand);
  return { code: 0, lines: [pageLine(answer.runId), `To wait for the result: ${facts.command}`], facts };
}

async function show(args: string[]): Promise<Result> {
  const given = parse("show", args);
  const [id] = given.positional;
  const brand = given.values.get("brand")?.at(-1)?.trim();
  const open = given.values.get("open")?.at(-1);
  if (open !== undefined && (given.wait || !/^[1-9]\d?$/.test(open))) throw new ScriptError("--open takes the number of one script, and goes without --wait.");
  const sheet = given.values.get("sheet")?.[0];
  const view: RunView | SheetRun | null = sheet ? await readSheet(id, sheet) : await read(id, brand);
  if (view && "runId" in view) return sheetAnswer(view, given.wait, readSheet);
  // No answer came, so the run may still be going: a wait goes on asking.
  if (!view && given.wait && id) return sheet ? sheetAnswer({ runId: id, page: `/swipe/${sheet}`, working: true }, true, readSheet) : waitFor(id, brand);
  if (!view?.run) throw new ScriptError("The run could not be read. Try again in a minute.");
  if (open !== undefined) {
    const answer = await send(() => apiPost<OpenAnswer>(`${BASE}/open`, { id: view.run.id, script: Number(open) }, options(view.brand)));
    if (!answer?.copyId) throw new ScriptError("The Copy Editor did not answer. Run the same command again: a script gets one tab.");
    const command = `exodus copy open ${shellWord(answer.copyId)}`;
    return { code: 0, lines: [`Script ${open} is in the Copy Editor.`, `To read or change it here: ${command}`], facts: { ...answer, command } };
  }
  if (!isOpen(view)) return given.wait ? ended(view) : { ...ended(view), code: 0 };
  if (given.wait) return waitFor(view.run.id, view.brand);
  const { command } = workingFacts(view.run.id, view.brand);
  return { code: 0, lines: [...runLines(view), pageLine(view.run.id), `To wait for the rest: ${command}`], facts: { ...view, working: true, command, page: pageOf(view.run.id) } };
}

export async function run(): Promise<void> {
  const [action, ...args] = process.argv.slice(3);
  const json = args.includes("--json") || action === "--json";
  try {
    if (!isAction(action)) throw new ScriptError(`${COMMAND} takes check, save, hooks, outline, write, versions, ideas or show. See ${COMMAND} --help.`);
    const { code, lines, facts } = isPress(action) ? await press(action, args) : await ({ check, save, show })[action](args);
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
