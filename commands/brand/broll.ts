import { apiGet, apiPost } from "../../lib/client.js";
import { brollText } from "../../lib/redact-links.js";
import { terminalText } from "./info.js";

export const BROLL_READ_HELP = `exodus brand broll search "<words>" [--json]  Show up to 24 matches, strongest first
  exodus brand broll status [importId] [--json]  Kit counts and latest import progress
  exodus brand broll dismiss <importId> [--yes --revision <hash>] [--json]
                                Preview hiding the finished import notice. Keeps all clips.`;

type Result = {
  brand: string;
  logo?: boolean;
  productPhotos?: number;
  items?: Array<{
    id: string; kind: string; media: string; durationSec?: number; description: string;
    match?: string; readState?: string; from?: string; seen?: string; said?: string;
  }>;
  capped?: boolean;
  counts?: { total: number; byFrom: Record<string, number>; byKind: Record<string, number>; needsYou: number };
  adsReady?: number;
  last?: {
    importId: string; from: string; status: string; in: number; beingRead: number;
    items: Array<{ label: string; clips: number; state: string }>;
    notUsed: Array<{ name: string; why: string }>;
    refusal?: { message: string };
  } | null;
  revision?: string;
  dismissed?: string;
};

function lines(data: Result, action: string) {
  const { items, counts, last, dismissed, revision } = data;
  const out = ["brand: " + data.brand];
  if (dismissed) return [...out, "Dismissed import notice " + dismissed + ". All clips kept."];
  if (items) {
    if (action === "search") out.push(data.capped ? `Showing the ${items.length} strongest matches. More may match.`
      : `${items.length} matching clips`);
    for (const item of items) {
      const length = item.durationSec !== undefined ? ` ${item.durationSec.toFixed(1)}s` : "";
      out.push(`  ${item.id}  ${item.kind} (${item.media}${length})  ${item.description}`);
      out.push([item.from ?? "upload", item.match, item.readState, item.seen, item.said].filter(Boolean).join(" · "));
    }
  }
  if (counts) {
    out.push(`${counts.total} kit items · ${counts.needsYou} need permission · ${data.adsReady} ads ready`);
    for (const group of [counts.byFrom, counts.byKind])
      out.push(Object.entries(group).map(([key, n]) => key + " " + n).join(" · "));
    if (!last) out.push("No import notice.");
  }
  if (last) {
    out.push(`${last.importId} · ${last.from} · ${last.status} · ${last.in} added · ${last.beingRead} being read · ${last.notUsed.length} not used`);
    if (last.status === "running") {
      const done = last.items.filter(item => item.state === "done" || item.state === "failed").length;
      const source = last.from === "ads" ? "ad" : "file";
      out.push(`${done} of ${last.items.length} ${source}${last.items.length === 1 ? "" : "s"} done`);
    }
    for (const [i, row] of last.items.entries()) out.push(`${row.label || "Ad " + (i + 1)} · ${row.state} · ${row.clips} clips`);
    for (const row of last.notUsed) out.push(row.name + " · " + row.why);
    if (last.refusal) out.push(last.refusal.message);
    if (revision) out.push("Hide this notice and keep all clips? To confirm, run",
      `exodus brand broll dismiss ${last.importId} --yes --revision ${revision}`);
  }
  return out;
}

// Only print dashboard fields, even if a different server includes media or source references.
const fields = [
  "brand", "logo", "productPhotos", "items", "capped", "id", "kind", "media", "description", "durationSec",
  "permission", "seen", "said", "from", "createdAt", "readState", "match", "counts", "total", "needsYou",
  "byFrom", "upload", "drive", "ad", "byKind", "screen", "result", "testimonial", "crew", "product", "legal",
  "adsReady", "last", "importId", "status", "in", "beingRead", "startedAt", "finishedAt", "label", "clips",
  "state", "startDate", "notUsed", "name", "why", "refusal", "code", "message", "revision", "dismissed",
];

const base = "/api/v2/member/broll";
function request([action, value, ...rest]: string[]) {
  if (action === "status" && value === undefined) return apiGet<Result>(base + "/status");
  if (!value?.trim() || value.startsWith("--") || value.length > 256) return null;
  if (!rest.length) {
    if (action === "search") return apiGet<Result>(base + "?search=" + encodeURIComponent(value));
    if (action === "status" || action === "dismiss")
      return apiGet<Result>(base + "/" + action + "?id=" + encodeURIComponent(value));
  }
  if (action === "dismiss" && rest.length === 3 && rest.includes("--yes")) {
    const [flag, revision] = rest.filter(arg => arg !== "--yes");
    if (flag === "--revision" && /^[a-f0-9]{64}$/.test(revision))
      return apiPost<Result>(base + "/dismiss", { id: value, revision, yes: true });
  }
  return null;
}

export async function runBrollRead(argv: string[]) {
  const args = argv.filter(arg => arg !== "--json");
  const json = argv.includes("--json");
  function fail(error: string) {
    process.exitCode = 1;
    if (json) console.log(JSON.stringify({ error }));
    else console.error(error);
  }
  const fallback = "Check B-roll on the dashboard before trying again.";
  try {
    const res = await request(args);
    if (!res) return fail(BROLL_READ_HELP);
    if (res.status === 401) return fail("Use your personal Exodus key.");
    if (res.status === 403) return fail("Choose a brand you own or manage as an admin.");
    if (res.status === 404) return fail("This server lacks these B-roll commands. Open the dashboard.");
    if (res.status === 409) return fail("The import changed. Preview it again.");
    if (res.status === 400) return fail("Check the brand, search or latest finished import with brand broll status.");
    if (!res.ok || !res.data?.brand) return fail(fallback);
    const data: Result = JSON.parse(JSON.stringify(res.data, fields), (_key, value) =>
      typeof value === "string" ? brollText(value) : value);
    if (json) console.log(JSON.stringify(data));
    else for (const line of lines(data, args[0])) console.log(terminalText(line).replaceAll("\n", "\\n").replaceAll("\t", "\\t"));
  } catch {
    fail(fallback);
  }
}
