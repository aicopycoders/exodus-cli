import { requireLocalPath } from "../lib/read-bytes.js";
import { estimate, orderItem, type Item } from "../lib/video-estimate.js";
import { readPlan } from "../lib/video-plan.js";
import { outsideLine } from "../lib/outside-text.js";
import { money } from "./video-job-quote.js";
import { guideFlags, parseInput, type Input } from "./video-swipe-args.js";
import { guideFields, identifier, modelNames, resolutions, SWIPE_PATH, SwipeError } from "./video-swipe-files.js";
import { answer, type Connection, type Rates } from "./video-sheet.js";

const picture = ["say", "file", "saved", "style", "look-file", "ref"];
const specific = {
  actor: [...picture, "type"], location: picture, prop: [...picture, "product-photo"],
  voice: ["say", "file", "voice", "description", "design-file", "narrator"],
  song: ["lyrics-file", "style-file", "seconds", "instrumental"],
  clip: ["scene-file", "seconds", "ref", "lines-file", "silent", "style", "look-file", "line", "allow-mix"],
};
export const tools = Object.keys(specific);
const switches = ["again", "quote-only", "wait", "product-photo", "narrator", "silent", "instrumental", "allow-mix"];
const common = ["sheet", "product", "at", "request", "again", "quote-only", "quote", "wait", "out", ...guideFlags];

function one(p: Input, keys: string[]) {
  if (keys.filter(p.has).length !== 1) throw new SwipeError("Choose exactly one of " + keys.map(k => "--" + k).join(", ") + ".");
}

export type Order = {
  allowMix?: true; line?: number;
  tool: string; name: string; direction: string; refs: string[]; lines?: string; seconds?: number;
  styleId?: string; typeId?: string; look?: string; scene?: true; subject?: string; silent?: true; instrumental?: true; design?: true;
};
function build(tool: string, p: Input, name: string): Order {
  const refs = p.ids("ref");
  if (p.has("style") && p.has("look-file")) throw new SwipeError("Choose --style or --look-file.");
  let look: string | undefined;
  if (p.has("look-file")) {
    look = p.text("look-file").trim();
    if (look.length > 300 || /[\r\n]|[.!?]\s+\S/.test(look))
      throw new SwipeError("Describe the look in one sentence of up to 300 characters.");
  }
  const base = { name, refs, ...(look && { look }), ...(p.has("style") && { styleId: p.id("style") }),
    ...(p.has("type") && { typeId: p.id("type") }) };
  if (tool === "clip") {
    one(p, ["lines-file", "silent"]);
    if (!refs.length || refs.length > 150 || new Set(refs).size !== refs.length)
      throw new SwipeError("Give each picture and voice once with --ref. Use --ref product for the pack photo.");
    const seconds = p.integer("seconds", 1, 600);
    const lines = p.has("lines-file") ? p.text("lines-file") : undefined;
    if (lines && lines.trim().split(/\s+/).length > seconds * 4)
      throw new SwipeError("Too many words for these seconds. Shorten the lines or allow at least one second per four words.");
    if (p.has("line") && !lines) throw new SwipeError("Use --line with --lines-file.");
    return { ...base, tool, scene: true, direction: p.text("scene-file"), seconds, ...(lines ? { lines } : { silent: true }),
      ...(p.has("line") && { line: p.integer("line", 1) }), ...(p.has("allow-mix") && { allowMix: true }) };
  }
  if (tool === "song") {
    one(p, ["lyrics-file", "instrumental"]);
    return { ...base, tool, seconds: p.integer("seconds", 10, 360), direction: p.text("style-file"),
      ...(p.has("instrumental") ? { instrumental: true } : { lines: p.text("lyrics-file") }) };
  }
  if (base.typeId && !p.has("say") && !p.has("file"))
    return { ...base, tool: "picture", subject: tool, direction: "Use the chosen actor." };
  one(p, ["say", "file"]);
  const text = p.has("say") ? p.required("say") : p.text("file");
  if (p.has("say") && (text.length > 300 || /[\r\n]/.test(text))) throw new SwipeError("Use --file for longer text.");
  if (tool === "voice") {
    one(p, ["voice", "description", "design-file"]);
    if (p.has("voice")) return { ...base, tool, direction: p.required("voice"), lines: text };
    return { ...base, tool, design: true, direction: p.has("description") ? p.required("description") : p.text("design-file"), lines: text };
  }
  if (tool === "prop") {
    const label = /^(prop|product)[-_].+/i.test(name) ? name : "prop-" + name;
    return { ...base, name: identifier(label, "the prop"), tool: "picture", direction: text, scene: true };
  }
  return { ...base, tool: "picture", subject: tool, direction: text };
}

