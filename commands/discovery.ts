import { parseArgs } from "node:util";
import { apiGet, apiPost, type ApiResponse } from "../lib/client.js";
import { discoveryText } from "../lib/redact-links.js";
import { printResult, type FlowResult } from "../lib/top-library.js";
import { memberFailure, validId } from "./video-member.js";

export const NICHE_HELP = `
  exodus brand niche [<name> [--updated-at N]] [--json]
    Choose from this week's list. For a replacement, pass the updatedAt you reviewed.`;
export const brandActions = ["pages", "suggestions", "hide", "show", "follow", "unfollow", "dismiss"];

type Deps = {
  get: (path: string) => Promise<ApiResponse<unknown>>;
  post: (path: string, body: object) => Promise<ApiResponse<unknown>>;
};
type Row = { name: string; followed: boolean; hidden: boolean };
type Answer = {
  brand: string; brands?: (Row & { brandId: string; rank?: number; followedAdIds?: string[]; pages: (Row & { id: string })[] })[];
  total?: number; nextCursor?: string; niche?: string; setBy?: string; choices?: { niche: string; count: number }[];
  updatedAt?: number; adId?: string; ready?: boolean; ok?: boolean; brandId?: string; pageId?: string;
  mediaReady?: boolean; canSwipe?: boolean; sourceId?: string; video?: { refusal?: string; url: string };
  brandContext?: { productCount: number; hasPrimer: boolean; heroProductName: string };
  paused?: number; kept?: number; held?: number;
};

function lines(data: Answer, action: string) {
  const state = (b: Row) => (b.followed ? " · following" : "") + (b.hidden ? " · hidden" : "");
  const out = [`Active brand · ${data.brand}`];
  if (data.brands) {
    if (data.total !== undefined) out.push(`Showing ${data.brands.length} of ${data.total} brands`);
    for (const b of data.brands) {
      out.push(`${b.rank ? "#" + b.rank + " " : ""}${b.name} · brand ID ${b.brandId}${state(b)}`);
      if (b.followedAdIds?.length) out.push("  Followed ad IDs · " + b.followedAdIds.join(", "));
      for (const p of b.pages) out.push(`  ${p.name} · page ID ${p.id}${state(p)}`);
    }
    if (!data.brands.length && !data.total) out.push("No results on this chart.");
    if (data.nextCursor) out.push("More with --cursor " + data.nextCursor);
  } else if (action === "niche") {
    out.push(`Niche · ${data.niche ?? "none"} (${data.setBy ?? "unset"}) · --updated-at ${data.updatedAt}`);
    for (const c of data.choices ?? []) out.push(`${c.niche} · ${c.count} ads`);
  } else if (action === "ready") {
    out.push(`Ad ${data.adId} · source ${data.sourceId} · media ${data.mediaReady ? "ready" : "pending"}`);
    out.push(data.canSwipe ? "Swipe access enabled" : "Check the ad source and the selected brand in Find.");
    if (data.video) out.push(data.video.refusal ?? data.video.url);
    const context = data.brandContext;
    if (context) out.push(`Products ${context.productCount} · hero ${context.heroProductName || "none"} · primer ${context.hasPrimer ? "yes" : "no"}`);
  }
  else {
    out.push(`${action} complete · brand ID ${data.brandId}` + (data.pageId ? " · page ID " + data.brandId + ":" + data.pageId : ""));
    if (action === "unfollow") out.push(`Paused ${data.paused} · kept with swipes ${data.kept} · still followed by others ${data.held}`);
  }
  return out.map(line => line.replace(/\p{Cc}/gu, " "));
}

