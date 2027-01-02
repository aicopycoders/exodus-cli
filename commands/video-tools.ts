import { outsideLine } from "../lib/outside-text.js";
import type { VideoDeps } from "./video-job-deps.js";
import { money } from "./video-job-quote.js";
import { accept, answer, connection, offer, sheetCommand, songNotice, stable, type Connection, type Sheet } from "./video-sheet.js";
import { guideFlags, parseInput } from "./video-swipe-args.js";
import { assetPath, guideFields, identifier, SwipeError } from "./video-swipe-files.js";
import { pickIds, pickLabel } from "./video-swipe.js";
import { showPicks, about, catalog, ceiling, orderEstimate, readOrder, showModels, tools, videoEstimate, type Selection } from "./video-tool-input.js";

export { toolUsage } from "./video-tool-help.js";

export function isToolCommand(sub: string, args: string[]) {
  // A bare old song or quote run ID still receives its retirement notice.
  if (sub === "picks") return args.some(arg => ["styles", "actors", "authorities"].includes(arg));
  if (sub === "song") return args.some(a => /^--(style-file|instrumental|lyrics-file|seconds)(=|$)/.test(a)) || args.includes("pick");
  if (sub === "quote") return tools.includes(args.filter(a => a !== "--json")[1]);
  return tools.includes(sub) || sub === "sheet" || sub === "models" || sub === "estimate";
}

async function pick(args: string[], ctx: Connection) {
  const p = parseInput("song pick", args, ctx.media, ["sheet", "request", "at", ...guideFlags], 1);
  const fields = guideFields(p);
  const id = identifier(p.words[0], "the take");
  const swipeId = p.id("sheet");
  const sheet = await ctx.status(swipeId);
  if (sheet.pickedSongId !== id) {
    const at = p.has("at") ? p.integer("at", 0) : sheet.job.revision;
    const requestId = p.has("request") ? p.id("request") : "pick-" + stable(swipeId, id, at);
    const saved = await ctx.send({ op: "save", swipeId, at, requestId, kind: "check", name: "song-pick", text: id, refs: [id], ...fields });
    if (saved.pickedSongId !== id) throw new SwipeError("Check the selected take on the sheet before filming.");
  }
  return answer(ctx.json, { id, page: sheet.page }, [`Picked song ${id} · ${sheet.page}`]);
}

function shellWord(value: string) {
  return /^[a-zA-Z0-9_./=-]+$/.test(value) ? value : "'" + value.replaceAll("'", "'\\''") + "'";
}

function seen(sheet: Sheet, id: string) {
  return sheet.pending.some(p => p.id === id) || sheet.job.artifacts.some(a => a.id === id) ||
    sheet.problems?.some(p => p.id === id);
}

function reserved(sheet: Sheet, id: string) {
  const cents = sheet.reservations?.find(r => r.id === id)?.maxCents;
  return cents && Number.isSafeInteger(cents) && cents > 0 ? cents : undefined;
}

function differentOrder(): never {
  throw new SwipeError("That request ID belongs to another order. Check the original inputs or choose a new --request.");
}

// Keep short source IDs readable by references(). Long dashboard IDs still
// bind the order to its sheet, leaving room for sample and take suffixes.
function generatedId(swipeId: string, selection: Selection, ...inputs: unknown[]) {
  const suffix = selection.order?.design || selection.tool === "song" ? 2 : 0;
  const id = `v-${swipeId}-${stable(...inputs)}`;
  return id.length + suffix <= 80 ? id : "v-" + stable(swipeId, ...inputs);
}

