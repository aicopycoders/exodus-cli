import { createHash, randomUUID } from "node:crypto";
import { getCommandActiveBrand } from "../lib/command-brand.js";
import { resolveActiveBrand } from "../lib/layout.js";
import { videoRun } from "../lib/telemetry.js";
import type { ApiResponse } from "../lib/client.js";
import type { FlowResult, VideoDeps } from "./video-job-deps.js";
import { money } from "./video-job-quote.js";
import { PRODUCTS_PATH, type ProductRow } from "./video-products.js";
import { publicView, start, swipeCommand, type Result } from "./video-swipe.js";
import { parseInput, sources } from "./video-swipe-args.js";
import { sheetChange, type Impact } from "./video-sheet-changes.js";
import { checked, identifier, memberDeps, SWIPE_PATH, SwipeError } from "./video-swipe-files.js";

export type Rates = Record<string, number | null>;
export type Sheet = Result & {
  impact?: Impact;
  toolRates?: Rates; proposedMaxCents?: number; pickedSongId?: string;
  reservations?: { id: string; maxCents: number; at?: number; freeRefusal?: boolean }[];
  songPrice?: unknown;
};
export const songNotice = "The maximum for a song with lyrics includes speech checks on up to two takes.";
const chooseProduct = "Run exodus video products and choose one --product with a pack photo.";
export function stable(...values: unknown[]) {
  return createHash("sha256").update(JSON.stringify(values)).digest("hex").slice(0, 40);
}

export function answer(json: boolean, facts: object, lines: string[], error?: string): FlowResult {
  return { code: error ? 1 : 0, lines: json
    ? [JSON.stringify({ ok: !error, ...facts, ...(error && { error }) })]
    : [...(error ? [error] : []), ...lines] };
}

function reply(response: ApiResponse<unknown>) {
  if (!response.ok) {
    const code = (response.data as { error?: { code?: string } } | undefined)?.error?.code;
    // PILOT_OFF is not about this member's access or keys. `checked` shows the server's own words for it.
    if (code !== "PILOT_OFF" && (response.status === 403 || ["ENGINE_OFF", "ACCOUNT_REQUIRED", "PRIVATE_TOOLS_OFF"].includes(code ?? "")))
      throw new SwipeError("Check video access and the provider accounts for this brand before ordering.");
  }
  return checked(response);
}

export function connection(deps: VideoDeps, json: boolean) {
  const brand = getCommandActiveBrand() ?? resolveActiveBrand().slug ?? "";
  const media = memberDeps(deps, brand);
  const get = async (path: string) => reply(await deps.get(path, { activeBrandOverride: brand }));
  const account = async () => {
    const who = await get("/api/v2/whoami") as { userId: string; workspaceId: string };
    if (!who?.userId || !who.workspaceId) throw new SwipeError("Check your account and active brand with exodus whoami.");
    return stable(who.userId, who.workspaceId);
  };
  const product = async () => {
    const { products } = await get(PRODUCTS_PATH) as { products: ProductRow[] };
    if (products?.length !== 1 || !products[0].hasPackPhoto)
      throw new SwipeError(chooseProduct);
    return identifier(products[0].productId, "the product");
  };
  async function send(body: { op: string; swipeId?: string; [key: string]: unknown }): Promise<Sheet> {
    const raw = reply(await media.post(SWIPE_PATH, body)) as Sheet;
    const view = publicView(raw);
    if (body.swipeId && view.job.id !== body.swipeId) throw new SwipeError("Check the sheet ID and try again.");
    view.page = deps.dashboardUrl.replace(/\/+$/, "") + view.page;
    const proposed = raw.proposedMaxCents;
    if (proposed !== undefined && (!Number.isSafeInteger(proposed) || proposed < 1 || proposed < view.budget.maxCents))
      throw new SwipeError("Check the current limit before asking for a larger one.");
    return { ...view, impact: raw.impact, toolRates: raw.toolRates, reservations: raw.reservations, songPrice: raw.songPrice,
      pickedSongId: (raw.job as { pickedSongId?: string }).pickedSongId,
      ...(proposed && { proposedMaxCents: proposed, quoteId: identifier(raw.quoteId ?? "", "the quote"), expiresAt: raw.expiresAt }) };
  }
  const status = (swipeId: string) => send({ op: "status", swipeId });
  return { json, media, account, product, get, send, status, now: deps.now, sleep: deps.sleep };
}
export type Connection = ReturnType<typeof connection>;

