import type { FlagOccurrence } from "../lib/args.js";
import { IDEA_PLACES } from "./script-ideas.js";

const SOURCES = ["gambit", "organic", "swipe"] as const;
type Source = (typeof SOURCES)[number];
/** What `list` can filter on: also the places that only `exodus script ideas` finds ideas in. */
export const BANK_KEYS = {
  gambit: "G", organic: "O", swipe: "S", "ad-library": "A", winners: "W", comments: "C",
  templates: "TM", stories: "ST", styles: "SY", zeitgeist: "ZG", niches: "NI", misc: "MI", research: "RS", matrix: "MX", vectors: "VE",
} as const;
const LIST_SOURCES = Object.keys(BANK_KEYS) as (keyof typeof BANK_KEYS)[];
type ListSource = (typeof LIST_SOURCES)[number];

const KEY_RE = new RegExp(`^(?:${Object.values(BANK_KEYS).join("|")})0*[1-9]\\d*$`, "i");

/** Split "G1,S4, O2" into validated keys, or null if any is malformed/empty. */
export function parseKeys(raw: string): string[] | null {
  const parts = raw.split(",").map((s) => s.trim()).filter((s) => s.length > 0);
  if (parts.length === 0) return null;
  for (const p of parts) if (!KEY_RE.test(p)) return null;
  return parts.map((p) => p.toUpperCase());
}

export type IdeaAction =
  | { kind: "feedback"; input: { list: true } | { remove: string } | { source: string; text: string } }
  | { kind: "add"; hook: string; description: string; source: Source; sourceRef?: string; notes?: string }
  | { kind: "list"; source?: ListSource; since?: string; status?: string; starred: boolean; limit?: number }
  | { kind: "note"; key: string; notes: string }
  | { kind: "edit"; key: string; description: string }
  | { kind: "write"; keys: string[]; awarenessLevel: string; variantCount?: number; stopAtHooks?: boolean }
  | { kind: "rm"; key: string; hard: boolean }
  | { kind: "gambit"; dump: string }
  | { kind: "organic"; urls: string[]; write: boolean; awarenessLevel: string; variantCount?: number; stopAtHooks?: boolean }
  | { kind: "swipe"; limit?: number }
  | { kind: "error"; message: string };

function str(flag: unknown): string | undefined {
  return typeof flag === "string" && flag.trim() ? flag.trim() : undefined;
}

/**
 * Resolve a variant count from flags. The friendly knob is --passes (writing
 * passes per bot, 1 pass = 1 Mario + 1 Infeed = 2 variants). --variants is an
 * advanced raw total override that wins when both are given. parseInt("0") is a
 * valid 0, so NaN is guarded explicitly or `--passes 0`/`--variants 0` would
 * fall through to the default instead of clamping to the minimum.
 */
function resolveVariantCount(flags: Record<string, string | boolean>): number {
  const variantsRaw = str(flags["variants"]);
  if (variantsRaw) {
    const n = parseInt(variantsRaw, 10);
    return Number.isNaN(n) ? 2 : Math.max(1, Math.min(10, n));
  }
  const passesRaw = str(flags["passes"]);
  let passes = 1;
  if (passesRaw) {
    const p = parseInt(passesRaw, 10);
    passes = Number.isNaN(p) ? 1 : Math.max(1, Math.min(5, p));
  }
  return passes * 2;
}

/**
 * Resolve the hook gate from flags, mirroring `exodus genesis`: --stop-at-hooks
 * → true (pause for in-CC hook review), --auto-hooks → false (auto-pick, write
 * straight through). Returns undefined when neither is given so genesis.startRun
 * falls back to the user's saved hook-pref (force-choice).
 */
function resolveStopAtHooks(flags: Record<string, string | boolean>): boolean | undefined {
  if (flags["stop-at-hooks"] === true) return true;
  if (flags["auto-hooks"] === true) return false;
  return undefined;
}

/**
 * Will dispatched runs pause at the hook gate? Pure mirror of the server gate
 * (genesis.startRun): an explicit --stop-at-hooks/--auto-hooks wins; otherwise
 * the user's saved hook-pref decides (manual → pause). Drives whether the CLI
 * prints the pause hint — so a bare `idea write` with a saved manual default
 * still tells the user to review hooks instead of the misleading "fire-and-
 * forget" line (#322).
 */
export function runsWillPauseAtHooks(
  stopAtHooks: boolean | undefined,
  savedPref: "manual" | "auto" | null,
): boolean {
  if (typeof stopAtHooks === "boolean") return stopAtHooks;
  return savedPref === "manual";
}

