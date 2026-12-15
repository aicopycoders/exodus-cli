/**
 * COP-611 gap 3: `exodus video job prep --ad-link <url>`: their ad's link read into the done breakdown the server's
 * "Prep it" takes as their ad (`convex/lib/videoJobs/prepShape.ts` theirBreakdown: only a done breakdown's id of this
 * brand). It uses today's breakdown maker, its two routes (`convex/http/videoBreakdown.ts`, /api/v2/video/breakdowns),
 * and no command of `exodus video swipe`, which #5666 deletes.
 *
 * - The free lookup comes first, always (GET ?url=: this brand's newest breakdown of the link that has not failed).
 * - Done: its id is the press's ref, said nothing of. Still being read: it is waited for, free; never a second breakdown.
 * - None: nothing is paid without --make-breakdown. With it: one POST { url } (on the member's own OpenRouter and
 *   ElevenLabs keys, #5704; the server refuses it without them), then the wait.
 * - The wait says each step once, stops after `BREAKDOWN_WAIT_MS`, and while it runs `onStop` holds the line that says the
 *   breakdown's id and that the same command picks it up again at no new cost (printed on Ctrl-C and on a time-out).
 * - A value with no scheme is a breakdown's id, sent as typed (as before), unless it reads as a link without https://.
 *
 * The caller checks every other flag and file first, so no breakdown is bought for a press that cannot be quoted.
 */
import type { ApiResponse } from "../lib/client.js";
import { runInCliPollScope } from "../lib/telemetry.js";

/** Copied from `video/engine/closeness/levels.json` (the CLI ships on its own; held equal by video-job.test.ts). */
export const CLOSENESS_LEVELS = ["mirror", "close", "retold", "same-bones", "same-idea", "rewrite"] as const;

export const CLOSENESS_FAULT =
  'For a new swipe use --closeness mirror or --closeness rewrite. In --swipe-file use {"closeness":{"levelId":"rewrite"}}. Existing close, retold, same-bones and same-idea requests still work.';

/** Fault on a swipe file's `closeness` field, or null when valid. */
export function closenessFault(value: unknown): string | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return CLOSENESS_FAULT;
  const keys = Object.keys(value);
  const levelId = (value as { levelId?: unknown }).levelId;
  if (keys.length !== 1 || keys[0] !== "levelId" || typeof levelId !== "string" || !(CLOSENESS_LEVELS as readonly string[]).includes(levelId)) {
    return CLOSENESS_FAULT;
  }
  return null;
}

export const BREAKDOWNS_PATH = "/api/v2/video/breakdowns";
export const BREAKDOWN_POLL_MS = 10_000;
/** The longest wait for one breakdown, as `exodus video swipe --wait` waited (25 minutes). */
export const BREAKDOWN_WAIT_MS = 25 * 60_000;

export interface AdLinkDeps {
  get: (path: string) => Promise<ApiResponse<unknown>>;
  post: (path: string, body: unknown) => Promise<ApiResponse<unknown>>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  /** A progress line, as it happens (stderr). */
  say: (line: string) => void;
  /** The line to print if the member stops the command now; null once nothing is left running. */
  onStop: (line: string | null) => void;
}

export type AdRef = { kind: "ref"; ref: string } | { kind: "stop"; lines: string[] };

export const NO_SCHEME = "--ad-link takes their ad's whole link, with https:// at its start.";

export const NOT_A_LINK = "--ad-link does not read as a link: give their ad's whole link, with https:// at its start.";

/** The value of --ad-link: a link that reads as one, a breakdown's id (no dot, no slash), or a fault. */
export function adLinkOf(value: string): { link: string } | { id: string } | { bad: string } {
  const trimmed = value.trim();
  if (!trimmed) return { bad: NOT_A_LINK };
  if (!/^https?:\/\//i.test(trimmed)) return /[./]/.test(trimmed) ? { bad: NO_SCHEME } : { id: trimmed };
  try {
    // A link the server would refuse ("That is not a link") is refused here, before the lookup.
    new URL(trimmed);
  } catch {
    return { bad: NOT_A_LINK };
  }
  return /\s/.test(trimmed) ? { bad: NOT_A_LINK } : { link: trimmed };
}

/** The live deps of the wait: the routes, and the clock and printers the caller gives (none in a test: no wait, silent). */
export function adLinkDeps(deps: Pick<AdLinkDeps, "get" | "post"> & Partial<Pick<AdLinkDeps, "sleep" | "now" | "say" | "onStop">>): AdLinkDeps {
  return {
    get: deps.get,
    post: deps.post,
    sleep: deps.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms))),
    now: deps.now ?? Date.now,
    say: deps.say ?? (() => {}),
    onStop: deps.onStop ?? (() => {}),
  };
}

