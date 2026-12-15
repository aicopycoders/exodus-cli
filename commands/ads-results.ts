import { apiGet, apiPost } from "../lib/client.js";
import { memberAdHeadline } from "../lib/member-preview-text.js";
import { percent } from "../lib/meta-ads.js";
import { runStatusLabel } from "../lib/runStatus.js";
import { redactEmails } from "../lib/redact-emails.js";
import { memberText } from "../lib/redact-links.js";
import { terminalText } from "./brand/info.js";

export const resultsHelp = `
List and show are read-only. They use the daily sync and no Meta Ads MCP is needed.
  exodus ads imports                         Last 25 winner imports
  exodus ads winners                         Marked winners
  exodus ads gaps                            Competitor-only gaps on the default axis
  exodus ads patterns | cards                Saved cards, pending and reviewed
  exodus ads review <id> keep|reject|undo    Preview a card decision
Repeat a preview with --yes --revision <hash> to save it. All accept --json.
No command here starts an analysis or spends money.`;

// Keep the published CLI projection explicit even when the server adds fields.
const fields = new Set([
  "brand", "items", "limit", "candidateLimitPerBrand", "id", "_id", "decision", "applied", "revision",
  "source", "pageName", "pageId", "adAccountId", "adAccountName", "country", "minedAt", "status", "startedAt",
  "completedAt", "error", "libraryAdsScraped", "winners", "accountAdId", "outcome", "missing", "reason", "swipeAdId", "created",
  "brandName", "format", "headline", "bodyText", "verdict", "designatedAt", "winnerStatus", "sentence", "resultType",
  "results", "resultsShare", "spend", "costPerResult", "asOf", "objective", "awarenessLevel", "campaignRole", "selectionBasis",
  "strategistNote", "metrics", "costPerResultDisplay", "ctr", "ctrDisplay", "cpc", "cpcDisplay", "spendDisplay",
  "impressions", "reach", "clicks", "optimizationGoal", "currency", "syncedAt",
  "createdAt", "claim", "layer", "subLayer", "rung", "support", "confidence", "swapCost", "declineReason", "review",
  "issues", "rawLayer", "rawRung", "adPreview", "coverage", "total", "ownAds", "tagged", "ours", "unknownTags", "untaggedAds",
  "tagging", "axis", "matrix", "secondaryId", "axisLabel", "secondaryLabel", "breakdown", "label", "counts", "nobody",
  "unplaced", "rows", "columns", "states", "value", "competitor", "competitorBrands", "state",
]);

const phases: Record<string, string> = {
  validating: "Checking the package…", matching: "Matching winners…", enriching: "Filling in the gaps…",
};

type Item = {
  _id?: string; id?: string; headline?: string; bodyText?: string; brandName?: string;
  verdict?: { sentence?: string } | string; designatedAt?: string;
  metrics?: { ctr?: number; ctrDisplay?: string };
  source?: { pageName?: string; adAccountName?: string; pageId?: string; adAccountId?: string }; startedAt?: string; status?: string; error?: string;
  winners?: { accountAdId: string; outcome: string; created?: boolean; reason?: string; missing?: string[] }[];
  value?: string; label?: string; competitor?: number; competitorBrands?: number;
  review?: string | null; claim?: string; support?: string; subLayer?: string; confidence?: string;
};
type Result = {
  brand: string; items: Item[]; axis?: string; decision?: string; applied?: boolean; revision?: string;
  matrix?: { axisLabel: string; secondaryLabel: string; secondaryId: string; counts: { nobody: number }; unplaced: number };
  coverage?: { total: number; ownAds: number; tagged: number; ours: number; unknownTags: number; untaggedAds: number; tagging: boolean };
};

