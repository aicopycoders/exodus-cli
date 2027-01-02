import { createHash, randomUUID } from "node:crypto";
import { getCommandActiveBrand } from "../lib/command-brand.js";
import { resolveActiveBrand } from "../lib/layout.js";
import { videoRun } from "../lib/telemetry.js";
import { money } from "./video-job-quote.js";
import { PRODUCTS_PATH } from "./video-products.js";
import { publicView, start, swipeCommand } from "./video-swipe.js";
import { parseInput, sources } from "./video-swipe-args.js";
import { sheetChange } from "./video-sheet-changes.js";
import { checked, identifier, memberDeps, SWIPE_PATH, SwipeError } from "./video-swipe-files.js";
export const songNotice = "The maximum for a song with lyrics includes speech checks on up to two takes.";
const chooseProduct = "Run exodus video products and choose one --product with a pack photo.";
export function stable(...values) {
    return createHash("sha256").update(JSON.stringify(values)).digest("hex").slice(0, 40);
}
export function answer(json, facts, lines, error) {
    return { code: error ? 1 : 0, lines: json
            ? [JSON.stringify({ ok: !error, ...facts, ...(error && { error }) })]
            : [...(error ? [error] : []), ...lines] };
}
function reply(response) {
    if (!response.ok) {
        const code = response.data?.error?.code;
        if (code !== "PILOT_OFF" && (response.status === 403 || ["ENGINE_OFF", "ACCOUNT_REQUIRED", "PRIVATE_TOOLS_OFF"].includes(code ?? "")))
            throw new SwipeError("Check video access and the provider accounts for this brand before ordering.");
    }
    return checked(response);
}
export function connection(deps, json) {
    const brand = getCommandActiveBrand() ?? resolveActiveBrand().slug ?? "";
    const media = memberDeps(deps, brand);
    const get = async (path) => reply(await deps.get(path, { activeBrandOverride: brand }));
    const account = async () => {
        const who = await get("/api/v2/whoami");
        if (!who?.userId || !who.workspaceId)
            throw new SwipeError("Check your account and active brand with exodus whoami.");
        return stable(who.userId, who.workspaceId);
    };
    const product = async () => {
        const { products } = await get(PRODUCTS_PATH);
        if (products?.length !== 1 || !products[0].hasPackPhoto)
            throw new SwipeError(chooseProduct);
        return identifier(products[0].productId, "the product");
    };
    async function send(body) {
        const raw = reply(await media.post(SWIPE_PATH, body));
        const view = publicView(raw);
        if (body.swipeId && view.job.id !== body.swipeId)
            throw new SwipeError("Check the sheet ID and try again.");
        view.page = deps.dashboardUrl.replace(/\/+$/, "") + view.page;
        const proposed = raw.proposedMaxCents;
        if (proposed !== undefined && (!Number.isSafeInteger(proposed) || proposed < 1 || proposed < view.budget.maxCents))
            throw new SwipeError("Check the current limit before asking for a larger one.");
        return { ...view, impact: raw.impact, toolRates: raw.toolRates, reservations: raw.reservations, songPrice: raw.songPrice,
            pickedSongId: raw.job.pickedSongId,
            ...(proposed && { proposedMaxCents: proposed, quoteId: identifier(raw.quoteId ?? "", "the quote"), expiresAt: raw.expiresAt }) };
    }
    const status = (swipeId) => send({ op: "status", swipeId });
    return { json, media, account, product, get, send, status, now: deps.now, sleep: deps.sleep };
}
export function offer(ctx, sheet, cents) {
    const { quoteId, expiresAt, budget, proposedMaxCents } = sheet;
    if (!Number.isSafeInteger(cents) || cents < 1)
        throw new SwipeError("Choose a positive amount in whole cents.");
    if (quoteId && (proposedMaxCents ?? budget.maxCents) === cents && expiresAt && expiresAt > ctx.now())
        return sheet;
    const requestId = "price-" + (budget.approved && budget.maxCents === cents
        ? randomUUID() : stable(sheet.job.id, sheet.job.revision, cents, quoteId, budget.maxCents));
    return ctx.send({ op: "price", swipeId: sheet.job.id, requestId, maxCents: cents });
}
export function accept(ctx, swipeId, quoteId, orderId) {
    return ctx.send({ op: "price", swipeId, quoteId, requestId: "yes-" + stable(swipeId, quoteId, orderId) });
}
async function limit(args, ctx) {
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
        ...(proposal && { proposedMaxCents: proposal }), ...(next && { quoteId, next }) }, [`Sheet ${id} · ${yes ? "Approved" : "Proposed"} total ${money(maxCents)} · ${page}`,
        ...(proposal ? [`Proposed total ${money(proposal)} awaits approval.`] : []),
        ...(notice ? [notice] : []),
        ...(next ? ["If the member's yes covers this total, run the next command. Otherwise ask first.", next] : [money(budget.remainingCents) + " remaining."])]);
}
export async function sheetCommand(args, ctx) {
    const [verb, ...rest] = args;
    if (verb === "depends" || verb === "use")
        return sheetChange(verb, rest, ctx);
    if (verb === "limit")
        return limit(rest, ctx);
    if (["status", "approve", "save", "import", "feedback", "pull", "finish"].includes(verb)) {
        if (rest.some(arg => /^--swipe(=|$)/.test(arg)))
            throw new SwipeError("Choose the sheet with --sheet.");
        const alias = rest.map(arg => arg.replace(/^--sheet(?==|$)/, "--swipe"));
        return swipeCommand([verb, ...alias, ...(ctx.json ? ["--json"] : [])], ctx.media);
    }
    const p = parseInput("sheet", verb === "start" ? rest : args, ctx.media, ["style", "draft", "product", ...sources, "script-file", "request", "model", "resolution", "narrator"], 0, ["narrator"]);
    if (!p.has("draft") && !p.has("product"))
        throw new SwipeError(chooseProduct);
    if (p.has("script-file") && (p.has("draft") || sources.some(p.has)))
        throw new SwipeError("Choose one ad or one script file.");
    const requestId = p.has("request") ? p.id("request") : "sheet-" + randomUUID();
    const body = await start(p, ctx.media, requestId, p.has("narrator") ? ["audio-voiceover"] : []);
    const { job, page } = await ctx.send({ ...body, ...(p.has("style") && { style: p.required("style") }) });
    const run = videoRun.getStore();
    if (run)
        run.sheet = job.id;
    return answer(ctx.json, { id: job.id, page }, [`Sheet ${job.id} · ${page}`]);
}
