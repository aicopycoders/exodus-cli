import { counted } from "./image-order-lines.js";
import { dollars, heldTo, olderDashboard, ORDERS, refusal } from "./image-order-wait.js";
import { ASK_ABOVE_CENTS, numberOr, priceOnly, saidNotes, tallied } from "./place-order.js";
import { cutOrFault, isRecord, postOnce } from "./post-and-wait.js";
export const MOST = 50;
const PRICED_AS = { "nano-banana-2-1": "nano-banana-3" };
async function priceOf(run, deps) {
    const { quantities, aspect } = run;
    const model = run.model && (PRICED_AS[run.model] ?? run.model);
    const { post } = heldTo(deps, run.brand);
    const quote = async (lines) => {
        const res = await postOnce({ post: (path, body) => post(path, body), sleep: deps.sleep }, ORDERS, {
            adCopy: run.copy, preview: true,
            plan: { ...(model ? { model } : {}), lines: lines.map((line, at) => ({ key: `template-${at + 1}`, engine: "template", aspects: [aspect], ...line })) },
        }, cutOrFault);
        const data = res.ok && isRecord(res.data) ? res.data : {};
        const total = tallied(data) ?? 0;
        return { res, total, cents: numberOr(data.maxCents), ads: numberOr(data.ads) ?? total, notes: saidNotes(data) };
    };
    let price = await quote(quantities ? Object.entries(quantities).map(([adType, count]) => ({ adType, count })) : [{ adType: "auto" }]);
    if (!quantities) {
        const tooMany = price.res.status === 400;
        const makes = tooMany ? MOST : run.requested ? Math.min(MOST, Math.max(run.requested, price.ads)) : price.total;
        if (tooMany || (price.cents !== null && makes !== price.total))
            price = await quote([{ adType: "auto", count: makes }]);
    }
    return price;
}
export async function templatePrice(run, deps) {
    const { res, total } = await priceOf(run, deps);
    const free = isRecord(res.data) ? { ...res, data: { ...res.data, brandCap: null } } : res;
    return priceOnly(free, () => counted("template", total), total, false, "This dashboard can't name a price for a template run yet.");
}
export async function templateStop(run, deps) {
    const { yes } = run;
    const { res, total, cents, notes } = await priceOf(run, deps);
    if (olderDashboard(res))
        return null;
    if (cents === null) {
        if (yes)
            return null;
        const why = cutOrFault(res) ? "The dashboard didn't answer, so there is no price to go by. Nothing was made. Try again in a minute." : `${refusal(res)} Nothing was made.`;
        return res.status === 400 ? why : `${why} To start it without knowing the price, run the same command with --yes.`;
    }
    if (cents > ASK_ABOVE_CENTS && !yes) {
        return [`${counted("template", total)} cost about ${dollars(cents)}, and retries can push it higher. That is over ${dollars(ASK_ABOVE_CENTS)}, so nothing was made. ` +
                "To make them, run the same command with --yes.", ...notes].join(" ");
    }
    for (const line of [`Making ${counted("template", total)}. ${total === 1 ? "It costs" : "They cost"} about ${dollars(cents)}.`, ...notes])
        deps.say(line);
    return null;
}
