/**
 * `exodus video find [--brand "<name>"] [--limit <n>] [--json]`: free, read-only listing of the active
 * brand's mined competitor video ads from `/api/v2/swipe-library`. Each row prints its id, competitor
 * brand, opening transcript or post copy, and direct watch link when saved.
 */
import { safeText, truncate } from "../lib/meta-ads.js";
import type { FlowResult, VideoDeps } from "./video-job-deps.js";
import { MEGA_SWIPE_START } from "./video-job-moved.js";
import { jobApiError } from "./video-job.js";

export const SWIPE_LIBRARY_PATH = "/api/v2/swipe-library?limit=200";
export const FIND_DEFAULT_LIMIT = 20;
export const FIND_MAX_LIMIT = 200;

/** The library sends no Meta Ad Library link for a row, so the dashboard starts the swipe of one. */
const SWIPE_ONE = `To swipe one, open it on the dashboard: Find → Competitors. With the ad's own link: ${MEGA_SWIPE_START}`;

export const FIND_USAGE = `  exodus video find [--brand "<name>"] [--limit <n>] [--json]
    Your brand's mined competitor video ads (free). ${SWIPE_ONE}`;

export interface CompetitorSwipeRow {
  _id: string;
  brandName?: string | null;
  format?: string | null;
  transcript?: string | null;
  bodyText?: string | null;
  headline?: string | null;
  ctaText?: string | null;
  imageUrl?: string | null;
  videoUrl?: string | null;
}

interface ParsedFindArgs {
  brand?: string;
  limit: number;
  json: boolean;
}

const usageError = (line: string): FlowResult => ({ code: 1, lines: [line], usage: true });

function parseFindArgs(args: readonly string[]): ParsedFindArgs | string {
  let brand: string | undefined;
  let limit = FIND_DEFAULT_LIMIT;
  let json = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--json") {
      json = true;
      continue;
    }
    if (!arg.startsWith("--")) {
      return `exodus video find takes no positional argument ("${arg}"). Filter by brand with --brand "<name>".`;
    }
    const [name, inline] = arg.slice(2).split(/=(.*)/s, 2);
    if (name === "json") return "--json takes no value.";
    if (name !== "brand" && name !== "limit") return `Unknown option: --${name}`;
    const value = inline ?? args[++i];
    if (value === undefined || (inline === undefined && value.startsWith("--"))) {
      return `--${name} needs a value.`;
    }
    if (name === "brand") {
      const trimmed = value.trim();
      if (!trimmed) return '--brand needs a brand name, e.g. --brand "Acme".';
      brand = trimmed;
    } else {
      const trimmed = value.trim();
      const parsed = Number(trimmed);
      if (!/^\d+$/.test(trimmed) || !Number.isSafeInteger(parsed) || parsed < 1 || parsed > FIND_MAX_LIMIT) {
        return `--limit must be a whole number from 1 to ${FIND_MAX_LIMIT}.`;
      }
      limit = parsed;
    }
  }
  return { brand, limit, json };
}

function cleanSnippet(raw: unknown, maxLen = 120): string {
  return truncate(raw, maxLen);
}

function isVideoRow(row: unknown): row is CompetitorSwipeRow {
  if (!row || typeof row !== "object") return false;
  const candidate = row as CompetitorSwipeRow;
  return typeof candidate._id === "string" && candidate._id.trim().length > 0 && typeof candidate.format === "string" && candidate.format.toLowerCase() === "video";
}

function previewOf(row: CompetitorSwipeRow): { label: string; text: string } | null {
  const transcript = cleanSnippet(row.transcript);
  if (transcript) return { label: "Transcript", text: transcript };
  const headline = cleanSnippet(row.headline);
  const body = cleanSnippet(row.bodyText);
  const copy = headline && body && !body.toLowerCase().startsWith(headline.toLowerCase()) ? `${headline} — ${body}` : headline || body;
  if (copy) return { label: "Copy", text: cleanSnippet(copy) };
  return null;
}

