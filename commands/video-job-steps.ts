/**
 * Prep-step summaries and press "up to" detection for `exodus video job get` (`video-job-lines.ts`).
 * Uses only fields already returned by `JobView` (`convex/lib/videoJobs/view.ts`); never fabricates planned counts
 * that are not yet in `job.steps`.
 */
import type { JobStepRow, JobView } from "./video-job-lines.js";

const money = (cents: number): string => `$${(cents / 100).toFixed(2)}`;

const ACTIVE_STEP_STATES = new Set(["held", "ordered"]);
const isStepActive = (row: JobStepRow): boolean => ACTIVE_STEP_STATES.has(row.state);

/** True when a receipt contributes an open hold or ceiling to `press.usedCents` instead of a final bill. */
function isRowAtMost(row: JobStepRow): boolean {
  if (row.costIsMost) return true;
  if (row.state === "released") return false;
  // Only a paid or failed row with its bill named is final; any other state (also one a newer server adds) is at most.
  return !((row.state === "paid" || row.state === "failed") && !row.costUnknown && row.costCents !== null);
}

/** True when some item's latest attempt failed: the branch stopped there, even after other pictures were drawn. */
function latestAttemptFailed(rows: readonly JobStepRow[]): boolean {
  const latest = new Map<string, JobStepRow>();
  for (const row of rows) {
    const seen = latest.get(row.item);
    if (!seen || row.attempt >= seen.attempt) latest.set(row.item, row);
  }
  return [...latest.values()].some((row) => row.state === "failed");
}

/** True when any row of `press` is counted at an open hold or ceiling (or the server flagged `usedIsMost`). */
export function pressUsedIsUpTo(press: JobView["presses"][number], steps: readonly JobStepRow[]): boolean {
  if (press.usedIsMost) return true;
  return steps.some((row) => row.press === press.pressId && isRowAtMost(row));
}

const FACE_SUB_RE = /^(?:person-\d+|face-\d+-\d+|soften-face-.+|pick-\d+|faces-done)$/;
const PLACE_SUB_RE = /^(?:place-write-\d+|layout-\d+|establishing-\d+|soften-(?:layout|establishing)-.+|place-look-\d+-\d+|places-done)$/;
const FACE_PICTURE_RE = /^cast-and-locations:face-\d+-\d+$/;
const PLACE_PICTURE_RE = /^cast-and-locations:(?:layout|establishing)-\d+$/;

function settledCostPart(rows: readonly JobStepRow[]): string {
  if (rows.some((row) => isStepActive(row) || row.state === "check-bill" || row.costUnknown)) return "";
  const billed = rows.filter((row) => row.state === "paid" || row.state === "failed");
  if (billed.length === 0 || billed.some((row) => row.costCents === null)) return "";
  const total = billed.reduce((sum, row) => sum + (row.costCents ?? 0), 0);
  const upTo = billed.some((row) => row.costIsMost) ? "up to " : "";
  return `, ${upTo}${money(total)}`;
}

/** A step with nothing active reads "running" while the job works, and "stopped" once the job itself has stopped. */
const noneActive = (idle: boolean): string => (idle ? "stopped" : "running");

function simpleStepLine(
  label: string,
  rows: readonly JobStepRow[],
  idle: boolean,
  isDone?: (row: JobStepRow) => boolean,
): string | null {
  const relevant = rows.filter((row) => row.state !== "released");
  if (relevant.length === 0) return null;
  if (relevant.some(isStepActive)) return `  ${label}: running.`;
  if (relevant.some((row) => row.state === "check-bill")) return `  ${label}: waiting on its bill.`;
  const latest = relevant.reduce((best, row) => (row.attempt >= best.attempt ? row : best));
  const done = isDone ? relevant.some(isDone) : latest.state === "paid";
  if (done) return `  ${label}: done${settledCostPart(relevant)}.`;
  if (relevant.some((row) => row.state === "failed")) return `  ${label}: failed.`;
  return `  ${label}: ${noneActive(idle)}.`;
}

function askGroupLine(label: string, asks: readonly JobStepRow[], done: boolean): string {
  const active = asks.some(isStepActive);
  const count = asks.length;
  const word = count === 1 ? "ask" : "asks";
  const status = done && !active ? `${count} ${word}` : `${count} ${word} so far`;
  const priced = asks.filter((row) => row.costCents !== null);
  const total = priced.reduce((sum, row) => sum + (row.costCents ?? 0), 0);
  const costPart = priced.length > 0 ? `, ${money(total)}` : "";
  return `  ${label}: ${status}${costPart}.`;
}

function pictureCounts(pictureRows: readonly JobStepRow[]): { drawn: number; total: number } {
  const drawnByItem = new Map<string, boolean>();
  for (const row of pictureRows) {
    if (row.state === "released") continue;
    drawnByItem.set(row.item, (drawnByItem.get(row.item) ?? false) || row.state === "paid");
  }
  let drawn = 0;
  for (const isPaid of drawnByItem.values()) {
    if (isPaid) drawn += 1;
  }
  return { drawn, total: drawnByItem.size };
}