/** Map (positionals, flags) to a single action. Pure → unit-testable. */
export function resolveIdeaAction(
  positionals: string[],
  flags: Record<string, string | boolean>,
  occurrences: FlagOccurrence[] = [],
): IdeaAction {
  const sub = positionals[0];

  if (sub === "feedback") {
    const [, text, id] = positionals;
    if (text === "list" && !id) return { kind: "feedback", input: { list: true } };
    if (text === "remove") {
      if (!id || positionals.length !== 3) return { kind: "error", message: "Use exodus idea feedback remove <id>." };
      return { kind: "feedback", input: { remove: id } };
    }
    if (!text || positionals.length !== 2) return { kind: "error", message: "Put your note in quotes or use @file." };
    const source = occurrences.filter(o => o.flag === "source").at(-1)?.value ?? flags.source ?? "all";
    if (typeof source !== "string" || (source !== "all" && !IDEA_PLACES.includes(source))) {
      return { kind: "error", message: `Choose all or one of ${IDEA_PLACES.join(", ")}.` };
    }
    return { kind: "feedback", input: { source, text } };
  }

  if (sub === "add") {
    const hook = positionals[1];
    if (!hook) return { kind: "error", message: 'add needs a hook: exodus idea add "<hook>"' };
    const sourceRaw = str(flags["source"]) ?? "gambit";
    if (!SOURCES.includes(sourceRaw as Source)) {
      return { kind: "error", message: `--source must be one of: ${SOURCES.join(", ")}` };
    }
    return {
      kind: "add",
      hook,
      description: str(flags["desc"]) ?? hook,
      source: sourceRaw as Source,
      sourceRef: str(flags["ref"]),
      notes: str(flags["notes"]),
    };
  }

  if (sub === "list") {
    const sourceRaw = str(flags["source"]);
    if (sourceRaw && !LIST_SOURCES.includes(sourceRaw as ListSource)) {
      return { kind: "error", message: "Choose a source from your idea list." };
    }
    const limitRaw = str(flags["limit"]);
    return {
      kind: "list",
      source: sourceRaw as ListSource | undefined,
      since: str(flags["since"]),
      status: str(flags["status"]),
      starred: flags["starred"] === true,
      limit: limitRaw ? Math.max(1, parseInt(limitRaw, 10) || 50) : undefined,
    };
  }

  if (sub === "note") {
    const key = positionals[1];
    const notes = positionals[2];
    if (!key || !notes) return { kind: "error", message: 'note needs a key + text: exodus idea note G1 "..."' };
    if (!KEY_RE.test(key)) return { kind: "error", message: `Bad key "${key}"` };
    return { kind: "note", key: key.toUpperCase(), notes };
  }

  if (sub === "edit") {
    const key = positionals[1];
    const description = positionals[2];
    if (!key || !description) return { kind: "error", message: 'edit needs a key + concept: exodus idea edit G1 "..."' };
    if (!KEY_RE.test(key)) return { kind: "error", message: `Bad key "${key}"` };
    return { kind: "edit", key: key.toUpperCase(), description };
  }

  if (sub === "write") {
    const keys = positionals[1] ? parseKeys(positionals[1]) : null;
    if (!keys) return { kind: "error", message: 'write needs keys: exodus idea write G1,S4' };
    return {
      kind: "write",
      keys,
      awarenessLevel: str(flags["awareness"]) ?? "problem-aware",
      variantCount: resolveVariantCount(flags),
      stopAtHooks: resolveStopAtHooks(flags),
    };
  }

  if (sub === "rm") {
    const key = positionals[1];
    if (!key || !KEY_RE.test(key)) return { kind: "error", message: 'rm needs a key: exodus idea rm G1' };
    return { kind: "rm", key: key.toUpperCase(), hard: flags["hard"] === true };
  }

  if (sub === "gambit") {
    const dump = positionals.slice(1).join(" ").trim();
    if (!dump) return { kind: "error", message: 'gambit needs a brain-dump: exodus idea gambit "<text>"' };
    return { kind: "gambit", dump };
  }

  if (sub === "organic") {
    const urls = positionals.slice(1).join(" ").split(/\s+/).map((u) => u.trim()).filter(Boolean);
    if (urls.length === 0) return { kind: "error", message: 'organic needs at least one URL: exodus idea organic "<url> <url>"' };
    return {
      kind: "organic",
      urls,
      write: flags["write"] === true,
      awarenessLevel: str(flags["awareness"]) ?? "problem-aware",
      variantCount: resolveVariantCount(flags),
      stopAtHooks: resolveStopAtHooks(flags),
    };
  }

  if (sub === "swipe") {
    const limitRaw = str(flags["limit"]);
    if (limitRaw !== undefined) {
      const n = parseInt(limitRaw, 10);
      if (!Number.isInteger(n) || n < 1) {
        return { kind: "error", message: "--limit must be a positive integer" };
      }
      return { kind: "swipe", limit: n };
    }
    return { kind: "swipe", limit: undefined };
  }

  return {
    kind: "error",
    message: 'Unknown subcommand. Use: gambit | organic | swipe | add | list | feedback | note | edit | write | rm.',
  };
}
