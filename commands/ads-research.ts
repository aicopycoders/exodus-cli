import { parseArgs } from "node:util";
import { apiGet, type ApiResponse } from "../lib/client.js";
import { sanitizeForTerminal, type FlowResult } from "../lib/meta-ads.js";
import { memberText } from "../lib/redact-links.js";
import { printResult } from "../lib/top-library.js";
import { memberFailure, validId } from "./video-member.js";

const fields = new Set([
  "brand", "brands", "owner", "id", "name", "runs", "run", "status", "statusLabel", "startedAt", "completedAt", "error",
  "summary", "queuedNote", "coverageLine", "skippedSources", "source", "reason",
  "brandsProcessed", "totalEligible", "adsFound", "newAdsStored", "failureKind", "totalImages",
  "rows", "truncated", "cluster", "label", "kind", "rank", "supportCount", "likeSum", "thin", "updatedAt",
  "evidence", "adId", "platform", "text", "createdAt", "likeCount", "parentId", "syncedAt", "swipeAdId",
]);

type Cluster = { id: string; label: string; kind: string; supportCount: number; evidence: { text: string }[] };
type Answer = {
  brand: string;
  runs?: { id: string; startedAt: string; status: string; statusLabel?: string; summary: string; queuedNote?: string | null; error?: string }[];
  brands?: { name: string; rows: Cluster[]; truncated: boolean }[];
  owner?: { name: string };
  cluster?: Cluster;
  run?: { id: string; name: string; status: string; statusLabel?: string; totalImages?: number; error?: string;
    skippedSources?: { source: string; reason: string }[] };
};

function display(data: Answer) {
  const lines = ["Active brand · " + data.brand];
  const summary = (row: Cluster) => [row.id, row.kind, row.label, row.supportCount + " comments"].join(" · ");
  if (data.runs) {
    lines.push("Latest mining runs (up to 10)");
    if (!data.runs.length) lines.push("No mining runs yet.");
    for (const run of data.runs) {
      lines.push([run.id, run.startedAt, run.statusLabel ?? run.status, run.summary, run.queuedNote, run.error]
        .filter(Boolean).join(" · "));
    }
  } else if (data.brands) {
    if (!data.brands.length) lines.push("No own brands to show.");
    for (const brand of data.brands) {
      lines.push(brand.name, ...brand.rows.map(summary));
      if (!brand.rows.length) lines.push("No saved clusters.");
      if (brand.truncated) lines.push("List truncated to the dashboard's strongest 200 groups.");
    }
  } else if (data.cluster) {
    if (data.owner) lines.push(data.owner.name);
    lines.push(summary(data.cluster), ...data.cluster.evidence.map(item => "  " + item.text));
  } else if (data.run) {
    const run = data.run;
    lines.push([run.id, run.name, run.statusLabel ?? run.status, run.totalImages === undefined ? "" : run.totalImages + " images", run.error]
      .filter(Boolean).join(" · "));
    for (const skip of run.skippedSources ?? []) lines.push("Skipped " + skip.source + " · " + skip.reason);
  }
  return lines.map(sanitizeForTerminal);
}

export async function research(args: string[], get: (path: string) => Promise<ApiResponse<unknown>>): Promise<FlowResult> {
  const fail = (message: string) => memberFailure(args, message);
  let parsed;
  try {
    parsed = parseArgs({ args, allowPositionals: true, options: { json: { type: "boolean" } } });
  } catch { return fail("Check the flags. Only --json is supported."); }
  const [action, op, id, extra] = parsed.positionals;
  let path;
  if (action === "history" && op === undefined) path = "ads/history";
  else if (action === "clusters" && op === "list" && id === undefined) path = "ads/clusters";
  else if (action === "clusters" && op === "show" && validId(id) && extra === undefined) path = "ads/clusters/show?id=" + id;
  else if (action === "scrape" && op === "status" && validId(id) && extra === undefined) path = "image/scrape/status?id=" + id;
  else return fail(action === "scrape" ? "Use image scrape status <id>." : "Use ads history, ads clusters list or ads clusters show <id>.");
  try {
    const res = await get("/api/v2/member/" + path);
    if (res.status === 404) return fail("This server does not support this command yet. Use the dashboard.");
    if (res.status === 401 || res.status === 403) return fail("Check your personal key, brand and feature access.");
    if (res.status === 400) return fail("Check the ID and selected brand.");
    if (!res.ok) return fail("Could not read the saved results.");
    const json = JSON.stringify(res.data, function (key, value) {
      if (key && !Array.isArray(this) && !fields.has(key)) return undefined;
      return typeof value === "string" ? memberText(sanitizeForTerminal(value), key !== "error" && key !== "reason") : value;
    });
    const data: Answer = JSON.parse(json);
    if (!data.brand || !(data.runs || data.brands || data.cluster || data.run)) return fail("Missing research results.");
    return { code: 0, lines: parsed.values.json ? [json] : display(data) };
  } catch { return fail("Could not read the saved results. Check the dashboard."); }
}

export async function runResearch() {
  printResult(await research(process.argv.slice(3), path => apiGet(path, { redirect: "error" })));
}