export function readOrder(args: string[], ctx: Connection, only: boolean) {
  const [tool, ...rest] = args;
  if (!Object.hasOwn(specific, tool)) throw new SwipeError("Choose a tool in exodus video quote --help.");
  const p = parseInput(tool, rest, ctx.media, [...common, ...specific[tool as keyof typeof specific]], 1, switches);
  const name = identifier(p.words[0], "the name");
  const sheet = p.has("sheet") ? p.id("sheet") : undefined;
  const quoteOnly = only || p.has("quote-only");
  const free = p.has("saved") || p.has("product-photo");
  if (free && ["say", "file", "style", "type", "look-file", "ref", "again", "quote"].some(p.has) || p.has("saved") && p.has("product-photo"))
    throw new SwipeError("Choose a saved picture or the product photo by itself.");
  if (sheet && p.has("product")) throw new SwipeError("Use the product on the sheet. Leave out --product.");
  if (p.has("quote") && (sheet || quoteOnly)) throw new SwipeError("Use --quote only with the original standalone order.");
  if (p.has("wait") !== p.has("out")) throw new SwipeError("Use --wait and --out <new-file> together.");
  const out = p.has("out") ? requireLocalPath(p.required("out")) : undefined;
  if (rest.some(arg => outsideLine(arg) !== arg.replace(/\s+/g, " ").trim() || /[\r\n]/.test(arg)))
    throw new SwipeError("Remove control characters from the arguments. Use a file for multiple lines.");
  const order = free ? undefined : build(tool, p, name);
  // Keep the guide separate from the inputs used for sheet and order IDs.
  return { tool, name, sheet, order, ...guideFields(p), out, quoteOnly, again: p.has("again"), narrator: p.has("narrator"),
    quote: p.has("quote") ? p.id("quote") : undefined, product: p.has("product") ? p.id("product") : undefined,
    at: p.has("at") ? p.integer("at", 0) : undefined, request: p.has("request") ? p.id("request") : undefined,
    saved: p.has("saved") ? p.id("saved") : undefined };
}
export type Selection = ReturnType<typeof readOrder>;

export function ceiling(order: Order, rates?: Rates) {
  function rate(key: string) {
    const n = rates?.[key];
    if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0 || (!n && key !== "scenePerClipCents"))
      throw new SwipeError("No verified price is available. Check generation access and the selected model.");
    return n;
  }
  switch (order.tool) {
    case "clip": return rate("scenePerClipCents") + order.seconds! * rate("perSecondCents");
    case "song": return rate(order.instrumental ? "scoreCents" : "songCents");
    case "voice": return rate(order.design ? "voiceDesignCents" : "voiceCents");
    default: return rate(order.subject ? order.subject + "Cents" : "scenePictureCents");
  }
}

type Model = { model: keyof typeof modelNames; resolution: typeof resolutions[number]; min: number; max: number; estimateCents: number | null;
  pictures: number; voices: number; perSecondCents: number | null };
export async function catalog(ctx: Connection) {
  return await ctx.get(SWIPE_PATH + "/rates") as { toolRates: Rates; models: Model[] };
}
export async function showPicks(ctx: Connection, [kind, words = "", ...extra]: string[]) {
  if (!["styles", "actors", "authorities"].includes(kind) || extra.length || words.startsWith("--"))
    throw new SwipeError('Use exodus video picks styles, actors or authorities with optional "words".');
  type Row = { id: string; name: string; group: string; line: string };
  const path = SWIPE_PATH + "/picks?" + new URLSearchParams({ kind, words });
  const result = await ctx.get(path) as { picks: Row[] };
  const picks = result.picks.slice(0, 30).map(({ id, name, group, line }) =>
    ({ id: identifier(id, "the pick"), name: outsideLine(name), group: outsideLine(group), line: outsideLine(line) }));
  return answer(ctx.json, { picks }, picks.length ? picks.map(p => `${p.id} · ${p.name} · ${p.group} · ${p.line}`) : ["No matches."]);
}

export async function showModels(ctx: Connection) {
  const { models: rows } = await catalog(ctx);
  if (!rows?.length) throw new SwipeError("No models were returned. Check video access.");
  const models = rows.map(({ model, resolution, min, max, pictures, voices, perSecondCents, estimateCents }) => {
    if (!Object.hasOwn(modelNames, model) || !resolutions.includes(resolution) ||
        ![min, max, pictures, voices, perSecondCents ?? 1].every(n => Number.isSafeInteger(n) && n > 0))
      throw new SwipeError("Check the available models again before ordering.");
    return { model, resolution, min, max, pictures, voices, perSecondCents, estimateCents };
  });
  return answer(ctx.json, { models }, models.map(m =>
    `${modelNames[m.model]} (${m.model}) · ${m.resolution} · ${m.min}–${m.max}s · ${m.pictures} pictures · ${m.voices} voices · ` +
    (m.estimateCents != null ? about(m.estimateCents) + "/s" : about(null))));
}