/** `exodus video find ...`: `args` are the words after `find`. */
export async function findCommand(args: readonly string[], deps: Pick<VideoDeps, "get">): Promise<FlowResult> {
  const parsed = parseFindArgs(args);
  if (typeof parsed === "string") return usageError(parsed);

  const res = await deps.get(SWIPE_LIBRARY_PATH);
  if (!res.ok) {
    const line = jobApiError(res, "exodus video find");
    return {
      code: 1,
      lines: parsed.json ? [JSON.stringify({ ok: false, ...(res.status ? { status: res.status } : {}), error: line })] : [line],
    };
  }

  const rawSwipes = (res.data as { swipes?: unknown } | null)?.swipes;
  if (!Array.isArray(rawSwipes)) {
    const line = "The server's answer was empty. Try again in a minute.";
    return { code: 1, lines: parsed.json ? [JSON.stringify({ ok: false, error: line })] : [line] };
  }

  const allVideos = rawSwipes.filter(isVideoRow);
  const brands = [...new Set(allVideos.map((row) => cleanSnippet(row.brandName, 80)).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  );
  const needle = parsed.brand?.toLowerCase();
  const filtered = needle ? allVideos.filter((row) => (row.brandName ?? "").toLowerCase().includes(needle)) : allVideos;
  const shown = filtered.slice(0, parsed.limit);

  if (parsed.json) {
    return {
      code: 0,
      lines: [
        JSON.stringify({
          ok: true,
          ...(parsed.brand ? { brandFilter: parsed.brand } : {}),
          totalVideoAds: allVideos.length,
          matched: filtered.length,
          shown: shown.length,
          brands,
          ads: shown.map((row) => ({
            id: row._id,
            brandName: cleanSnippet(row.brandName, 120) || null,
            headline: cleanSnippet(row.headline, 300) || null,
            transcript: typeof row.transcript === "string" && row.transcript.trim() ? row.transcript.trim() : null,
            bodyText: typeof row.bodyText === "string" && row.bodyText.trim() ? row.bodyText.trim() : null,
            ctaText: cleanSnippet(row.ctaText, 120) || null,
            videoUrl: typeof row.videoUrl === "string" && row.videoUrl.trim() ? row.videoUrl.trim() : null,
          })),
        }),
      ],
    };
  }

  if (allVideos.length === 0) {
    return {
      code: 0,
      lines: [
        "No mined competitor video ads for this brand yet.",
        'Add competitors on the dashboard (Find -> Competitors) or with: exodus swipe brands add "<Name>", then run: exodus swipe mine',
      ],
    };
  }

  if (filtered.length === 0) {
    return {
      code: 0,
      lines: [
        `No mined competitor video ads match "${parsed.brand}".`,
        ...(brands.length > 0 ? [`Competitors with video ads: ${brands.join(", ")}.`] : []),
      ],
    };
  }

  const scope = parsed.brand ? ` matching "${parsed.brand}"` : "";
  const lines: string[] = [
    `Competitor video ads${scope}: showing ${shown.length} of ${filtered.length}${brands.length > 0 && !parsed.brand ? ` (${brands.length} ${brands.length === 1 ? "brand" : "brands"})` : ""}`,
  ];
  for (let i = 0; i < shown.length; i++) {
    const row = shown[i];
    const brand = cleanSnippet(row.brandName, 80) || "Unknown brand";
    const preview = previewOf(row);
    lines.push("", `${i + 1}. ${brand}  (${row._id})`);
    if (preview) lines.push(`   ${preview.label}: "${preview.text}"`);
    if (typeof row.videoUrl === "string" && safeText(row.videoUrl)) {
      lines.push(`   Video: ${safeText(row.videoUrl)}`);
    }
  }
  if (filtered.length > shown.length) {
    lines.push("", `More with --limit (up to ${FIND_MAX_LIMIT}) or narrow with --brand "<name>".`);
  }
  lines.push(
    "",
    SWIPE_ONE,
  );
  return { code: 0, lines };
}

/** Runs `exodus video find ...`; `args` start at "find". */
export async function runFindCommand(args: readonly string[], deps: Pick<VideoDeps, "get">): Promise<void> {
  const json = args.slice(1).includes("--json");
  const result = await findCommand(args.slice(1), deps);
  if (result.usage) {
    if (json) console.log(JSON.stringify({ ok: false, error: result.lines[0] ?? "" }));
    else console.error(`Error: ${result.lines[0] ?? ""}`);
    process.exit(1);
  }
  const write = result.code !== 0 && !json ? console.error : console.log;
  for (const line of result.lines) write(line);
  if (result.code !== 0) process.exit(result.code);
}
