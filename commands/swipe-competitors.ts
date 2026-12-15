import fs from "node:fs";
import { memberText } from "../lib/redact-links.js";
import { apiGet, apiPost, type ApiResponse } from "../lib/client.js";
import { readBytes } from "../lib/read-bytes.js";

const base = "/api/v2/member/competitors";
const usage = "Check swipe --help. Preview first, then repeat with --yes --revision <revision>.";
type Row = { id: string; name: string; isActive: boolean; state: string; adCount: number;
  images: number; videos: number; carousels: number; addedAt: string; countsAvailable?: boolean };
type Ad = { id: string; name: string; format: string; headline?: string; bodyText?: string };
type Result = { brand: string; brands?: Row[]; rows?: Row[]; changes?: object; revision?: string;
  applied?: boolean; warning?: string; ads?: Ad[]; nextCursor?: string | null; error?: { code?: string } };

function changes(file: string) {
  if (!file || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(file.trim())) throw Error();
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > 65536) throw Error();
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const now = fs.fstatSync(fd);
    if (!now.isFile() || now.nlink !== 1 || now.dev !== stat.dev || now.ino !== stat.ino || now.size !== stat.size) throw Error();
    const bytes = readBytes(fd, stat.size);
    if (fs.readSync(fd, Buffer.alloc(1), 0, 1, stat.size)) throw Error();
    const data = JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(bytes));
    if (!data || Array.isArray(data) || typeof data !== "object" || !Object.keys(data).length) throw Error();
    return data;
  } finally { fs.closeSync(fd); }
}

function options(words: string[], allowed: string[]) {
  const values = new Map<string, string>();
  for (let i = 0; i < words.length; i++) {
    const flag = words[i];
    if (!flag.startsWith("--") || ![...allowed, "--json"].includes(flag) || values.has(flag)) throw Error();
    const value = ["--json", "--yes", "--all"].includes(flag) ? "1" : words[++i];
    if (!value || value.startsWith("--")) throw Error();
    values.set(flag, value);
  }
  return values;
}

function refusal(res: ApiResponse<Result>) {
  if (res.status === 404) return "This server does not support competitor commands yet.";
  if (res.status === 401) return "Use your personal Exodus key.";
  if (res.status === 403) return "Choose a brand you manage.";
  if (res.status === 409) return "The selection changed. Preview it again.";
  if (res.status >= 500) return "The server could not finish this. Check the watchlist before retrying.";
  if (res.data?.error?.code === "PRIVATE") return "Edit fields with hidden details in the dashboard.";
  if (res.data?.error?.code === "RESEARCH") return "This edit needs paid research. No quote is available.";
  return "Check the selected competitors, changes or cursor before retrying.";
}

function line(row: Row | Ad) {
  const clean = (s: string) => s.replace(/\p{Cc}/gu, " ");
  if ("format" in row) {
    const { id, name, format, headline, bodyText, ...details } = row;
    return clean([format, name, id, headline, bodyText].filter(Boolean).join("  ")) + "\n  " + JSON.stringify(details);
  }
  const { id, name, isActive, state, adCount, images, videos, carousels, addedAt, countsAvailable, ...details } = row;
  return clean([isActive ? "Active" : "Paused", name, id, state, addedAt].join("  ")) +
    "\n  " + (countsAvailable === false ? "Ad counts unavailable" :
      adCount + " ads (" + images + " images, " + videos + " videos, " + carousels + " carousels)") + "  " + JSON.stringify(details);
}

const fields = new Set([
  "brand", "count", "brands", "rows", "changes", "revision", "applied", "warning", "ads", "nextCursor",
  "id", "name", "addedAt", "isActive", "state", "igHandle", "fbPageId", "website", "category", "notes",
  "youtubeHandle", "lastScrapedAt", "countsAvailable", "adCount", "images", "videos", "carousels", "latestAd",
  "brandId", "headline", "bodyText", "scrapedAt", "format", "tags", "field", "value", "exact", "mechanism", "ump", "ums", "none",
]);