/** One word of a command as a shell reads it back: a word with a space or a sign zsh or bash reads is in single quotes. */
export function shellWord(word: string): string {
  return /^[A-Za-z0-9_@%+=:,./-]+$/.test(word) ? word : `'${word.replace(/'/g, "'\\''")}'`;
}

/** The swipe choices the server takes (`video/engine/swipeChoices.ts` swipePressSchema), copied: the CLI ships on its own. */
const SWIPE_FIELDS = ["audience", "mechanism", "closeness", "actor", "style", "authority"];
const text = (value: unknown, most: number) => typeof value === "string" && value.trim().length > 0 && value.trim().length <= most;

/**
 * A swipe file's fault, or null: the fields the server needs and the names it takes, checked before their ad's lookup,
 * so no breakdown is bought for a press the server would refuse. The server still reads the rest with its own schema.
 */
export function swipeFileFault(swipe: unknown): string | null {
  if (typeof swipe !== "object" || swipe === null || Array.isArray(swipe)) return "--swipe-file holds one JSON object: the swipe's choices.";
  const extra = Object.keys(swipe).find((key) => !SWIPE_FIELDS.includes(key));
  if (extra) return `--swipe-file has "${extra}", which a swipe's choices do not take (they are ${SWIPE_FIELDS.join(", ")}).`;
  const { audience, mechanism, closeness } = swipe as { audience?: { kind?: unknown; words?: unknown }; mechanism?: unknown; closeness?: unknown };
  if (audience !== undefined && (!audience || !["segment", "persona"].includes(audience.kind as string) || !text(audience.words, 400))) {
    return '--swipe-file "audience" must be {"kind": "segment" or "persona", "words": "..."}, at most 400 characters.';
  }
  if (mechanism !== undefined && !text(mechanism, 800)) {
    return '--swipe-file "mechanism" must be how our product works, in words, at most 800 characters.';
  }
  return closeness === undefined ? null : closenessFault(closeness);
}

type BreakdownRow = { status: string; error: string | null; steps: Array<{ id: string; label: string; status: string }>; spentUsd: number | null; reused: boolean; costIsEstimate: boolean };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

function rowOf(data: unknown): BreakdownRow | null {
  const row = isRecord(data) && isRecord(data.breakdown) ? data.breakdown : null;
  if (!row || typeof row.status !== "string") return null;
  const steps = Array.isArray(row.steps)
    ? row.steps.flatMap((step) => (isRecord(step) && typeof step.id === "string" ? [{ id: step.id, label: typeof step.label === "string" && step.label.trim() ? step.label : step.id, status: String(step.status) }] : []))
    : [];
  const spentUsd = typeof row.spentUsd === "number" && Number.isFinite(row.spentUsd) && row.spentUsd >= 0 ? row.spentUsd : null;
  return { status: row.status, error: typeof row.error === "string" ? row.error : null, steps, spentUsd, reused: row.reused === true, costIsEstimate: row.costIsEstimate === true };
}

/** Dollars as the CLI says them: a spend under half a cent is "less than $0.01", never "$0.00" (a second opinion). */
const dollars = (usd: number) => (usd > 0 && usd < 0.005 ? "less than $0.01" : `$${usd.toFixed(2)}`);

/**
 * #5704: whose keys a breakdown spent: the own keys of the member who started it. `made`: this command started it, so
 * they are the caller's own; else another start's (this member's earlier one, or a teammate's).
 */
const whoseKeys = (made: boolean) => (made ? "your own OpenRouter and ElevenLabs keys" : "the keys of the member who started it");

/**
 * COP-614 (P611): what the breakdown this command waited for cost, said plainly: $0.00 when it reused earlier answers
 * and spent nothing; a reused one that still spent says what it spent (a second opinion).
 */
export function breakdownPriceLine(row: Pick<BreakdownRow, "spentUsd" | "reused" | "costIsEstimate">, made: boolean): string {
  if (row.reused && !row.spentUsd) return "Reading their ad cost $0.00: it reused an earlier read of the same video.";
  if (row.spentUsd === null) return "The cost of reading their ad was not reported.";
  return `Reading their ad cost ${dollars(row.spentUsd)}${row.costIsEstimate ? " (partly an estimate)" : ""}, on ${whoseKeys(made)}.`;
}