// Only an existing reservation is safe to replay for verification. The server
// compares the complete request before checking the revision or scheduling work.
async function attempt(ctx: Connection, sheet: Sheet, selection: Selection, first: string, identity: string) {
  const swipeId = sheet.job.id;
  const order = { ...selection.order, ...(selection.guide && { guide: selection.guide }), ...(selection.again && { again: true }),
    ...(sheet.job.voiceRoles && selection.tool === "voice" && { narrator: selection.narrator }) };
  const receipts = new Map(sheet.reservations?.map(r => [r.id, r]));
  let id = first;
  for (;;) {
    const receipt = receipts.get(id);
    if (!receipt) {
      if (seen(sheet, id)) differentOrder();
      return { id, order, existing: false, retry: id !== first };
    }
    // Generated IDs already bind the inputs. A member-selected ID can name
    // a different request, including a different order that was refused free.
    if (selection.request && id === first) {
      const at = selection.at ?? receipt.at ?? sheet.job.revision;
      if (!Number.isSafeInteger(at) || at < 0) differentOrder();
      await ctx.send({ op: "tool", swipeId, requestId: id, at, order });
    }
    if (receipt.freeRefusal !== true) return { id, order, existing: true, retry: id !== first };
    // Each confirmed refusal unlocks exactly one successor, stable across
    // processes, concurrent presses and a lost reply from that successor.
    receipts.delete(id);
    id = generatedId(swipeId, selection, identity, selection.again, first, id);
  }
}

async function result(ctx: Connection, selection: Selection, sheet: Sheet, id: string, maxCents: number,
  estimateCents = orderEstimate(selection.order, sheet.toolRates)) {
  const { out, name, tool } = selection;
  const swipeId = sheet.job.id;
  const status = "exodus video sheet status --sheet " + swipeId;
  const deadline = ctx.now() + 28 * 60_000;
  while (out && sheet.pending.some(p => p.id === id) && ctx.now() < deadline) {
    await ctx.sleep(5000);
    sheet = await ctx.status(swipeId);
  }
  const problem = sheet.problems?.find(p => p.id === id)?.reason;
  const ready = id === "product" || sheet.job.artifacts.some(a => a.id === id && a.url);
  const pending = sheet.pending.some(p => p.id === id);
  const remainingCents = sheet.budget.remainingCents;
  const page = sheet.page;
  maxCents = reserved(sheet, id) ?? maxCents;
  const facts = { ...pickIds(selection.order), tool, name, id, maxCents, ...(!problem && { estimateCents }), remainingCents, page };
  const lines = [`${tool} ${name}${pickLabel(facts)} · ${id} · ${ready ? "ready" : pending ? "ordered" : "check status"}`,
    `${problem ? "" : about(estimateCents) + " · "}${money(remainingCents)} remaining · ${page}`];
  if (!ready) {
    const error = problem ?? (pending && !out ? undefined : "The file is not ready. Check the order before continuing.");
    return answer(ctx.json, { ...facts, next: status }, [...lines, status], error);
  }
  const file = assetPath(swipeId, id);
  const sampleIds = selection.order?.design
    ? [id, id + "-2", id + "-3"].filter(sample => sheet.job.artifacts.some(a => a.id === sample && a.kind === "voice" && a.url))
    : undefined;
  if (sampleIds?.length) lines.push("Voice samples · " + sampleIds.join(", "));
  const next = `exodus video sheet pull ${id} --sheet ${swipeId} --out <new-file>`;
  if (out) await ctx.media.pull(file, out);
  return answer(ctx.json, { ...facts, file, sampleIds, ...(out ? { out } : { next }), ...(problem && { warning: problem }) },
    [...lines, out ? "Saved " + outsideLine(out) : next, ...(problem ? [outsideLine(problem)] : [])]);
}

async function references(ctx: Connection, sheet: Sheet, selection: Selection) {
  for (const id of selection.order?.refs ?? []) {
    if (id === "product" || sheet.job.artifacts.some(a => a.id === id)) continue;
    if (sheet.pending.some(p => p.id === id)) throw new SwipeError("That picture or voice is still being made. Wait for it before filming.");
    // Generated IDs include the source sheet so standalone orders can be composed.
    const source = /^v-(vs-[a-f0-9]{16})-/.exec(id)?.[1];
    if (!source || source === sheet.job.id) throw new SwipeError("Choose a current picture or voice ID from this sheet or a standalone order.");
    const other = await ctx.status(source);
    if (other.pending.some(p => p.id === id)) throw new SwipeError("Wait for the picture or voice before filming.");
    const item = other.job.artifacts.find(a => a.id === id);
    if (!item || !["picture", "voice"].includes(item.kind)) throw new SwipeError("Choose a finished picture or voice.");
    await ctx.send({ op: "reuse", swipeId: sheet.job.id, fromSheet: source, at: sheet.job.revision,
      kind: item.kind, requestId: id, name: id, refs: [] });
    sheet = await ctx.status(sheet.job.id);
  }
  return sheet;
}