export async function discovery(args: string[], deps: Deps): Promise<FlowResult> {
  const fail = (message: string) => memberFailure(args, message);
  let parsed;
  try {
    parsed = parseArgs({ args, allowPositionals: true, options: {
      json: { type: "boolean" }, restore: { type: "boolean" }, cursor: { type: "string" }, "updated-at": { type: "string" },
    } });
  } catch { return fail("Check the flags and their values."); }
  const { positionals: [action, value, extra], values } = parsed;
  const stamp = values["updated-at"];
  const list = action === "pages" || action === "suggestions";
  const pick = action === "niche";
  const cursor = values.cursor;
  if (!pick && action !== "ready" && !brandActions.includes(action)) return fail("Choose a discovery command.");
  if (values.restore && action !== "dismiss") return fail("Only dismiss accepts --restore.");
  if (extra !== undefined || (cursor !== undefined && (!list || !validId(cursor))) ||
      (stamp !== undefined && (!pick || value === undefined || !/^\d+$/.test(stamp) || !Number.isSafeInteger(Number(stamp)))))
    return fail("Check the arguments, cursor or timestamp.");
  if (action === "follow") return fail("Follow can start paid competitor research. Review it in Find on the dashboard.");
  if (pick && value !== undefined && !value.trim()) return fail("Choose a niche from brand niche.");
  if (!pick && (!list || value !== undefined)) {
    const [brand, page] = (value ?? "").split(/:(.*)/s);
    if (!validId(brand) || (page !== undefined && (!["hide", "show", "unfollow"].includes(action) || !page || page.length > 64)))
      return fail(action === "ready" ? "Use an ad ID from top-ads list." : "Use a brand or page ID from top-brands pages.");
  }
  const group = pick ? "brand" : action === "ready" ? "top-ads" : "top-brands";
  const path = "/api/v2/member/" + group + "/" + action;
  const query = new URLSearchParams();
  if (value !== undefined && !pick) query.set("id", value);
  if (cursor) query.set("cursor", cursor);
  const read = list || action === "ready" || (pick && value === undefined);
  try {
    const res = read ? await deps.get(path + (query.size ? "?" + query : ""))
      : await deps.post(path, pick ? { niche: value, expectedUpdatedAt: Number(stamp ?? 0) } : { id: value, ...(values.restore ? { restore: true } : {}) });
    if (!res.ok) {
      if (res.status === 404) return fail("This server does not support this command yet. Use Find on the dashboard.");
      if (res.status === 401 || res.status === 403) return fail("Check your personal key, brand access and Top ads access.");
      if (res.status === 409 && action === "show") return fail("This would restore a follow. Show the brand in Find.");
      if (res.status === 409 && action === "hide") return fail("This would unfollow the brand in another brand. Hide it in Find.");
      if (res.status === 409 && action === "unfollow") return fail("Review competitor removal in Find before unfollowing.");
      if (pick && [400, 409].includes(res.status)) return fail("Review brand niche and pass its current --updated-at value with a listed name.");
      if (res.status === 0 || res.status >= 500) return fail("Could not finish. Check Find before trying again.");
      return fail("Check the ID and cursor in Find and try again.");
    }
    const fields = ["followedAdIds", "ok", "brand", "brands", "brandId", "name", "pages", "pageId", "id", "kind", "rank", "followed",
      "mediaReady", "canSwipe", "sourceId", "video", "url", "refusal", "brandContext", "brandName", "productCount",
      "heroProductName", "hasProductDescription", "proofPointCount", "hasTone", "hasPrimer", "primerName",
      "hidden", "total", "nextCursor", "adId", "ready", "niche", "setBy", "choices", "count", "updatedAt", "paused", "kept", "held"];
    const json = JSON.stringify(res.data, function (key, v) {
      if (key !== "" && !Array.isArray(this) && !fields.includes(key)) return undefined;
      return typeof v === "string" ? discoveryText(key, v) : v;
    });
    const data = JSON.parse(json) as Answer;
    if (!data?.brand || (!read && !data.ok) || (list && !Array.isArray(data.brands)) ||
        (action === "ready" && typeof data.ready !== "boolean") || (pick && typeof data.updatedAt !== "number"))
      return fail("Could not confirm the result. Check the dashboard.");
    return { code: 0, lines: values.json ? [json] : lines(data, values.restore ? "restore" : action) };
  } catch { return fail("Could not confirm the result. Check the dashboard before retrying."); }
}

export async function runDiscovery() {
  printResult(await discovery(process.argv.slice(3), { get: apiGet, post: apiPost }));
}