function output(result: Result): Result {
  return JSON.parse(JSON.stringify(result, (key, value) => {
    if (key && !fields.has(key) && !/^\d+$/.test(key)) return undefined;
    if (typeof value !== "string") return value;
    const text = memberText(value, true);
    if (text !== value && ["id", "brand", "brandId", "revision", "nextCursor"].includes(key)) throw Error();
    return text;
  }));
}

const valueFlags = new Set(["--ids", "--file", "--revision", "--filter", "--cursor"]);

/** The new watchlist and gallery commands, wherever their flags sit; null leaves the older commands as they were. */
export function competitorCommand(args: string[]): { action: string; words: string[] } | null {
  const at: number[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith("--")) i += valueFlags.has(args[i]) ? 1 : 0;
    else at.push(i);
  }
  const [first, second] = at.map(i => args[i]);
  const action = first === "gallery" ? first : first !== "brands" ? null
    : second === "edit" || (second === "list" && (args.includes("--all") || args.includes("--json")))
      || (second === "remove" && args.includes("--ids")) ? second : null;
  if (!action) return null;
  const used = new Set(at.slice(0, action === "gallery" ? 1 : 2));
  return { action, words: args.filter((_, i) => !used.has(i)) };
}

export async function competitors(action: string, words: string[]) {
  const json = words.includes("--json");
  let message = usage;
  try {
    let request: Promise<ApiResponse<Result>>;
    const write = action === "edit" || action === "remove";
    if (write) {
      const flags = options(words, ["--ids", "--yes", "--revision", ...(action === "edit" ? ["--file"] : [])]);
      const ids = flags.get("--ids")?.split(",");
      const yes = flags.has("--yes"), revision = flags.get("--revision");
      if (!ids || ids.some(id => !/^[a-z0-9_-]+$/i.test(id)) || yes !== !!revision) throw Error();
      message = "Use --file with a regular local JSON file up to 64 KiB containing the changes.";
      const input = action === "edit" ? { changes: changes(flags.get("--file") ?? "") } : {};
      request = apiPost<Result>(base + "/" + action, { ids, ...input, ...(yes ? { yes, revision } : {}) });
    } else if (action === "gallery") {
      const flags = options(words, ["--filter", "--cursor"]);
      const params = new URLSearchParams();
      for (const key of ["filter", "cursor"]) {
        const value = flags.get("--" + key);
        if (value) params.set(key, value);
      }
      request = apiGet<Result>(base + "/gallery" + (params.size ? "?" + params : ""));
    } else {
      const flags = options(words, ["--all"]);
      request = apiGet<Result>(base + (flags.has("--all") ? "?all=1" : ""));
    }
    message = "Could not verify the result. Check the watchlist before retrying.";
    const res = await request;
    if (!res.ok) {
      message = refusal(res);
      throw Error();
    }
    const data = output(res.data);
    const rows = write ? data.rows : action === "gallery" ? data.ads : data.brands;
    if (!data.brand || !Array.isArray(rows) || (write && data.applied !== words.includes("--yes"))) throw Error();
    if (json) return console.log(JSON.stringify({ ok: true, ...data }));
    const heading = write ? data.applied ? "Applied" : "Preview" : action === "gallery" ? "Gallery" : "Watchlist";
    const lines = [heading + " for " + JSON.stringify(data.brand) + " (" + rows.length + ")"];
    if (write && data.applied) lines.push("Reviewed rows before the change");
    lines.push(...rows.map(line));
    if (data.changes) lines.push("Changes " + JSON.stringify(data.changes));
    if (data.warning) lines.push(data.warning);
    if (write && !data.applied) lines.push("Repeat with --yes --revision " + data.revision);
    if (data.nextCursor) lines.push("Continue with the same filter and --cursor " + JSON.stringify(data.nextCursor));
    console.log(lines.join("\n"));
  } catch {
    process.exitCode = 1;
    if (json) console.log(JSON.stringify({ ok: false, error: message }));
    else console.error(message);
  }
}
