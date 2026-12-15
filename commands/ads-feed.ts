import { apiPost } from "../lib/client.js";
import { sanitizeForTerminal, type FlowResult } from "../lib/meta-ads.js";
import { outsideLine as one } from "../lib/outside-text.js";
import { redactEmails } from "../lib/redact-emails.js";
import { memberText, workflowText } from "../lib/redact-links.js";

const help = {
  feed: `exodus ads feed [--list trending|top500|new] [--sort top|newest|longest]
  [--all] [--options] [--filter ID ...] [--offset N] [--json]
Browse Find → Top ads, starting on Trending. Each page has up to 40 ads.
Find starts in your brand's niche when available. Use --all to clear it.
Explicit filters replace the starting niche. Use --options to see filter IDs and counts. Repeat --filter for more picks.
Keep the same filters and pass nextOffset to --offset for the next page.`,
  brands: `exodus ads brands [--show all|following|hidden] [--sort liveAds|pages|name]
  [--q "name"] [--offset N] [--json]
Browse Find → Top brands, starting with the most live ads. Each page has up to 24 brands.
Keep the same filters and pass nextOffset to --offset for the next page.`,
};

type Action = keyof typeof help;
export function subcommandHelp() {
  const sub = process.argv.slice(3).find(arg => arg !== "--json");
  return sub === "feed" || sub === "brands" ? help[sub] : null;
}

type Page = {
  state: "ready" | "empty";
  brand: string;
  total?: number;
  pageSize?: number;
  brandReadLimit?: number;
  nextOffset?: number;
  dashboard?: string;
  list?: string;
  weekLabel?: string;
  preset?: string;
  ads?: { id: string; rank: number | null; brand: string; brandId: string; hook: string | null; oneLine: string;
    days: number | null; seconds: number | null; format: string | null }[];
  brands?: { id: string; rank: number | null; name: string; liveAds: number; pages: number;
    niche?: string; followed: boolean; hidden: boolean }[];
  options?: { id: string; label: string; count?: number }[];
};

const text = (value: string, prose = false) => redactEmails(workflowText(prose ? value : memberText(value)));

// Only scalar metrics may pass through without text filtering.
function validMetrics(page: Page) {
  const numeric = (...values: unknown[]) => values.every(n => n == null || Number.isFinite(n));
  const flag = (value: unknown) => value === undefined || typeof value === "boolean";
  return numeric(page.total, page.pageSize, page.nextOffset, page.brandReadLimit)
    && !page.ads?.some(ad => !numeric(ad.rank, ad.days, ad.seconds))
    && !page.brands?.some(b => !numeric(b.rank, b.liveAds, b.pages) || !flag(b.followed) || !flag(b.hidden))
    && !page.options?.some(option => !numeric(option.count));
}

// Keep only Find fields even if a newer server includes extra media or metadata.
function publicPage(action: Action, data: Page): Page {
  const { state, total, nextOffset, weekLabel, list, pageSize } = data;
  const brand = text(data.brand);
  if (state === "empty") return { state, brand };
  const dashboard = action === "feed" ? "/find?scope=top" : "/find?scope=topbrands";
  const common = { state, brand, total, pageSize, nextOffset, dashboard: data.dashboard === dashboard ? dashboard : undefined };
  if (action === "brands") return {
    ...common, brandReadLimit: data.brandReadLimit,
    brands: data.brands?.map(({ id, rank, name, liveAds, pages, niche, followed, hidden }) => ({
      id: text(id), rank, name: text(name), liveAds, pages, niche: niche && text(niche), followed, hidden,
    })),
  };
  return {
    ...common, preset: data.preset && text(data.preset), weekLabel: weekLabel && text(weekLabel), list: list && text(list),
    ads: data.ads?.map(({ id, rank, brand, brandId, hook, oneLine, days, seconds, format }) => ({
      id: text(id), rank, brand: text(brand), brandId: brandId && text(brandId), hook: hook && text(hook, true),
      oneLine: text(oneLine, true), days, seconds, format: format && text(format),
    })),
    options: data.options?.map(({ id, label, count }) => ({ id: text(id), label: text(label), count })),
  };
}

