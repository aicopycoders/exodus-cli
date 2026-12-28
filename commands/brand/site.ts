import { apiGet, apiPost } from "../../lib/client.js";
import { memberError, memberText } from "../../lib/crash-scrub.js";
import { money } from "../video-job-quote.js";
import { terminalText } from "./info.js";

export const SITE_HELP = `
  exodus brand site find <url> [--quote <id>] [--json]
  exodus brand site read [--page <url>] [--quote <id>] [--json]
  exodus brand site status [--json]
  exodus brand site accept <id> [--json]
  exodus brand site dismiss <id> [--json]
    Find sets the site on your only brand or creates your first brand.
    Find and read give a free price first. Repeat with --quote to pay.
    The quote is also the request id. For retries, reuse it with --quote and optionally --request.
    Review the colors and buyer suggestions with status before choosing a buyer.`;

const FACTS = {
  ready: "yes",
  "to-place": "found on the page, not on a product yet. Open the first tab on /scripts and follow Facts and offers to save them for the right product",
  "none-found": "the page was read and gave none. Open the first tab on /scripts and follow Facts and offers to write them",
  missing: "none yet",
};
type Buyer = { id: string; name: string; who: string; hook: string; inMap: boolean };
type Reply = {
  brand: string | null; name?: string; site?: string; hasKey: boolean; facts?: string; foundFacts?: string[]; status: string;
  readId?: string; reason?: string; step?: string; pagesRead?: number; colors: string[]; suggestedColors: string[];
  buyerReadId?: string; buyers: Buyer[]; host?: string; repeated?: boolean;
  quote?: { maxCents: number; quoteId: string }; accepted?: string; added?: boolean; dismissed?: string;
  error?: string | { message?: string };
};
const usage = () => Error(SITE_HELP.trim());
const label = (s: string) => memberText(s, true).replace(/[\r\n\t]/g, " ");
const token = /^[a-f0-9]{64}$/;
function parse(args: string[]) {
  const [, action, ...rest] = args.filter(a => a !== "--json");
  if (!["find", "read", "status", "accept", "dismiss"].includes(action)) throw usage();
  const paid = action === "read" || action === "find";
  const value = () => {
    const s = rest.shift();
    if (!s?.trim() || s.startsWith("--") || /\p{Cc}/u.test(s) || s.length > 2048) throw usage();
    return s;
  };
  if (!paid) {
    const id = action === "status" ? undefined : value();
    if (rest.length || (id && !token.test(id))) throw usage();
    return { action, body: { id } };
  }
  const site = action === "find" ? value() : undefined;
  const flags = new Map<string, string>();
  while (rest.length) {
    const key = rest.shift()!;
    if (flags.has(key) || !(key === "--quote" || key === "--request" || (key === "--page" && !site))) throw usage();
    flags.set(key, value());
  }
  // As in the dashboard, treat a bare host as HTTPS and a path as relative to the brand site.
  const input = flags.get("--page")?.trim();
  const page = input && /^[^/:]+\.[^/:]+(?:\/|$)/.test(input) ? "https://" + input : input;
  const quoteId = flags.get("--quote"), requestId = flags.get("--request");
  if ((quoteId && !token.test(quoteId)) || (requestId && requestId !== quoteId)) throw usage();
  const raw = site ?? page;
  // A bare address is read as a host ("user:pass@shop.com") and as a path, so a login in either place is caught.
  const addresses = !raw ? [] : /^https?:\/\//i.test(raw) ? [raw] : ["https://" + raw, "https://example.org/" + raw];
  // A quote or bracket in a path can end the link matcher before a private query.
  if (addresses.flatMap(a => [a, a.replace(/[\s'"<>]/g, "")]).some(a => memberText(a, true) !== a)) {
    throw Error("Use a public address without private details.");
  }
  return { action, body: { ...(site && { site }), ...(page && { page }), ...(quoteId && { quoteId }) }, raw, quoteId };
}

export async function runSite(args: string[]) {
  const json = args.includes("--json");
  const display = (fields: object, text: string) =>
    console.log(json ? JSON.stringify({ ok: true, ...fields }) : terminalText(text));
  try {
    const { action, body, raw, quoteId } = parse(args);
    const path = "/api/v2/member/site/" + action;
    const res = action === "status" ? await apiGet<Reply>(path) : await apiPost<Reply>(path, body);
    if (res.status === 404) throw Error("This server lacks site commands. Open Brand in the dashboard.");
    const data = res.data, error = data?.error;
    if (!res.ok) throw Error((typeof error === "string" ? error : error?.message) || "Site request failed.");
    const invalid = () => Error("Check exodus brand site status before retrying.");
    if (!data || (data.brand !== null && !data.brand)) throw invalid();
    const brand = data.brand && memberText(data.brand);
    const readId = data.readId && memberText(data.readId);
    if (action === "status") {
      const { pagesRead, hasKey } = data;
      const facts = data.facts !== undefined && Object.hasOwn(FACTS, data.facts) ? data.facts as keyof typeof FACTS : undefined;
      const foundFacts = data.foundFacts?.map(f => memberText(f, true));
      const status = memberText(data.status), step = data.step && memberText(data.step);
      const buyerReadId = data.buyerReadId && memberText(data.buyerReadId);
      const name = data.name && memberText(data.name, true), site = data.site && memberText(data.site);
      const colors = data.colors.map(c => memberText(c)), suggestedColors = data.suggestedColors.map(c => memberText(c));
      const reason = data.reason && memberError(data.reason);
      if (data.buyers.some(b => !token.test(b.id))) throw invalid();
      const buyers = data.buyers.map(({ id, name, who, hook, inMap }) =>
        ({ id, name: memberText(name, true), who: memberText(who, true), hook: memberText(hook, true), inMap }));
      const lines = [
        brand ? [brand, name, site, status, step, (pagesRead ?? 0) + " pages"].filter(Boolean).join(" · ")
          : "No brand yet. Use exodus brand site find <url>.",
        ...(reason ? [reason] : []),
        ...(facts ? ["Product facts: " + FACTS[facts], ...(foundFacts ?? []).map(f => "- " + label(f))] : []),
        "Brand colors: " + (colors.join(", ") || "none"),
        "Site colors: " + (suggestedColors.join(", ") || "none"),
        "Buyer suggestions:",
        ...buyers.map(b => [b.id, label(b.name), label(b.who), label(b.hook), b.inMap ? "in map" : ""].join(" ")),
      ];
      return display({ brand, name, site, hasKey, facts, foundFacts, status, reason, readId, step, pagesRead,
        colors, suggestedColors, buyerReadId, buyers }, lines.join("\n"));
    }
    if (action === "accept" || action === "dismiss") {
      const { accepted, added, dismissed } = data;
      if (!brand || (action === "accept" ? accepted : dismissed) !== body.id) throw invalid();
      const result = dismissed ? "Dismissed" : added ? "Added to buyer map" : "Already in buyer map";
      return display({ brand, accepted, added, dismissed }, brand + " · " + result + " · " + body.id);
    }
    if (quoteId) {
      if (!brand || !readId) throw invalid();
      return display({ brand, readId, repeated: data.repeated, requestId: quoteId },
        `${brand} · Read ${readId}. Check exodus brand site status.`);
    }
    const { quote } = data;
    const host = data.host && memberText(data.host);
    if (!quote || !token.test(quote.quoteId) || !Number.isSafeInteger(quote.maxCents) || quote.maxCents < 0) throw invalid();
    const arg = raw ? (action === "read" ? " --page " : " ") + "'" + raw.replaceAll("'", "'\\''") + "'" : "";
    const pressCommand = `exodus brand site ${action}${arg} --quote ${quote.quoteId}${json ? " --json" : ""}`;
    const price = "at most " + money(quote.maxCents);
    display({ brand, host, price, quote: { quoteId: quote.quoteId, maxCents: quote.maxCents }, pressCommand },
      `${brand ?? "New brand"} · ${host ?? "Site read"} · ${price}\nTo press it: ${pressCommand}`);
  } catch (e) {
    process.exitCode = 1;
    const error = terminalText(memberError(e instanceof Error ? e.message : "Site request failed."));
    if (json) console.log(JSON.stringify({ ok: false, error }));
    else console.error(error);
  }
}