export function offer(ctx: Connection, sheet: Sheet, cents: number) {
  const { quoteId, expiresAt, budget, proposedMaxCents } = sheet;
  if (!Number.isSafeInteger(cents) || cents < 1) throw new SwipeError("Choose a positive amount in whole cents.");
  if (quoteId && (proposedMaxCents ?? budget.maxCents) === cents && expiresAt && expiresAt > ctx.now()) return sheet;
  // Reapproving a rotated key may leave both the sheet revision and total unchanged.
  const requestId = "price-" + (budget.approved && budget.maxCents === cents
    ? randomUUID() : stable(sheet.job.id, sheet.job.revision, cents, quoteId, budget.maxCents));
  return ctx.send({ op: "price", swipeId: sheet.job.id, requestId, maxCents: cents });
}

export function accept(ctx: Connection, swipeId: string, quoteId: string, orderId?: string) {
  return ctx.send({ op: "price", swipeId, quoteId, requestId: "yes-" + stable(swipeId, quoteId, orderId) });
}

async function limit(args: string[], ctx: Connection) {
  const p = parseInput("sheet limit", args, ctx.media, ["sheet", "quote"], undefined);
  const id = p.id("sheet");
  if (p.words.length !== (p.has("quote") ? 0 : 1) || (!p.has("quote") && !/^\d+(?:\.\d{1,2})?$/.test(p.words[0])))
    throw new SwipeError("Give one total in dollars, such as 2.50, or accept it with --quote.");
  const [whole, fraction = ""] = (p.words[0] ?? "").split(".");
  const cents = Number(whole + fraction.padEnd(2, "0"));
  const yes = p.has("quote");
  const result = yes ? await accept(ctx, id, p.id("quote")) : await offer(ctx, await ctx.status(id), cents);
  const { budget, page, quoteId } = result;
  const maxCents = yes ? budget.maxCents : result.proposedMaxCents ?? budget.maxCents;
  if (yes && !budget.approved || !yes && (!quoteId || maxCents !== cents))
    throw new SwipeError("Check the current limit with exodus video sheet status --sheet " + id + ".");
  const next = !yes && `exodus video sheet limit --sheet ${id} --quote ${quoteId}`;
  const notice = next && result.songPrice ? songNotice : undefined;
  const proposal = yes ? result.proposedMaxCents : undefined;
  return answer(ctx.json, { id, maxCents, remainingCents: budget.remainingCents, page, notice,
    ...(proposal && { proposedMaxCents: proposal }), ...(next && { quoteId, next }) },
    [`Sheet ${id} · ${yes ? "Approved" : "Proposed"} total ${money(maxCents)} · ${page}`,
      ...(proposal ? [`Proposed total ${money(proposal)} awaits approval.`] : []),
      ...(notice ? [notice] : []),
      ...(next ? ["If the member's yes covers this total, run the next command. Otherwise ask first.", next] : [money(budget.remainingCents) + " remaining."])]);
}

export async function sheetCommand(args: string[], ctx: Connection) {
  const [verb, ...rest] = args;
  if (verb === "depends" || verb === "use") return sheetChange(verb, rest, ctx);
  if (verb === "limit") return limit(rest, ctx);
  if (["status", "approve", "save", "import", "feedback", "pull", "finish"].includes(verb)) {
    if (rest.some(arg => /^--swipe(=|$)/.test(arg))) throw new SwipeError("Choose the sheet with --sheet.");
    const alias = rest.map(arg => arg.replace(/^--sheet(?==|$)/, "--swipe"));
    return swipeCommand([verb, ...alias, ...(ctx.json ? ["--json"] : [])], ctx.media);
  }
  const p = parseInput("sheet", verb === "start" ? rest : args, ctx.media,
    ["style", "draft", "product", ...sources, "script-file", "request", "model", "resolution", "narrator"], 0, ["narrator"]);
  if (!p.has("draft") && !p.has("product")) throw new SwipeError(chooseProduct);
  if (p.has("script-file") && (p.has("draft") || sources.some(p.has))) throw new SwipeError("Choose one ad or one script file.");
  const requestId = p.has("request") ? p.id("request") : "sheet-" + randomUUID();
  const body = await start(p, ctx.media, requestId, p.has("narrator") ? ["audio-voiceover"] : []);
  const { job, page } = await ctx.send({ ...body, ...(p.has("style") && { style: p.required("style") }) });
  const run = videoRun.getStore();
  if (run) run.sheet = job.id;
  return answer(ctx.json, { id: job.id, page }, [`Sheet ${job.id} · ${page}`]);
}
