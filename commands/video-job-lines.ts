/**
 * How `exodus video job` prints a job and the list of jobs (video-job.ts). The job's shape is copied from
 * convex/lib/videoJobs/view.ts (JobView): this package ships on its own schedule. Each sheet row says where its value
 * came from (Q108 A15), and a row the job's format locks says so (COP-583); the server sends no card layer (Q109 B18)
 * and no prompt text (ruling Q95).
 */
import { consoleDot } from "../lib/console-dot.js";

/** The job as the server sends it (convex/lib/videoJobs/view.ts JobView). */
export interface JobView {
  jobId: string;
  name: string;
  mode: string;
  state: string;
  wait: { reason: string; item: string } | null;
  blocker: { code: string; why: string } | null;
  version: number;
  lockedVersion: number | null;
  outOfDate: boolean;
  sheet: {
    rows: Array<{ row: string; value: string; from: string; locked?: boolean }>;
    edit: { captions: boolean; captionLook?: string; captionWords?: number; music: boolean; speed: number; pauses: string; ending: string };
    script: Array<{ lineId: string; speaker: string; text: string }>;
    shots: Array<{ itemId: string; kind: string; seconds: number; people: string[]; place: string | null }>;
    broll: Array<{ itemId: string; seconds: number; on: string }>;
    needs: Array<{ kind: string; id: string }>;
  } | null;
  /** `usedIsMost`: `usedCents` counts a cost at its most, a ceiling (COP-610 item 12). Absent from an older server. */
  presses: Array<{ pressId: string; kind: string; line: string; maxCents: number; usedCents: number; usedIsMost?: boolean; fake: boolean }>;
  steps: Array<{ press: string; step: string; item: string; attempt: number; state: string; costCents: number | null; costUnknown: boolean; costIsMost?: boolean; kept: boolean }>;
  notes: Array<{ code: string; item: string }>;
  film: { file: string; url?: string | null; seconds: number | null } | null;
  can: string[];
  pricesFake: boolean;
}

/** A row of the key's jobs (convex/videoJobs.ts keyJobList). */
export interface JobListRow {
  jobId: string;
  name: string;
  mode: string;
  state: string;
  updatedAt: number;
}

/** Where a sheet value came from, in the member's words (plan 7: "Matched to their ad", "Your call"). */
const FROM_WORDS: Record<string, string> = {
  member: "your call",
  "their-ad": "matched to their ad",
  format: "set by the format",
  default: "the default",
  ai: "picked by the prep",
};

const money = (cents: number): string => `$${(cents / 100).toFixed(2)}`;

/** The command for each press the job takes now (JobView.can). */
function nextLine(job: JobView, press: string): string | null {
  const id = job.jobId;
  const v = job.version;
  const lines: Record<string, string> = {
    edit: `Edit the sheet: exodus video job edit ${id} --version ${v} ...`,
    shoot: `Shoot it (a quote first): exodus video job shoot ${id} --version ${job.state === "done" ? (job.lockedVersion ?? v) : v}`,
    "first-take": `First take only (a quote first): exodus video job shoot ${id} --version ${v} --first-take`,
    "update-plan": `Update the plan (a quote first): exodus video job redo ${id} --plan`,
    "redo-shots": `Make shots again (a quote first): exodus video job redo ${id} --shots <shotId,...>`,
    "redo-step": `Make the step again (a quote first): exodus video job redo ${id} --step ${job.wait?.item ?? "<step>"}`,
    recut: `Recut it (a quote first): exodus video job recut ${id}`,
    "cut-without": `Cut without the missing shot (a quote first): exodus video job redo ${id} --cut-without`,
    "check-again": `Check the bill again, free: exodus video job redo ${id} --check-again`,
    cancel: `Cancel, which deletes its work for good: exodus video job cancel ${id}`,
  };
  return lines[press] ?? null;
}

/** The job in plain lines. */
export function jobLines(job: JobView, sheetUrl?: string): string[] {
  const lines = [`Job ${job.jobId}: ${job.name} (${job.mode}). It is ${job.state}.`];
  if (sheetUrl && job.state !== "cancelled") lines.push(`Open the sheet: ${sheetUrl}`);
  if (job.wait) lines.push(`It waits: ${job.wait.reason} (${job.wait.item}).`);
  if (job.blocker) lines.push(`It is blocked: ${job.blocker.why}`);
  lines.push(`Version ${job.version}${job.lockedVersion ? `; version ${job.lockedVersion} was shot` : ""}.`);
  if (job.outOfDate) lines.push("The plan is out of date: update it before Shoot it.");
  if (job.sheet) {
    lines.push("The sheet:");
    for (const row of job.sheet.rows) lines.push(`  ${row.row}: ${row.value} (${FROM_WORDS[row.from] ?? row.from}${row.locked ? ", locked" : ""})`);
    for (const line of job.sheet.script) lines.push(`  line ${line.lineId}, ${line.speaker}: ${line.text}`);
    for (const shot of job.sheet.shots) {
      const who = shot.people.length > 0 ? `, ${shot.people.join(" and ")}` : "";
      lines.push(`  shot ${shot.itemId}: ${shot.kind}, ${shot.seconds} s${who}${shot.place ? `, at ${shot.place}` : ""}`);
    }
    for (const broll of job.sheet.broll) lines.push(`  b-roll ${broll.itemId}: ${broll.seconds} s, on ${broll.on}`);
    for (const need of job.sheet.needs) lines.push(`  still needs: a ${need.kind} for ${need.id}`);
  }
  for (const press of job.presses) lines.push(`Press ${press.pressId}: ${consoleDot(press.line)}. Used ${press.usedIsMost ? "up to " : ""}${money(press.usedCents)}.`);
  const written = job.steps.filter((step) => step.costCents !== null || step.costUnknown).length;
  if (job.steps.length > 0) lines.push(`Steps: ${job.steps.length}, ${written} with their bill written.`);
  for (const note of job.notes) lines.push(`Note: ${note.code} (${note.item}).`);
  if (job.film) {
    const secs = job.film.seconds ? ` (${job.film.seconds} s)` : "";
    lines.push(
      job.film.url
        ? job.film.seconds
          ? `Film: ${job.film.url} (${job.film.seconds} s).`
          : `Film: ${job.film.url}`
        : `Film: made${secs}. This server sends no link for it yet.`,
    );
  }
  for (const press of job.can) {
    const line = nextLine(job, press);
    if (line) lines.push(`Next: ${line}`);
  }
  if (job.pricesFake) lines.push("These prices are fake: no real call is paid.");
  return lines;
}

/** The key's jobs on this brand, newest first. */
export function jobListLines(jobs: readonly JobListRow[], dashboardUrl?: string): string[] {
  if (jobs.length === 0) return ["No video jobs on this brand yet."];
  const lines = jobs.map((job) => `${job.jobId}  ${job.state.padEnd(9)} ${job.mode.padEnd(8)} ${job.name}`);
  if (dashboardUrl) lines.push(`Open one on the web: ${dashboardUrl.replace(/\/+$/, "")}/make/<jobId>`);
  return lines;
}
