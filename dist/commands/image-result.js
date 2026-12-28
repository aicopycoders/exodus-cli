import { readResultAsk } from "../lib/image-order-args.js";
import { everyOrder, savedOrders } from "../lib/image-order-folder.js";
import { failed, heldTo, isGone, letGo, refusal } from "../lib/image-order-wait.js";
import { MIXED } from "../lib/mixed-order.js";
import { folderOf } from "../lib/named-pictures.js";
import { EDITS, LIKES } from "../lib/picture-edits-order.js";
import { collect } from "../lib/place-order.js";
import { cutOrFault, isRecord } from "../lib/post-and-wait.js";
import { isError } from "../lib/text-flag.js";
import { WINNER_ORDERS } from "../lib/winner-orders.js";
import { winnerPictures } from "../lib/winner-pictures.js";
import { FROM_TEMPLATE } from "./image-from.js";
import { mixedResult } from "./image-mix.js";
import { imageResult, UNANSWERED } from "./image-order.js";
const KINDS = { edit: EDITS, like: LIKES, from: FROM_TEMPLATE };
const isWinners = (kind) => kind in WINNER_ORDERS;
const isMine = (kind) => kind === undefined || kind === MIXED.name || kind in KINDS || isWinners(kind);
export async function pictureResult(args, deps) {
    const json = args.includes("--json"), plain = () => imageResult(args, deps);
    const ask = readResultAsk(args);
    if (isError(ask) || deps.problem())
        return plain();
    const brand = await deps.whose();
    if (isError(brand))
        return failed(json, brand.error);
    const on = heldTo(deps, brand), home = { dashboard: deps.dashboardUrl, workspaceId: brand.workspaceId };
    const orders = everyOrder(deps.cwd, ask.out, home).filter(({ record }) => (record.orderId || record.parts) && isMine(record.kind));
    const known = ask.orderId ? orders.find(({ record }) => (record.parts ? record.requestId : record.orderId) === ask.orderId) : orders[0];
    if (known?.record.parts)
        return mixedResult(known, ask.out, ask.wait ? ask.timeoutMs : 0, json, on);
    const orderId = ask.orderId ?? known?.record.orderId;
    if (!orderId || (known && !known.record.kind))
        return plain();
    const kindOf = (made) => isWinners(made) ? winnerPictures(made, on) : KINDS[made] ?? EDITS;
    const res = await on.get(EDITS.at(orderId)).catch(() => null);
    if (!res?.ok || !isRecord(res.data)) {
        const silent = !res || cutOrFault(res);
        if (!known)
            return imageResult(args, deps, silent);
        if (silent)
            return failed(json, UNANSWERED);
        return failed(json, isGone(res) ? `The dashboard doesn't have that order any more.${letGo(res, known, deps.now())}` : refusal(res, kindOf(known.record.kind ?? "").older));
    }
    const run = res.data, made = known?.record.kind ?? run.kind;
    const kind = kindOf(made);
    const beside = ask.out ?? (made === "edit" || isWinners(made) ? folderOf(run.from[0]?.imageId, home, on.cwd) : undefined);
    return collect(kind.read(run), savedOrders(deps.cwd, ask.out, home, kind.name), beside, home, ask.wait ? ask.timeoutMs : 0, json, on, kind);
}