function castBranchLine(
  label: "Faces" | "Places",
  rows: readonly JobStepRow[],
  pictureRows: readonly JobStepRow[],
  branchDone: boolean,
  postDraw: { label: string; pattern: RegExp },
  idle: boolean,
): string | null {
  const relevant = rows.filter((row) => row.state !== "released");
  if (relevant.length === 0) return null;
  const { drawn, total } = pictureCounts(pictureRows);
  const active = relevant.some(isStepActive);
  const checkBill = relevant.some((row) => row.state === "check-bill");
  if (total === 0) {
    if (active) return `  ${label}: running.`;
    if (checkBill) return `  ${label}: waiting on its bill.`;
    if (branchDone) return `  ${label}: done${settledCostPart(relevant)}.`;
    if (relevant.some((row) => row.state === "failed")) return `  ${label}: failed.`;
    return `  ${label}: ${noneActive(idle)}.`;
  }
  const count = `${drawn} of ${total} drawn`;
  if (checkBill) return `  ${label}: ${count}, waiting on its bill.`;
  if (branchDone && !active) return `  ${label}: ${count}, done${settledCostPart(relevant)}.`;
  if (active && drawn === total) {
    const postActive = relevant.some((row) => isStepActive(row) && postDraw.pattern.test(row.item));
    return `  ${label}: ${count}, ${postActive ? postDraw.label : "running"}.`;
  }
  if (!active && !branchDone && latestAttemptFailed(relevant)) return `  ${label}: ${count}, failed.`;
  return `  ${label}: ${count}.`;
}

/**
 * Human summary lines for prep steps in work or done in the current press, in prep order. `idle` is true while the job
 * is not prepping (waiting, blocked, cancelled, on its sheet): a step with nothing active then says "stopped", never "running".
 */
export function prepStepLines(rows: readonly JobStepRow[], idle = false): string[] {
  const prep = rows.filter((row) => row.step === "prep");
  const lines: string[] = [];
  const push = (line: string | null) => {
    if (line) lines.push(line);
  };

  push(simpleStepLine("Match their ad to your product", prep.filter((row) => row.item === "study-ad"), idle));
  push(simpleStepLine("Write your script", prep.filter((row) => row.item === "write"), idle));
  push(
    simpleStepLine(
      "Record the voice",
      prep.filter((row) => row.item === "record-voice" || row.item.startsWith("record-voice:")),
      idle,
      (row) => row.item === "record-voice" && row.state === "paid",
    ),
  );

  const planAsks = prep.filter((row) => /^plan-shots:ask-\d+$/.test(row.item));
  const planSummary = prep.filter((row) => row.item === "plan-shots");
  if (planAsks.length > 0) push(askGroupLine("Plan the shots", planAsks, planSummary.some((row) => row.state === "paid")));
  else push(simpleStepLine("Plan the shots", planSummary, idle));

  const castSummary = prep.filter((row) => row.item === "cast-and-locations");
  const castDone = castSummary.some((row) => row.state === "paid");
  const faceRows = prep.filter((row) => row.item.startsWith("cast-and-locations:") && FACE_SUB_RE.test(row.item.slice("cast-and-locations:".length)));
  const placeRows = prep.filter((row) => row.item.startsWith("cast-and-locations:") && PLACE_SUB_RE.test(row.item.slice("cast-and-locations:".length)));
  if (faceRows.length > 0 || placeRows.length > 0) {
    push(
      castBranchLine(
        "Faces",
        faceRows,
        faceRows.filter((row) => FACE_PICTURE_RE.test(row.item)),
        castDone || faceRows.some((row) => row.item === "cast-and-locations:faces-done" && row.state === "paid"),
        { label: "picking face", pattern: /^cast-and-locations:pick-\d+$/ },
        idle,
      ),
    );
    push(
      castBranchLine(
        "Places",
        placeRows,
        placeRows.filter((row) => PLACE_PICTURE_RE.test(row.item)),
        castDone || placeRows.some((row) => row.item === "cast-and-locations:places-done" && row.state === "paid"),
        { label: "checking picture", pattern: /^cast-and-locations:place-look-\d+-\d+$/ },
        idle,
      ),
    );
  } else {
    push(simpleStepLine("Faces and places", castSummary, idle));
  }

  const directAsks = prep.filter((row) => row.item === "direct" && row.attempt >= 1);
  const directSummary = prep.filter((row) => row.item === "direct" && row.attempt === 0);
  if (directAsks.length > 0) push(askGroupLine("Direction", directAsks, directSummary.some((row) => row.state === "paid")));
  else push(simpleStepLine("Direction", directSummary, idle));

  return lines;
}
