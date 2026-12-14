import { parseArgs } from "node:util";
import type { ApiResponse } from "../lib/client.js";
import { memberText, redactSecrets } from "../lib/crash-scrub.js";
import { sanitizeForTerminal } from "../lib/meta-ads.js";
import { missingRouteLine } from "../lib/route-support.js";
import type { FlowResult, VideoDeps } from "./video-job-deps.js";

export const validId = (id?: string) => !!id && /^[\w][\w-]{0,63}$/.test(id) && memberText(id) === id;

export function memberJson(body: unknown, fields: string[]) {
  return JSON.stringify(body, function (key, value) {
    if (key !== "" && !Array.isArray(this) && !fields.includes(key)) return undefined;
    return typeof value === "string" ? memberText(sanitizeForTerminal(value)) : value;
  });
}

export function noAnswer(): ApiResponse<unknown> {
  return { ok: false, status: 0, data: null };
}

export function memberFailure(args: readonly string[], error: string): FlowResult {
  return { code: 1, lines: [args.includes("--json") ? JSON.stringify({ ok: false, error }) : error] };
}

export function memberError(res: ApiResponse<unknown>, command: string) {
  const message = (res.data as { error?: { message?: unknown } } | null)?.error?.message;
  return missingRouteLine(res, command) ?? (typeof message === "string" && !/<html|https?:/i.test(message)
    ? redactSecrets(sanitizeForTerminal(message)).replace(/\s+/g, " ") : "The request failed. Check your connection and account.");
}

export const STARTS_USAGE = `  exodus video starts [--product ID] [--ad ID] [--json]
    Give both ids to see the dashboard's One shot swipe maximum.
  exodus video starts picks --format F [--json]`;

type Option = { id: string; name: string };
type Choices = {
  formats?: (Option & { sets: string[] })[]; quote?: { line: string };
  sets?: string[]; actors?: Option[]; looks?: Option[]; styles?: Option[]; authority?: Option[]; levels?: Option[];
};

export async function starts(args: readonly string[], deps: Pick<VideoDeps, "get">): Promise<FlowResult> {
  const fail = (error: string) => memberFailure(args, error);
  let parsed;
  try {
    const id = { type: "string", multiple: true } as const;
    parsed = parseArgs({ args: [...args], allowPositionals: true, options: { product: id, ad: id, format: id, json: { type: "boolean" } } });
  } catch { return fail(STARTS_USAGE); }
  const { product, ad, format, json } = parsed.values;
  const picks = parsed.positionals[0] === "picks";
  if (parsed.positionals.length !== Number(picks) || (picks ? !format || product || ad : format)) return fail(STARTS_USAGE);
  const params = new URLSearchParams();
  for (const [key, ids] of Object.entries({ product, ad, format })) {
    if (!ids) continue;
    if (ids.length !== 1 || !validId(ids[0])) return fail(STARTS_USAGE);
    params.set(key, ids[0]);
  }
  const path = "/api/v2/member/video/starts" + (picks ? "/picks" : "");
  const res = await deps.get(path + (params.size ? "?"+params : "")).catch(noAnswer);
  if (!res.ok) return fail(memberError(res, "video starts"));
  const body = res.data as Choices;
  if (!Array.isArray(picks ? body?.actors : body?.formats)) return fail("The server returned no choices.");
  if (json) {
    const fields = ["ok", "formats", "format", "name", "id", "starts", "sound", "sets", "quote", "maxCents", "line",
      "levels", "defaultLevel", "dial", "dialLine", "actors", "looks", "styles", "authority",
      "qualityPicker", "enabled", "allow1080p", "videoTiers"];
    return { code: 0, lines: [memberJson(body, fields)] };
  }
  const lines = body.sets?.length ? ["The format sets", ...body.sets] : [];
  for (const f of body.formats ?? []) lines.push(f.id+"  "+f.name, ...f.sets.map(s => "  "+s));
  if (!picks) lines.push(body.quote?.line ?? "Give both --product and --ad to see the One shot swipe maximum.");
  else for (const key of ["actors", "looks", "styles", "authority", "levels"] as const) {
    if (body[key]?.length) lines.push(key, ...body[key].map(o => "  "+o.id+"  "+o.name));
  }
  return { code: 0, lines: lines.map(line => memberText(sanitizeForTerminal(line))) };
}
