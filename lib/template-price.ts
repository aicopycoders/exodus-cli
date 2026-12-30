// `exodus template run` starts on a route that names no price, so the image order door is asked what the same pictures
// cost before one starts.
import { counted } from "./image-order-lines.js";
import { dollars, heldTo, olderDashboard, ORDERS, refusal, type Answer, type Brand, type ImageOrderDeps } from "./image-order-wait.js";
import { ASK_ABOVE_CENTS, numberOr, priceOnly, saidNotes, tallied } from "./place-order.js";
import { cutOrFault, isRecord, postOnce } from "./post-and-wait.js";

export interface TemplateRun {
  copy: string; aspect: string;
  /** Only when the member picked one. */
  model?: string;
  /** What --requested-count said. A run makes at least one picture for each pasted ad, whatever it says. */
  requested?: number;
  /** How many of each ad type, on a manual run. */
  quantities?: Record<string, number>;
  brand: Brand; yes: boolean;
}

/** The most pictures one run makes. */
export const MOST = 50;
/** One the order door has no price for, and the one nearest to it that it has. */
const PRICED_AS: Record<string, string> = { "nano-banana-2-1": "nano-banana-3" };

type Deps = Pick<ImageOrderDeps, "post" | "get" | "sleep" | "say">;

/** What the order door says the run's pictures cost. Nothing is made. */
async function priceOf(run: TemplateRun, deps: Deps) {
  const { quantities, aspect } = run;
  const model = run.model && (PRICED_AS[run.model] ?? run.model);
  const { post } = heldTo(deps, run.brand);
  const quote = async (lines: { adType: string; count?: number }[]) => {
    const res = await postOnce({ post: (path, body) => post(path, body as object), sleep: deps.sleep }, ORDERS, {
      adCopy: run.copy, preview: true,
      plan: { ...(model ? { model } : {}), lines: lines.map((line, at) => ({ key: `template-${at + 1}`, engine: "template", aspects: [aspect], ...line })) },
    }, cutOrFault);
    const data = res.ok && isRecord(res.data) ? res.data : {};
    const total = tallied(data) ?? 0;
    return { res, total, cents: numberOr(data.maxCents), ads: numberOr(data.ads) ?? total, notes: saidNotes(data) };
  };

  let price = await quote(quantities ? Object.entries(quantities).map(([adType, count]) => ({ adType, count })) : [{ adType: "auto" }]);
  if (!quantities) {
    // Without a number the door says four pictures, or one for each ad, and turns down more ads than a run makes.
    const tooMany = price.res.status === 400;
    const makes = tooMany ? MOST : run.requested ? Math.min(MOST, Math.max(run.requested, price.ads)) : price.total;
    if (tooMany || (price.cents !== null && makes !== price.total)) price = await quote([{ adType: "auto", count: makes }]);
  }
  return price;
}

/** `--price`: what the run would cost, and nothing made. */
export async function templatePrice(run: TemplateRun, deps: Deps): Promise<Answer> {
  const { res, total } = await priceOf(run, deps);
  // A template run isn't held to the number of pictures a brand set for its orders.
  const free = isRecord(res.data) ? { ...res, data: { ...res.data, brandCap: null } } : res;
  return priceOnly(free, () => counted("template", total), total, false, "This dashboard can't name a price for a template run yet.");
}

/** Why the run may not start, or null when it may. The price is said on the way. */
export async function templateStop(run: TemplateRun, deps: Deps): Promise<string | null> {
  const { yes } = run;
  const { res, total, cents, notes } = await priceOf(run, deps);
  // A dashboard too old to name a price starts the run as it always has.
  if (olderDashboard(res)) return null;
  if (cents === null) {
    if (yes) return null;
    const why = cutOrFault(res) ? "The dashboard didn't answer, so there is no price to go by. Nothing was made. Try again in a minute." : `${refusal(res)} Nothing was made.`;
    // The run itself would be refused the same way.
    return res.status === 400 ? why : `${why} To start it without knowing the price, run the same command with --yes.`;
  }
  if (cents > ASK_ABOVE_CENTS && !yes) {
    return [`${counted("template", total)} cost about ${dollars(cents)}, and retries can push it higher. That is over ${dollars(ASK_ABOVE_CENTS)}, so nothing was made. ` +
      "To make them, run the same command with --yes.", ...notes].join(" ");
  }
  for (const line of [`Making ${counted("template", total)}. ${total === 1 ? "It costs" : "They cost"} about ${dollars(cents)}.`, ...notes]) deps.say(line);
  return null;
}