function render(view: string, result: Result) {
  const { brand, items, coverage, axis, revision, decision, applied } = result;
  const lines = [brand + " · " + view];
  if (view === "imports") lines.push("Latest 25 imports");
  if (view === "winners") lines.push("Up to 500 recent designations per own brand");
  if (coverage) {
    lines.push(`Tagged ads: ${coverage.tagged} · ours: ${coverage.ours} · loaded: ${coverage.total} · unknown tags: ${coverage.unknownTags} · without usable tags: ${coverage.untaggedAds}`);
    if (coverage.tagging) lines.push("Tagging is still in progress.");
    if (coverage.ownAds === 0) lines.push("No ads of yours in this sample. Gaps may include things you already ran.");
    const grid = result.matrix;
    if (grid) lines.push(`Matrix ${grid.axisLabel} × ${grid.secondaryLabel} · ${grid.counts.nobody} empty cells · ${grid.unplaced} unplaced ads. See --json for cells.`);
    if (axis) lines.push("Them only · " + (grid?.axisLabel ?? axis));
  }
  if (!items.length) lines.push("No rows to show.");
  let queue = "";
  for (const item of items) {
    if (item.winners) {
      const source = item.source;
      const name = source?.pageName || source?.adAccountName || source?.pageId || source?.adAccountId || "Unknown source";
      const status = phases[item.status ?? ""] ?? runStatusLabel(item.status);
      lines.push([item._id, item.startedAt, name, status, item.error].filter(Boolean).join(" · "));
      for (const row of item.winners) {
        const change = row.created === undefined ? "—" : row.created ? "created" : "updated";
        const missing = row.missing?.map(word => word.replaceAll("-", " ")).join(", ");
        lines.push([row.accountAdId, row.outcome, change, missing, row.reason].filter(Boolean).join(" · "));
      }
    } else if (view === "winners") {
      const title = item.headline?.trim() || item.bodyText?.split(/\r?\n/).map(line => line.trim()).find(Boolean)
        || `Ad from ${item.brandName?.trim()}`;
      const ctr = item.metrics?.ctr ?? Number.parseFloat(item.metrics?.ctrDisplay ?? "");
      lines.push([item._id, title, Number.isFinite(ctr) && percent(ctr) + " CTR", item.designatedAt,
        typeof item.verdict === "object" && item.verdict.sentence].filter(Boolean).join(" · "));
    } else if (coverage) {
      lines.push(`${item.label ?? item.value} · ${item.competitor} ${item.competitor === 1 ? "ad" : "ads"} from ${item.competitorBrands} ${item.competitorBrands === 1 ? "brand" : "brands"}`);
    } else {
      const next = item.review ? "Reviewed" : "Needs a ruling";
      if (view === "cards" && queue !== next) lines.push(next);
      queue = next;
      const label = item.review === "approved" ? "KEPT" : item.review === "rejected" ? "REJECTED" : view === "cards" ? null : next;
      lines.push([item.id, label, item.subLayer, item.claim, item.support, item.confidence].filter(Boolean).join(" · "));
    }
  }
  if (revision) lines.push(`Preview · ${decision}. Repeat with --yes --revision ${revision}`);
  if (applied) lines.push("Saved.");
  return lines;
}

const base = "/api/v2/member/ads/";
function request(view: string, args: string[]) {
  const options = { redirect: "error" } as const;
  if (view !== "review") return args.length ? null : apiGet<Result>(base + view, options);
  const [id, decision, ...flags] = args;
  if (!id?.trim() || id.startsWith("--") || id.length > 256 || !["keep", "reject", "undo"].includes(decision)) return null;
  if (!flags.length) return apiPost<Result>(base + view, { id, decision }, options);
  const revision = flags[flags.indexOf("--revision") + 1];
  if (flags.length !== 3 || !flags.includes("--yes") || !flags.includes("--revision") || !/^[a-f0-9]{64}$/.test(revision)) return null;
  return apiPost<Result>(base + view, { id, decision, yes: true, revision }, options);
}

export async function adResults(sub: string): Promise<boolean> {
  const view = sub === "patterns" ? "cards" : sub;
  if (!["imports", "winners", "gaps", "cards", "review"].includes(view)) return false;
  const args = process.argv.slice(3);
  const json = args.includes("--json");
  const fail = (error: string) => {
    process.exitCode = 1;
    if (json) console.log(JSON.stringify({ error }));
    else console.error(error);
    return true;
  };
  const retry = "Check ad results on the dashboard.";
  try {
    const [name, ...rest] = args.filter(word => word !== "--json");
    const res = name === sub && await request(view, rest);
    if (!res) return fail("Check exodus ads --help. Saving a review requires --yes and --revision <hash>.");
    if (res.status === 401) return fail("Use your personal Exodus key.");
    if (res.status === 403) return fail("Check your selected brand and feature access.");
    if (res.status === 404) return fail("This server does not support ad results yet. Open the dashboard.");
    if (res.status === 409) return fail("The card changed. Preview it again.");
    if (res.status === 400) return fail("Check the card and decision with exodus ads cards.");
    if (!res.ok || !res.data?.brand || !Array.isArray(res.data.items)) return fail(retry);
    const safe = JSON.stringify(res.data, function (field, value) {
      if (field && !Array.isArray(this) && !fields.has(field)) return undefined;
      if (typeof value !== "string") return value;
      if (field === "headline" && !memberAdHeadline(value)) return undefined;
      return redactEmails(memberText(value, field !== "error" && field !== "reason"));
    });
    if (json) console.log(safe);
    else for (const line of render(view, JSON.parse(safe)))
      console.log(terminalText(line));
    return true;
  } catch {
    return fail(retry);
  }
}
