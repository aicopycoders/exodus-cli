/**
 * Quote formatting for `exodus video job` (split out of video-job.ts to keep it under 400 lines).
 * Formats maximum-cost quotes, film lengths, style warnings, format locks, and optional quality / tier maps
 * in integer cents without ever naming underlying video models.
 */
import { consoleDot } from "../lib/console-dot.js";

export interface Quote {
  kind: string;
  line: string;
  maxCents: number;
  fake: boolean;
  /** "Prep it" only: what the format sets, each locked or yours to change (COP-583). */
  formatSets?: string[];
  /** "Prep it" on a swipe only: plain style notes read from their saved ad breakdown. */
  warnings?: string[];
  /** "Prep it" on a swipe only: their ad's duration in seconds. */
  theirAdSeconds?: number;
  /** "Prep it" only: planned picture-track duration in seconds. */
  plannedSeconds?: number;
  /** Whole-cent max prices by resolution (`480p`, `720p`, `1080p`), when offered by the server. */
  byQuality?: Partial<Record<"480p" | "720p" | "1080p", number>>;
  /** Whole-cent max prices by member model tier (`light`, `ultra`), when offered by the server. */
  byTier?: Partial<Record<"light" | "ultra", number>>;
  quoteId: string;
}

const QUALITY_ORDER = ["480p", "720p", "1080p"] as const;
const TIER_ORDER = [
  ["light", "Light"],
  ["ultra", "Ultra"],
] as const;

export const money = (cents: number): string => `$${(cents / 100).toFixed(2)}`;

const fmtSeconds = (seconds: number): string => (Number.isInteger(seconds) ? `${seconds} s` : `${seconds.toFixed(1)} s`);

function byQualityLine(byQuality: Quote["byQuality"]): string | null {
  if (!byQuality) return null;
  const parts: string[] = [];
  for (const key of QUALITY_ORDER) {
    const cents = byQuality[key];
    if (typeof cents === "number" && Number.isFinite(cents)) {
      parts.push(`${key} at most ${money(cents)}`);
    }
  }
  return parts.length > 0 ? `By quality: ${parts.join(", ")}.` : null;
}

function byTierLine(byTier: Quote["byTier"]): string | null {
  if (!byTier) return null;
  const parts: string[] = [];
  for (const [key, label] of TIER_ORDER) {
    const cents = byTier[key];
    if (typeof cents === "number" && Number.isFinite(cents)) {
      parts.push(`${label} at most ${money(cents)}`);
    }
  }
  return parts.length > 0 ? `By video model: ${parts.join(", ")}.` : null;
}

/** Plain lines for a free quote answer, ending with the exact `To press it:` command. */
export function quoteLines(quote: Quote, again: (flag: string, id: string) => string): string[] {
  const lines: string[] = [
    `${consoleDot(quote.line)}.${quote.fake ? " This price is fake: no real call is paid." : ""}`,
    ...(quote.fake ? [] : ["This is the most it can cost if every step is retried. You pay only what your providers bill."]),
  ];
  if (quote.theirAdSeconds !== undefined && quote.plannedSeconds !== undefined) {
    lines.push(`Length: their ad is ${fmtSeconds(quote.theirAdSeconds)}; planned film is about ${fmtSeconds(quote.plannedSeconds)}.`);
  } else if (quote.theirAdSeconds !== undefined) {
    lines.push(`Length: their ad is ${fmtSeconds(quote.theirAdSeconds)}.`);
  } else if (quote.plannedSeconds !== undefined) {
    lines.push(`Length: planned film is about ${fmtSeconds(quote.plannedSeconds)}.`);
  }
  if (quote.warnings && quote.warnings.length > 0) {
    for (const warning of quote.warnings) lines.push(`Warning: ${warning}`);
  }
  const quality = byQualityLine(quote.byQuality);
  if (quality) lines.push(quality);
  const tier = byTierLine(quote.byTier);
  if (tier) lines.push(tier);
  if (quote.formatSets && quote.formatSets.length > 0) {
    lines.push("The format sets:", ...quote.formatSets.map((line) => `  ${line}`));
  }
  lines.push(`To press it: ${again("--quote", quote.quoteId)}`);
  return lines;
}