function parse(action: Action, args: string[]) {
  const body: Record<string, string | number | boolean | string[]> = {};
  const filters: string[] = [];
  const allowed = action === "feed" ? ["list", "sort", "filter", "offset"] : ["show", "sort", "q", "offset"];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--json") continue;
    if (arg === "--all" && action === "feed" && !body.all) {
      body.all = true;
      continue;
    }
    if (arg === "--options" && action === "feed" && !body.options) {
      body.options = true;
      continue;
    }
    const key = arg.slice(2).split("=")[0];
    if (!arg.startsWith("--") || !allowed.includes(key) || Object.hasOwn(body, key)) return null;
    const value = arg.includes("=") ? arg.slice(key.length + 3) : args[++i];
    if (!value?.trim() || value.startsWith("--") || value.length > 4096) return null;
    if (key === "filter") filters.push(value);
    else if (key === "offset") {
      if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) return null;
      body.offset = Number(value);
    } else body[key] = value;
  }
  if (filters.length) body.filters = filters;
  return body;
}

// Names, hooks and labels are other brands' words: each stays on its own row, after the rank or the CLI's flag.
function display(data: Page) {
  if (data.state === "empty") return ["The Find chart isn't ready yet."];
  const lines = [`${one(data.brand)} · ${data.total ?? 0} results`];
  if (data.brandReadLimit) lines.push(`Find reads up to ${data.brandReadLimit} brands before filtering.`);
  if (data.preset) lines.push(`Niche filter ${one(data.preset)} · use --all to clear it`);
  for (const ad of data.ads ?? []) lines.push(`${ad.rank ?? "–"}  ${one(ad.id)}  ${one(ad.brand)}  ${one(ad.hook || ad.oneLine)}`);
  for (const b of data.brands ?? []) lines.push(`${b.rank ?? "–"}  ${one(b.id)}  ${one(b.name)}  ${b.liveAds} live ads · ${b.pages} pages${b.followed ? " · following" : ""}${b.hidden ? " · hidden" : ""}`);
  if (data.nextOffset != null) lines.push(`Next page with the same flags and --offset ${data.nextOffset}`);
  for (const f of data.options ?? []) lines.push(`--filter ${one(f.id)}  ${one(f.label)}${f.count === undefined ? "" : " (" + f.count + ")"}`);
  return lines.map(line => text(sanitizeForTerminal(line), true));
}

export async function browseFind(action: Action): Promise<FlowResult> {
  const argv = process.argv.slice(3);
  const json = argv.includes("--json");
  const start = argv.findIndex(arg => arg !== "--json");
  const fail = (error: string) => ({ code: 1, lines: [json ? JSON.stringify({ error }) : error] });
  const body = argv[start] === action && parse(action, argv.slice(start + 1));
  if (!body) return fail(help[action]);
  const fallback = "Could not read Find. Check your connection and personal key.";
  try {
    const response = await apiPost<Page>("/api/v2/member/ads/" + action, body);
    if (!response.ok) {
      switch (response.status) {
        case 400: return fail("Check the Find filters and offset."
          + (action === "feed" ? " Run exodus ads feed --options for current filter IDs." : "") + "\n" + help[action]);
        case 401: return fail("Use your personal Exodus key.");
        case 403: return fail("Choose a brand you manage with access to Top ads.");
        case 404: return fail("This server does not support this command yet. Open Find in the dashboard.");
        default: return fail(fallback);
      }
    }
    const data = response.data;
    if (data.state !== "empty" && (data.state !== "ready" || !Array.isArray(action === "feed" ? data.ads : data.brands))) {
      return fail(fallback);
    }
    const page = publicPage(action, data);
    if (!validMetrics(page)) return fail(fallback);
    return { code: 0, lines: json ? [JSON.stringify(page)] : display(page) };
  } catch {
    return fail(fallback);
  }
}
