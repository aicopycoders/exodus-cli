import { createHash } from "node:crypto";
import { dollars, failed, heldTo, refusal, sentence } from "./image-order-wait.js";
import { firstMissing } from "./library-picture.js";
import { folderOf, forPrice, namePictures, sendPictures, sentBefore } from "./named-pictures.js";
import { placeOrder, priceOnly } from "./place-order.js";
import { cutOrFault, isRecord, postOnce } from "./post-and-wait.js";
import { sameOrder } from "./same-order.js";
import { isError } from "./text-flag.js";
import { takenLine } from "./which-picture.js";
async function tooOld({ kind, needs }, on) {
    if (!needs)
        return null;
    const res = await on.get(kind.path).catch(() => null);
    if (!res || cutOrFault(res))
        return "The dashboard didn't answer. Try again in a minute.";
    if (!isRecord(res.data) || !Array.isArray(res.data.takes))
        return refusal(res, kind.older);
    return res.data.takes.includes(needs.field) ? null : needs.without;
}
export async function orderFromPictures(order, json, deps) {
    const { kind, ask, total, body, what, costs, beside = false } = order, { request, added } = ask;
    const stop = (why) => failed(json, `${sentence(why)} Nothing was made.`);
    const problem = deps.problem();
    if (problem)
        return failed(json, problem);
    const brand = await deps.whose();
    if (isError(brand))
        return stop(brand.error);
    const on = heldTo(deps, brand), home = { dashboard: deps.dashboardUrl, workspaceId: brand.workspaceId };
    const old = await tooOld(order, on);
    if (old)
        return stop(old);
    const name = (without) => namePictures({ pictures: order.pictures, added, drawn: order.drawn }, home, on, without);
    const say = ({ sources, added: extra }) => {
        for (const line of [...sources.map((which) => takenLine(which, on.cwd, order.as)), ...extra.map(({ which }) => takenLine(which, on.cwd, "Goes in"))])
            if (line)
                on.say(line);
    };
    if (ask.price) {
        const named = name();
        if (isError(named))
            return stop(named.error);
        const missing = await firstMissing([...named.sources, ...named.added.map(({ which }) => which)], on);
        if (missing)
            return stop(missing.error);
        say(named);
        const res = await postOnce(on, kind.path, body(forPrice(named), { preview: true }), cutOrFault);
        return priceOnly(res, what, total, json, kind.older, costs);
    }
    const found = sameOrder((without) => {
        const named = name(without);
        if (isError(named))
            return named;
        const [source] = named.sources, mark = createHash("sha256").update(JSON.stringify([order.decides, added.map(({ as }) => as ?? null), named.mark])).digest("hex");
        return { named, placed: { kind, request, out: ask.out ?? (beside && source.kind === "saved" ? source.dir : undefined), mark } };
    }, { kind, request, out: ask.out }, home, on);
    if (isError(found))
        return stop(found.error);
    const { named, placed, earlier } = found, same = earlier?.record.fingerprint === placed.mark;
    if (!earlier)
        say(named);
    if (order.aside)
        on.say(order.aside);
    const ready = earlier?.record.orderId && !request ? { imageIds: [], added: [] } : await sendPictures(named, on);
    if (isError(ready))
        return stop(ready.error);
    const before = same ? sentBefore(earlier.record) : {}, sent = { ...ready, ...before, drawn: ready.drawn ?? before.drawn };
    const paid = {
        ...placed, out: placed.out ?? (beside ? folderOf(sent.imageIds[0], home, on.cwd) : undefined), wait: ask.wait, timeoutMs: ask.timeoutMs, name: order.name, total,
        asked: { ...body(sent, {}), ...(order.pictures.length === 1 ? { picture: order.pictures[0] } : { pictures: order.pictures }) },
        body: (idempotencyKey) => body(sent, { idempotencyKey }),
        making: (about) => `Making ${what(total, brand.slug)}.${about === null ? "" : ` ${total === 1 ? "It costs" : "They cost"} ${costs?.(about) ?? `about ${dollars(about)}`}.`}`,
        again: () => orderFromPictures({ ...order, aside: undefined }, json, deps),
    };
    return placeOrder(paid, earlier, home, json, on);
}