export function about(cents?: number | null) {
  return cents == null ? "no current price" : "about " + money(cents);
}

export function orderEstimate(order?: Order, prices?: Rates) {
  return order ? estimate([orderItem(order)], prices ?? {}).totalCents : 0;
}

export async function videoEstimate(args: string[], ctx: Connection) {
  const switches = ["drawn", "read", "listen"];
  const p = parseInput("estimate", args, ctx.media, ["style", "actors", "locations", "props", "prop-refs", "cast-refs",
    "voices", "characters", "songs", "music", "scripts", "clip-seconds", "model", "resolution", "plan", "sheet", ...switches], 0, switches);
  const count = (flag: string) => p.has(flag) ? p.integer(flag, 0) : 0;
  const plan = p.has("plan") ? readPlan(p.text("plan").trim()) : undefined;
  const job = p.has("sheet") ? (await ctx.status(p.id("sheet"))).job : undefined;
  const model = p.has("model") ? p.required("model") : job?.render?.model ?? plan?.model ?? "happywan";
  const resolution = p.has("resolution") ? p.required("resolution") : job?.render?.resolution ?? "720p";
  const { models, toolRates } = await catalog(ctx);
  const row = models.find(m => m.model === model && m.resolution === resolution);
  if (!row) throw new SwipeError("Choose a model and resolution from exodus video models.");
  const clips = plan?.clips(row.min);
  if (clips && (!clips.length || clips.some(c => !Number.isInteger(c.seconds) || c.seconds < c.span || c.seconds < row.min || c.seconds > row.max)))
    throw new SwipeError("Check the shot plan with exodus video ready.");
  const seconds = clips ? clips.reduce((n, c) => n + c.seconds, 0) : count("clip-seconds");
  const items: Item[] = [];
  let limitCents: number | null = 0;
  function add(what: string, count: number, ceiling: number | null, extra?: Partial<Item>) {
    if (!count) return;
    items.push({ what, count, ...extra });
    limitCents = limitCents === null || ceiling == null ? null : limitCents + ceiling * count;
  }
  const styleId = p.has("style") ? p.id("style") : undefined;
  const drawn = p.has("drawn") || !!styleId;
  const actors = count("actors"), refs = count("cast-refs");
  add("actors", actors, toolRates.actorCents, { drawn, refs });
  add("locations", count("locations"), toolRates.locationCents, { drawn, refs: actors ? 0 : refs });
  add("props", count("props"), toolRates.scenePictureCents, { refs: count("prop-refs") });
  const designLetters = job?.formats.includes("audio-voiceover") ? job.script?.length : undefined;
  add("designed voices", count("voices"), toolRates.voiceDesignCents, { designLetters });
  if (count("characters")) add("characters", 1, toolRates.voiceCents, { count: count("characters") });
  add("songs", count("songs"), toolRates.songCents);
  add("music tracks", count("music"), toolRates.scoreCents);
  add("clip seconds", seconds, row.perSecondCents);
  // Script purchases are separate from the media limit.
  let scriptPrice;
  if (count("scripts")) {
    if (!job) throw new SwipeError("Give --sheet <id> for the script price.");
    const price = await ctx.media.post("/api/v2/member/script/write", { sheet: job.id });
    const data = price.data as { usualCents?: number; highestCents?: number; error?: { message?: string } };
    if (!price.ok || typeof data.usualCents !== "number" || typeof data.highestCents !== "number")
      throw new SwipeError(data.error?.message ?? "Get the script price with exodus script write --sheet " + job.id);
    scriptPrice = { usualCents: data.usualCents, highestCents: data.highestCents };
  }
  add("scripts", count("scripts"), 0);
  add("word reads", Number(p.has("read") || p.has("listen")), 0);
  add("listens", Number(p.has("listen")), 0);
  if (!items.length) throw new SwipeError("Give counts or a shot plan.");
  const result = estimate(items, { ...toolRates, scripts: scriptPrice?.usualCents ?? null, "clip seconds": row.estimateCents });
  const lines = result.lines.map(({ count, what, cents }) => {
    const label = count === 1 ? what.replace(/s$/, "") : what;
    return `${count} ${label} · ${cents == null ? about(null) : money(cents)}`;
  });
  const total = result.totalCents == null ? about(null) : "About " + money(result.totalCents);
  const limit = limitCents == null ? "unavailable" : money(limitCents);
  return answer(ctx.json, { model, resolution, styleId, lines, scriptPrice, totalCents: result.totalCents, limitCents },
    [`${modelNames[row.model]} · ${resolution}`, ...lines, ...(scriptPrice ? ["At most " + money(scriptPrice.highestCents) + " per script"] : []), total, `For sheet limit · ${limit} (spending limit, not the price)`]);
}
