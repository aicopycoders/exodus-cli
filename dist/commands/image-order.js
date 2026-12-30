import { createHash } from "node:crypto";
import { readAsk, readResultAsk } from "../lib/image-order-args.js";
import { folderMark, lookedIn, savedOrders } from "../lib/image-order-folder.js";
import { counted, linesOf, OLDER } from "../lib/image-order-lines.js";
import { liveDeps, print } from "../lib/image-order-live.js";
import { failed, heldTo, IMAGE_ORDERS, isGone, letGo, orderPath, ORDERS, refusal, } from "../lib/image-order-wait.js";
import { outsideLine } from "../lib/outside-text.js";
import { collect, earlierOrder, fullPrice, placeOrder, priceOnly, tallied, withWriting } from "../lib/place-order.js";
import { cantDraw } from "../lib/native-templates.js";
import { cutOrFault, postOnce, viewIn } from "../lib/post-and-wait.js";
import { isError } from "../lib/text-flag.js";
const listed = (all) => all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`;
const askedLine = (ask, total, brand) => `${counted(ask.type, total)}, ${listed(ask.aspects)}${brand ? `, for ${outsideLine(brand)}` : ""}`;
const makingLine = (ask, total, about, brand) => `Making ${askedLine(ask, total, brand)}.${about === null ? "" : ` ${total === 1 ? "It costs" : "They cost"} ${withWriting(about)}.`}`;
const nameOf = (ask) => ask.name ?? (ask.copy ?? ask.direction ?? "").split(/\s+/).slice(0, 6).join(" ").slice(0, 80);
const askedRecord = (ask) => ({
    type: ask.type, count: ask.count ?? null, aspects: ask.aspects, script: ask.file ?? null, direction: ask.direction ?? null,
    style: ask.style ?? null, person: ask.person ?? null, persona: ask.persona ?? null, model: ask.model ?? null,
    ...(ask.mechanism ? { mechanism: ask.mechanism } : {}), ...(ask.formats.length ? { formats: ask.formats } : {}), ...(ask.realistic ? { realistic: true } : {}),
    ...(ask.phone ? { phone: ask.phone } : {}),
});
const fingerprint = (ask, brand, cwd) => createHash("sha256")
    .update(JSON.stringify([brand, { ...askedRecord(ask), script: folderMark(cwd, ask.file) ?? null }, ask.copy ?? null, ask.name ?? null, folderMark(cwd, ask.out) ?? null])).digest("hex");
const orderBody = (ask, requestId) => JSON.parse(JSON.stringify({
    name: nameOf(ask), adCopy: ask.copy, steering: ask.direction, persona: ask.persona, mechanism: ask.mechanism, person: ask.person,
    phone: ask.phone, realistic: ask.realistic || undefined,
    plan: { model: ask.model, confirmLargeRun: ask.yes || undefined, lines: linesOf(ask) },
    confirm: ask.yes || undefined, preview: ask.price || undefined, idempotencyKey: requestId,
}));
export async function imageOrder(args, deps) {
    const json = args.includes("--json");
    const ask = readAsk(args, deps);
    if (isError(ask))
        return failed(json, ask.error);
    const problem = deps.problem();
    if (problem)
        return failed(json, problem);
    const brand = await deps.whose();
    if (isError(brand))
        return failed(json, `${brand.error} Nothing was made.`);
    const on = heldTo(deps, brand), home = { dashboard: deps.dashboardUrl, workspaceId: brand.workspaceId };
    const kind = { ...IMAGE_ORDERS, older: OLDER[ask.type] };
    const total = ask.count === undefined || (ask.type === "template" && ask.formats.length) ? undefined : ask.count * ask.aspects.length;
    if (ask.left)
        on.say(ask.left);
    const order = {
        kind, request: ask.request, out: ask.out, wait: ask.wait, timeoutMs: ask.timeoutMs, name: nameOf(ask), total,
        asked: askedRecord(ask), mark: fingerprint(ask, brand.slug, deps.cwd), body: (requestId) => orderBody(ask, requestId),
        making: (about, answer) => makingLine(ask, total ?? tallied(answer) ?? 0, about, brand.slug),
    };
    const earlier = ask.price ? undefined : earlierOrder(order, home, deps);
    const cant = earlier ? null : await cantDraw({ kinds: [ask], phone: ask.phone }, on);
    if (cant)
        return failed(json, `${cant} Nothing was made.`);
    if (ask.price) {
        const res = await postOnce({ post: (path, body) => on.post(path, body), sleep: deps.sleep }, ORDERS, orderBody(ask, deps.newId()), cutOrFault);
        return priceOnly(res, (count, of) => askedLine(ask, count, of), total, json, kind.older, fullPrice);
    }
    return placeOrder(order, earlier, home, json, on);
}
export const UNANSWERED = "The dashboard didn't answer. The order goes on without it. Try again in a minute.";
export async function imageResult(args, deps, unsure = false) {
    const json = args.includes("--json");
    const ask = readResultAsk(args);
    if (isError(ask))
        return failed(json, ask.error);
    const problem = deps.problem();
    if (problem)
        return failed(json, problem);
    const brand = await deps.whose();
    if (isError(brand))
        return failed(json, brand.error);
    const on = heldTo(deps, brand), home = { dashboard: deps.dashboardUrl, workspaceId: brand.workspaceId };
    const saved = savedOrders(deps.cwd, ask.out, home);
    const orderId = ask.orderId ?? saved.find(({ record }) => record.orderId)?.record.orderId;
    if (!orderId)
        return failed(json, `No order${brand.slug ? ` for ${outsideLine(brand.slug)}` : ""} was found in ${lookedIn(deps.cwd)}. Name one: exodus image result <id>`);
    const res = await on.get(orderPath(orderId)).catch(() => null);
    const view = viewIn(res);
    if (!res || cutOrFault(res) || (res.ok && !view))
        return failed(json, UNANSWERED);
    if (unsure && isGone(res))
        return failed(json, "That order couldn't be read just now. Try again in a minute, and check the id if it stays that way.");
    if (!view)
        return failed(json, `${refusal(res)}${letGo(res, saved.find(({ record }) => record.orderId === orderId), deps.now())}`);
    return collect(IMAGE_ORDERS.read(view), saved, ask.out, home, ask.wait ? ask.timeoutMs : 0, json, on, IMAGE_ORDERS);
}
export async function printImageOrder(flow, args) {
    print(await flow(args, liveDeps()), args.includes("--json"));
}