/** What a failed breakdown spent, printed plainly even when nothing ($0.00) was spent before it failed. */
export function failedBreakdownSpentLine(
  row: Pick<BreakdownRow, "spentUsd" | "costIsEstimate">,
  made: boolean,
): string {
  if (row.spentUsd === null) return "Spent: unknown (the server did not report what was spent before it failed).";
  if (row.spentUsd === 0) return "Spent: $0.00.";
  return `Spent: ${dollars(row.spentUsd)}${row.costIsEstimate ? " (partly an estimate)" : ""} on ${whoseKeys(made)}.`;
}

const resumeLine = (id: string) => `Their ad is still being read (ad read ${id}). It goes on without you: run the same command again to pick it up, at no new cost.`;

/**
 * Waits for one breakdown to end: its id once done, else why not. One done already, not `made` here, is said nothing of;
 * one this command made or watched being read ends with its price line (COP-614).
 */
async function waitFor(id: string, deps: AdLinkDeps, errorLine: (res: ApiResponse<unknown>) => string, made = false): Promise<AdRef> {
  const said = new Set<string>();
  const until = deps.now() + BREAKDOWN_WAIT_MS;
  let told = false;
  try {
    for (;;) {
      const res = await runInCliPollScope(() =>
        deps.get(`${BREAKDOWNS_PATH}?id=${encodeURIComponent(id)}`),
      );
      if (!res.ok) return { kind: "stop", lines: [errorLine(res), resumeLine(id)] };
      const row = rowOf(res.data);
      if (!row) return { kind: "stop", lines: ["The server's answer about reading their ad could not be read.", resumeLine(id)] };
      if (!told && row.status !== "done") {
        told = true;
        deps.say(`Reading their ad, shot by shot (ad read ${id}). Stopping here (Ctrl-C) is safe: the same command picks it up again, at no new cost.`);
        deps.onStop(resumeLine(id));
      }
      for (const step of told ? row.steps : []) {
        if (step.status === "waiting" || said.has(step.id)) continue;
        said.add(step.id);
        deps.say(`  ${step.label}`);
      }
      if (row.status === "done") {
        if (told || made) deps.say(breakdownPriceLine(row, made));
        return { kind: "ref", ref: id };
      }
      if (row.status === "failed") {
        return {
          kind: "stop",
          lines: [
            `Reading their ad failed: ${row.error ?? "no reason was given."}`,
            failedBreakdownSpentLine(row, made),
            "Nothing was quoted. To read it again: the same command with --make-breakdown.",
          ],
        };
      }
      if (deps.now() >= until) return { kind: "stop", lines: [`Still reading after ${BREAKDOWN_WAIT_MS / 60_000} minutes.`, resumeLine(id)] };
      await deps.sleep(BREAKDOWN_POLL_MS);
    }
  } finally {
    if (told) deps.onStop(null);
  }
}

/**
 * Their ad's link as the press's ref: the done breakdown's id, after a wait for one still read or, with
 * `make`, for the one it orders. `withMake` is the command as typed with --make-breakdown, printed when none exists.
 */
export async function adLinkRef(link: string, make: boolean, withMake: string, deps: AdLinkDeps, errorLine: (res: ApiResponse<unknown>) => string): Promise<AdRef> {
  const found = await deps.get(`${BREAKDOWNS_PATH}?url=${encodeURIComponent(link)}`);
  if (!found.ok) return { kind: "stop", lines: [errorLine(found)] };
  const earlier = isRecord(found.data) && isRecord(found.data.earlier) ? found.data.earlier.breakdownId : undefined;
  if (typeof earlier === "string" && earlier) return waitFor(earlier, deps, errorLine);
  if (!make) {
    return {
      kind: "stop",
      lines: [
        "Their ad has not been read in this brand yet, so it has no price yet. Nothing was sent and nothing was paid.",
        "Reading their ad goes shot by shot: it writes down every word and takes a picture of each shot, in a few minutes, on your own OpenRouter and ElevenLabs keys.",
        `To read it first, then quote: ${withMake}`,
      ],
    };
  }
  const made = await deps.post(BREAKDOWNS_PATH, { url: link });
  // Only a refusal (4xx) proves no read started; after a network error or a 5xx it may have been queued.
  if (!made.ok) return { kind: "stop", lines: [errorLine(made), ...(made.status >= 400 && made.status < 500 ? ["Spent: $0.00."] : [])] };
  const id = isRecord(made.data) ? made.data.breakdownId : undefined;
  if (typeof id !== "string" || !id) return { kind: "stop", lines: ["The server did not say which ad read it started. Run the same command again: it finds it, at no new cost."] };
  // A breakdown the POST found already there (`existing`) was not made here: its price is said only if it is still read.
  return waitFor(id, deps, errorLine, !(isRecord(made.data) && made.data.existing === true));
}
