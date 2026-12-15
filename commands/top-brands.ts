import { brandActions, runDiscovery } from "./discovery.js";
import { outsideLine as one } from "../lib/outside-text.js";
import {
  defaultTopLibraryDeps,
  failureOf,
  parseLimit,
  plural,
  positionals,
  printResult,
  usageError,
  type FlowResult,
  type TopLibraryDeps,
} from "../lib/top-library.js";

export const helpText = `
exodus top-brands — browse Top brands and manage discovery preferences

The same list as Top brands on the dashboard (Find → Top brands): each brand's live ads, how many of its ads are on this week's
chart, and its pages. A hide applies to you on every brand. Hiding a brand removes its follow on this brand but keeps its pages in Competitors.

Usage:
  exodus top-brands list [--limit n] [--json]

  exodus top-brands pages [brand-id] [--cursor c] [--json]
  exodus top-brands suggestions [--cursor c] [--json]
  exodus top-brands follow|unfollow|hide|show <brand-id or page-id> [--json]
  exodus top-brands dismiss <brand-id> [--restore] [--json]

Flags:
  --limit <n>   How many brands to show, 1–500 (default 40)
  --json        Machine-readable JSON instead of the list

Reading it:
  Live-ad counts are estimates, so they read approximately: "~7.4K" is about
  7,400. A brand's ads on this week's chart:  exodus top-ads list --brand "<name>"

Notes:
  • If Top ads isn't turned on for your account, this says so.
  • Use pages for current follows first. Page IDs include the brand ID and a colon.
  • Follow stops without making a request because research can cost money.
  • Use Find to hide a brand you also follow on another brand, to show a brand if that restores a follow,
    or to unfollow if a competitor would be removed.
  • Unfollowing a page releases it across brands in this workspace.

Examples:
  exodus top-brands list
  exodus top-brands list --limit 10
`.trim();

export const MAX_LIMIT = 500;
const VALUE_FLAGS = new Set(["limit", "cursor"]);

const PAGE_KINDS: Record<string, string> = { main: "main page", persona: "persona page", related: "related page" };

export interface TopBrand {
  rank?: number;
  name?: string;
  liveAds?: string;
  chartAds?: number;
  pages?: { name?: string; kind?: string; liveAds?: string | null }[];
}

type BrandsAnswer = { state?: string; message?: string; total?: number; brands?: TopBrand[] };

/** A brand's and a page's name are theirs, not ours: each stays on its own row, after the rank or the indent. */
export function formatBrands(data: BrandsAnswer): string[] {
  if (data.state === "empty") return [one(data.message) || "There is no Top ads chart yet."];
  const brands = Array.isArray(data.brands) ? data.brands : [];
  if (brands.length === 0) return ["No brands yet."];
  const total = typeof data.total === "number" ? data.total : brands.length;
  const lines = [`Top brands: showing ${brands.length} of ${total}, by live ads`];
  for (const brand of brands) {
    const chart = typeof brand.chartAds === "number" ? ` · ${plural(brand.chartAds, "ad")} on this week's chart` : "";
    const rank = typeof brand.rank === "number" ? String(brand.rank) : one(brand.rank) || "—";
    lines.push("", `${rank}. ${one(brand.name) || "—"} — ${one(brand.liveAds) || "—"} live ads${chart}`);
    for (const page of brand.pages ?? []) {
      const live = one(page.liveAds);
      const kind = PAGE_KINDS[one(page.kind)] ?? "page";
      lines.push(`   ${one(page.name) || "—"} (${kind})${live ? ` — ${live} live ads` : ""}`);
    }
  }
  if (total > brands.length) lines.push("", `More with --limit (up to ${MAX_LIMIT}).`);
  lines.push("", 'A brand\'s ads on this week\'s chart:  exodus top-ads list --brand "<name>"');
  return lines;
}

export async function listFlow(limit: number | undefined, json: boolean, deps: TopLibraryDeps): Promise<FlowResult> {
  const res = await deps.get(`/api/v2/top-brands${limit === undefined ? "" : `?limit=${limit}`}`);
  const failed = failureOf(res, "top-brands list", json, deps);
  if (failed) return failed;
  if (json) return { code: 0, lines: [JSON.stringify(res.data)] };
  return { code: 0, lines: formatBrands((res.data ?? {}) as BrandsAnswer) };
}

export async function run(flags: Record<string, string | boolean>): Promise<void> {
  const [sub] = positionals(VALUE_FLAGS);
  if (!sub || sub === "help") {
    console.log(helpText);
    return;
  }
  if (brandActions.includes(sub)) return runDiscovery();
  if (sub === "list") {
    const limit = parseLimit(flags["limit"], MAX_LIMIT);
    if (!limit.ok) usageError(limit.message, "exodus top-brands list [--limit n] [--json]");
    return printResult(await listFlow(limit.limit, flags["json"] === true, defaultTopLibraryDeps));
  }
  console.error(`Unknown subcommand: "${sub}"\n`);
  console.log(helpText);
  process.exit(1);
}