async function orderCommand(args: string[], ctx: Connection, only: boolean) {
  const selection = readOrder(args, ctx, only);
  const { tool, name, order, again, quoteOnly, narrator, saved, quote } = selection;
  if (quoteOnly) {
    const source = selection.sheet ? await ctx.status(selection.sheet) : await catalog(ctx);
    const estimateCents = orderEstimate(order, source.toolRates);
    const maxCents = order && estimateCents == null && source.toolRates?.perSecondCents == null && order.tool === "clip"
      ? null : order ? ceiling(order, source.toolRates) : 0;
    const notice = tool === "song" && !order?.instrumental && "songPrice" in source && source.songPrice ? songNotice : undefined;
    return answer(ctx.json, { ...pickIds(order), tool, name, maxCents, estimateCents, notice }, [`${tool} ${name}${pickLabel(order ?? {})} · ${about(estimateCents)}`, ...(notice ? [notice] : [])]);
  }
  const account = await ctx.account();
  const productId = selection.sheet ? undefined : selection.product ?? await ctx.product();
  const identity = stable(account, selection.sheet, productId, tool, name, order, narrator, saved);
  const swipeId = selection.sheet ?? (await ctx.send({
    op: "start", mode: "scratch", standalone: order?.tool ?? "picture", productId, requestId: "one-" + identity,
    formats: narrator ? ["audio-voiceover"] : [], tools: true, model: "happywan",
  })).job.id;
  let sheet = await ctx.status(swipeId);
  const first = selection.request ?? generatedId(swipeId, selection, identity, again);
  const at = () => selection.at ?? sheet.job.revision;
  if (!order) {
    if (selection.request && reserved(sheet, first)) differentOrder();
    if (saved && !selection.request && sheet.job.artifacts.some(a => a.id === first && a.state === "earlier")) {
      sheet = await ctx.send({ op: "use", swipeId, result: first, at: at(), requestId: "use-" + stable(swipeId, first, at()) });
    }
    const previous = seen(sheet, first);
    if (saved && (!previous || selection.request)) sheet = await ctx.send({ op: "reuse", swipeId, requestId: first,
      at: previous && selection.at === undefined ? sheet.job.revision - 1 : at(),
      kind: "picture", subject: tool, name, refs: [], saved, ...(selection.guide && { guide: selection.guide }) });
    return result(ctx, selection, sheet, saved ? first : "product", 0);
  }
  const { id, order: input, existing, retry } = await attempt(ctx, sheet, selection, first, identity);
  if (!existing && (sheet.generation !== "on" || order.design && sheet.voiceDesign === "off"))
    throw new SwipeError("Generation is off. Check video and provider account access before ordering.");
  const maxCents = reserved(sheet, id) ?? ceiling(order, sheet.toolRates);
  const estimateCents = orderEstimate(order, sheet.toolRates);
  if (existing) return result(ctx, selection, sheet, id, maxCents, estimateCents);
  if (narrator && !sheet.job.formats.includes("audio-voiceover"))
    throw new SwipeError("Start a sheet with --narrator for narration.");
  const { budget, page } = sheet;
  const total = budget.spentCents + budget.heldCents + maxCents;
  if (selection.sheet && (!budget.approved || budget.remainingCents < maxCents)) {
    const next = `exodus video sheet limit ${(total / 100).toFixed(2)} --sheet ${swipeId}`;
    const reason = budget.approved ? "This order exceeds the remaining limit." : "This sheet has no approved limit.";
    return answer(ctx.json, { ...pickIds(order), tool, name, maxCents, estimateCents, totalCents: total, remainingCents: budget.remainingCents, next, page },
      [next, page], `${reason} Order · ${about(estimateCents)}. New limit ${money(total)}. If the member's yes covers this limit, run the next command. Otherwise ask first.`);
  }
  sheet = await references(ctx, sheet, selection);
  if (!selection.sheet && !(retry && budget.remainingCents >= maxCents)) {
    const needsIncrease = budget.approved && budget.remainingCents < maxCents;
    const currentOffer = quote === sheet.quoteId && sheet.proposedMaxCents === total;
    if (!quote || (needsIncrease && !currentOffer)) {
      const running = again && sheet.pending.find(p => p.kind === order.tool && p.name === order.name);
      if (running) throw new SwipeError(`Order ${running.id} is still running. Wait for it with exodus video sheet status --sheet ${swipeId}.`);
      if (budget.approved && !again && !needsIncrease) throw new SwipeError("Use the original command with its --quote to finish this order.");
      // An old yes can only replay its own order. Never accept a still-open
      // proposal at the wrong price, or use the first take's yes for a retake.
      if (quote && !retry && quote !== sheet.quoteId) await accept(ctx, swipeId, quote, id);
      const proposed = await offer(ctx, sheet, total);
      const quoteId = proposed.quoteId;
      if (!quoteId || (proposed.proposedMaxCents ?? proposed.budget.maxCents) !== total)
        throw new SwipeError("The price changed. Ask for the price again.");
      const pinned = args.filter((arg, i) => !/^--quote(=|$)/.test(arg) && args[i - 1] !== "--quote");
      if (!selection.product) pinned.push("--product", productId!);
      const next = ["exodus", "video", ...pinned, "--quote", quoteId, ...(ctx.json ? ["--json"] : [])].map(shellWord).join(" ");
      const notice = tool === "song" && !order.instrumental && (sheet.songPrice || proposed.songPrice) ? songNotice : undefined;
      return answer(ctx.json, { ...pickIds(order), tool, name, maxCents, estimateCents, totalCents: total, page, quoteId, next, notice },
        [`${tool} ${name}${pickLabel(order ?? {})} · ${about(estimateCents)} · ${page}`,
          ...(needsIncrease ? [`New limit ${money(total)}. The approved limit is ${money(budget.maxCents)}.`] : []),
          ...(notice ? [notice] : []), "Only after the member says yes, run", next]);
    }
    if (sheet.quoteId === quote && (sheet.proposedMaxCents ?? budget.maxCents) !== total)
      throw new SwipeError("The price changed. Run the command without --quote for a new price.");
    sheet = await accept(ctx, swipeId, quote, id);
    if (!sheet.budget.approved || sheet.budget.remainingCents < maxCents)
      throw new SwipeError("Check the approved amount before ordering again.");
  }
  sheet = await ctx.send({ op: "tool", swipeId, requestId: id, at: at(), order: input });
  return result(ctx, selection, sheet, id, maxCents, estimateCents);
}

export async function videoTools(argv: string[], deps: VideoDeps) {
  const json = argv.includes("--json");
  const [sub, ...args] = argv.filter(a => a !== "--json");
  try {
    const ctx = connection(deps, json);
    if (sub === "picks") return await showPicks(ctx, args);
    if (sub === "estimate") return await videoEstimate(args, ctx);
    if (sub === "sheet") return await sheetCommand(args, ctx);
    if (sub === "models") {
      if (args.length) throw new SwipeError("Run exodus video models with optional --json.");
      return await showModels(ctx);
    }
    if (sub === "song" && args[0] === "pick") return await pick(args.slice(1), ctx);
    return await orderCommand(sub === "quote" ? args : [sub, ...args], ctx, sub === "quote");
  } catch (e) {
    const message = e instanceof SwipeError ? outsideLine(e.message) :
      "Exodus could not confirm the result. Check the files and retry the same command without changing its request ID.";
    return answer(json, e instanceof SwipeError && e.code ? { code: e.code } : {}, [], message);
  }
}
