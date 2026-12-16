/**
 * How `exodus video job` prints a job and the list of jobs (video-job.ts). The job's shape is copied from
 * convex/lib/videoJobs/view.ts (JobView): this package ships on its own schedule. Each sheet row says where its value
 * came from (Q108 A15), and a row the job's format locks says so (COP-583); the server sends no card layer (Q109 B18)
 * and no prompt text (ruling Q95).
 */
import { consoleDot } from "../lib/console-dot.js";
import { jobNoteLine } from "./video-job-notes.js";
import { prepStepLines, pressUsedIsUpTo } from "./video-job-steps.js";
import { draftNextLine, planStopLines, type JobPlanStop } from "./video-job-plan-stop.js";

/** One step receipt as the server sends it (convex/lib/videoJobs/view.ts). `heldAt` and `paidAt` are optional (newer servers). */
export interface JobStepRow {
  press: string;
  step: string;
  item: string;
  attempt: number;
  state: string;
  costCents: number | null;
  costUnknown: boolean;
  costIsMost?: boolean;
  kept: boolean;
  heldAt?: number;
  paidAt?: number;
  /** Stored receipt failure reason: sent by the server for admin callers only (COP-912). */
  why?: string;
}

/** The job as the server sends it (convex/lib/videoJobs/view.ts JobView). */
export interface JobView {
  jobId: string;
  name: string;
  mode: string;
  state: string;
  editProgress?: { part: string; since: number; restarts: number };
  /** `why`: on a `missing` wait, why it did not come out, in plain words. Absent from an older server. */
  wait: { reason: string; item: string; why?: string } | null;
  planStop?: JobPlanStop;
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
    lyrics?: Array<{ lineId: string; said: string }>; // #7155; absent from an older server
  } | null;
  /**
   * `usedIsMost`: `usedCents` counts a cost at its most, a ceiling (COP-610 item 12). `usedUnknown`: the study read's cost is
   * not known, so `usedCents` is the most it can be. Both absent from an older server. `knownCents` and `openCents`:
   * `usedCents` split into the costs known and the rest at their hold or most (real-spend study, Dec 13); absent from an
   * older server too.
   */
  presses: Array<{
    pressId: string;
    kind: string;
    line: string;
    maxCents: number;
    usedCents: number;
    usedIsMost?: boolean;
    usedUnknown?: boolean;
    knownCents?: number;
    openCents?: number;
    fake: boolean;
  }>;
  steps: JobStepRow[];
  notes: Array<{ code: string; item: string; faults?: string[]; reason?: string; failedItem?: string }>;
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

/**
 * What a press spent, one number as the web page's badge (Dani, Dec 13): "Spent $0.35." when every cost is known, else
 * "Spent about $0.56.", the known costs plus each open one at its hold. A press from a server before `openCents` is read
 * by its `usedIsMost` and `usedUnknown`, then from its steps.
 */
function pressSpentIsAbout(press: JobView["presses"][number], steps: readonly JobStepRow[]): boolean {
  // `usedIsMost` and `usedUnknown` also mark a cost that is not final at 0 cents, which `openCents` cannot show (money review, Dec 13).
  if (typeof press.openCents === "number") return press.openCents > 0 || press.usedIsMost === true || press.usedUnknown === true;
  return (
    press.usedUnknown === true ||
    steps.some((row) => row.press === press.pressId && row.item === "study-ad" && (row.state === "paid" || row.state === "failed") && row.costUnknown) ||
    pressUsedIsUpTo(press, steps)
  );
}

function pressUsedLine(press: JobView["presses"][number], steps: readonly JobStepRow[]): string {
  return `Spent ${pressSpentIsAbout(press, steps) ? "about " : ""}${money(press.usedCents)}.`;
}

/** The job's total over two or more presses, the number the web page's badge shows (money review, Dec 13). */
function jobSpentLine(job: JobView): string | null {
  if (job.pricesFake || job.presses.length < 2) return null;
  const about = job.presses.some((press) => pressSpentIsAbout(press, job.steps));
  return `In all: Spent ${about ? "about " : ""}${money(job.presses.reduce((sum, press) => sum + press.usedCents, 0))}.`;
}

const PREP_TITLES: Readonly<Record<string, string>> = {
  "study-ad": "Match their ad to your product",
  write: "Write your script",
  "record-voice": "Record the voice",
  "plan-shots": "Plan the shots",
  "cast-and-locations": "Faces and places",
  direct: "Direction",
};

/** Multi-ask steps number each model ask as its own receipt, not as a retry of the same call. */
export function askOfStep(step: Pick<JobStepRow, "step" | "item" | "attempt">): { group: string; askNumber: number } | null {
  if (step.step !== "prep") return null;
  if (step.item === "direct" && step.attempt >= 1) return { group: "Direction", askNumber: step.attempt };
  const planAsk = /^plan-shots:ask-(\d+)$/.exec(step.item);
  if (planAsk) return { group: "Plan the shots", askNumber: Number(planAsk[1]) };
  const placeWrite = /^cast-and-locations:place-write-(\d+)$/.exec(step.item);
  if (placeWrite) return { group: "Faces and places", askNumber: Number(placeWrite[1]) + 1 };
  return null;
}

function castSubLabel(sub: string, attempt: number): string {
  const person = /^person-(\d+)$/.exec(sub);
  if (person) {
    const i = Number(person[1]);
    return i === 0 ? "Faces and places: person" : `Faces and places: person ${i + 1}`;
  }
  const face = /^face-(\d+)-(\d+)$/.exec(sub);
  if (face) {
    const [i, n] = [Number(face[1]), Number(face[2])];
    return i === 0 ? `Faces and places: face ${n + 1}` : `Faces and places: person ${i + 1}, face ${n + 1}`;
  }
  const pick = /^pick-(\d+)$/.exec(sub);
  if (pick) {
    const i = Number(pick[1]);
    return i === 0 ? "Faces and places: pick face" : `Faces and places: person ${i + 1}, pick face`;
  }
  const layout = /^layout-(\d+)$/.exec(sub);
  if (layout) {
    const q = Number(layout[1]);
    return q === 0 ? "Faces and places: place layout" : `Faces and places: place ${q + 1} layout`;
  }
  const establishing = /^establishing-(\d+)$/.exec(sub);
  if (establishing) {
    const q = Number(establishing[1]);
    const base = q === 0 ? "Faces and places: place picture" : `Faces and places: place ${q + 1} picture`;
    return attempt === 2 ? `${base} (redraw)` : base;
  }
  const look = /^place-look-(\d+)-(\d+)$/.exec(sub);
  if (look) {
    const q = Number(look[1]);
    return q === 0 ? "Faces and places: check place picture" : `Faces and places: check place ${q + 1} picture`;
  }
  const voice = /^voice-(\d+)$/.exec(sub);
  if (voice) {
    const i = Number(voice[1]);
    return i === 0 ? "Faces and places: voice picked" : `Faces and places: voice ${i + 1} picked`;
  }
  if (sub.startsWith("soften-")) return "Faces and places: adjust picture wording";
  if (sub === "faces-done") return "Faces and places: faces ready";
  if (sub === "places-done") return "Faces and places: places ready";
  return `Faces and places (${sub})`;
}

/** Plain-English label for one step row in human CLI output. */
export function stepLabel(step: Pick<JobStepRow, "step" | "item" | "attempt">): string {
  const ask = askOfStep(step);
  if (ask) return `${ask.group}: ask ${ask.askNumber}`;
  if (step.step === "prep") {
    if (step.item === "write:product-use") return "Product use";
    if (step.item in PREP_TITLES) return PREP_TITLES[step.item];
    if (step.item.startsWith("cast-and-locations:")) {
      const base = castSubLabel(step.item.slice("cast-and-locations:".length), step.attempt);
      const isRedraw = /^cast-and-locations:establishing-\d+$/.test(step.item) && step.attempt === 2;
      return step.attempt > 0 && !isRedraw ? `${base}, try ${step.attempt + 1}` : base;
    }
    if (step.item.startsWith("record-voice:")) return `Record the voice (${step.item.slice("record-voice:".length)})`;
  }
  const named = step.item && step.item !== step.step ? `${step.step} (${step.item})` : step.step;
  return step.attempt > 0 ? `${named}, try ${step.attempt + 1}` : named;
}

/** Calm one-line reassurance when a failed attempt is followed by a newer attempt of the same item. */
export function calmRetryLine(step: Pick<JobStepRow, "step" | "item">): string {
  if (/^cast-and-locations:(?:establishing|layout)-\d+$/.test(step.item)) {
    return "One place picture failed. Exodus is drawing it again. Nothing more to do.";
  }
  if (/^cast-and-locations:face-/.test(step.item) || /face/i.test(step.item)) {
    return "One face picture failed. Exodus is drawing it again. Nothing more to do.";
  }
  if (step.step === "take" || step.step === "shoot") {
    return "One shot failed. Exodus is making it again. Nothing more to do.";
  }
  return "One step failed. Exodus is trying it again. Nothing more to do.";
}

export interface RetriedFailure {
  /** Stable key for one failed attempt that was retried (`press:step:item:failedAttempt`). */
  key: string;
  failed: JobStepRow;
  next: JobStepRow;
}

/** Pairs each failed attempt with the next attempt of the same press, step and item (if any). */
export function retriedFailures(steps: readonly JobStepRow[]): RetriedFailure[] {
  const byItem = new Map<string, JobStepRow[]>();
  for (const step of steps) {
    const id = `${step.press}:${step.step}:${step.item}`;
    const list = byItem.get(id);
    if (list) list.push(step);
    else byItem.set(id, [step]);
  }
  const found: RetriedFailure[] = [];
  for (const list of byItem.values()) {
    const ordered = [...list].sort((a, b) => a.attempt - b.attempt);
    for (let i = 0; i < ordered.length; i++) {
      const failed = ordered[i];
      if (failed.state !== "failed") continue;
      const next = ordered.slice(i + 1).find((row) => row.attempt > failed.attempt);
      if (next) found.push({ key: `${failed.press}:${failed.step}:${failed.item}:${failed.attempt}`, failed, next });
    }
  }
  return found;
}

/** Human summary lines for prep steps in work or done (in prep order) and any active retry on the current press. */
function stepDetailLines(job: JobView): string[] {
  if (job.steps.length === 0) return [];
  const pressId = job.presses.at(-1)?.pressId ?? job.steps.at(-1)?.press;
  const rows = pressId ? job.steps.filter((row) => row.press === pressId) : job.steps;
  const lines = prepStepLines(rows, job.state !== "prepping");
  if (job.state === "prepping" && rows.length === 0) lines.push("  Starting: nothing is made on this press yet.");

  const seenRetry = new Set<string>();
  for (const { failed, next } of retriedFailures(rows)) {
    if (next.state !== "held" && next.state !== "ordered") continue;
    const line = calmRetryLine(failed);
    if (seenRetry.has(line)) continue;
    seenRetry.add(line);
    lines.push(`  ${line}`);
  }
  const seenReason = new Set<string>();
  for (const row of rows) {
    if ((row.state !== "failed" && row.state !== "released") || !row.why) continue;
    const line = `  Reason (${stepLabel(row)}): ${row.why}`;
    if (seenReason.has(line)) continue;
    seenReason.add(line);
    lines.push(line);
  }
  return lines;
}

/** The command for each press the job takes now (JobView.can). */
function nextLine(job: JobView, press: string): string | null {
  const id = job.jobId;
  const draft = job.planStop?.draft && draftNextLine(id, job.planStop.draft, press);
  if (draft) return draft;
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

/** Turns an internal face id like "n3", "e2", or "maya-n2" into plain member words ("3", "2 (different look)"). */
function faceIdWords(raw: string): { kind: "number"; text: string } | { kind: "custom" } | null {
  if (raw === "custom") return { kind: "custom" };
  const match = /^(?:[a-z0-9-]+-)?([nex])(\d+)$/i.exec(raw);
  if (!match) return null;
  const look = match[1].toLowerCase() !== "n" ? " (different look)" : "";
  return { kind: "number", text: `${match[2]}${look}` };
}

/** Formats a `person <castId>` sheet row value so raw face ids (`n3`, `n2`, `e1`) and "none picked" never appear in human CLI output. */
export function formatPersonRowValue(value: string): string {
  let out = value.replace(
    /\bface none picked of (\d+), Recommended (\S+?)(?=[;,]|$)/,
    (_full, total: string, rawRec: string) => {
      const parsed = faceIdWords(rawRec);
      if (!parsed) return `face ${rawRec} of ${total} (recommended; used unless you pick another)`;
      if (parsed.kind === "custom") return `custom face of ${total} (recommended; used unless you pick another)`;
      return `face ${parsed.text} of ${total} (recommended; used unless you pick another)`;
    },
  );
  out = out.replace(/\bface none picked of (\d+)/, (_full, total: string) =>
    total === "0" ? "no face drawn yet" : `${total} faces ready (pick one)`,
  );
  out = out.replace(/\bface (\S+) of (\d+)/, (full, rawFace: string, total: string) => {
    const parsed = faceIdWords(rawFace);
    if (!parsed) return full;
    if (parsed.kind === "custom") return `custom face of ${total}`;
    return `face ${parsed.text} of ${total}`;
  });
  out = out.replace(/, Recommended (\S+?)(?=[;,]|$)/, (_full, rawRec: string) => {
    const parsed = faceIdWords(rawRec);
    if (!parsed) return `, recommended: ${rawRec}`;
    if (parsed.kind === "custom") return ", recommended: custom face";
    return `, recommended: face ${parsed.text}`;
  });
  return out;
}

/** Formats one sheet row for human CLI output: plain face numbers and a clear "in their ad" label for reference actors. */
function sheetRowLine(row: { row: string; value: string; from: string; locked?: boolean }): string {
  const label = row.row === "actor" && row.from === "their-ad" ? "in their ad" : row.row;
  const value = row.row.startsWith("person ") ? formatPersonRowValue(row.value) : row.value;
  return `  ${label}: ${value} (${FROM_WORDS[row.from] ?? row.from}${row.locked ? ", locked" : ""})`;
}

/** A job with no plan (version 0), in true words for its state: only a prep that runs is making one. */
export function noPlanLine(state: string): string {
  if (state === "prepping") return "No plan yet: it is being made.";
  if (state === "cancelled") return "No plan was made.";
  return "No plan yet.";
}

/** The job in plain lines. */
export function jobLines(job: JobView, sheetUrl?: string): string[] {
  const lines = [`Job ${job.jobId}: ${job.name} (${job.mode}). It is ${job.state}.`];
  if (sheetUrl && job.state !== "cancelled") lines.push(`Open the sheet: ${sheetUrl}`);
  if (job.wait) lines.push(`It waits: ${job.wait.reason} (${job.wait.item}).`, ...(job.wait.why ? [job.wait.why] : []));
  if (job.blocker) lines.push(`It is blocked: ${job.blocker.why}`);
  // "Version <n>" stays for a made plan: the exodus-video skill in members' folders reads it (N10 words, Dec 13).
  if (job.version > 0) lines.push(`Version ${job.version}${job.lockedVersion ? `; version ${job.lockedVersion} was shot` : ""}.`, ...(job.planStop ? planStopLines(job.planStop, "The new plan stopped. The script:") : []));
  else lines.push(...(job.planStop ? planStopLines(job.planStop) : [noPlanLine(job.state)]));
  if (job.outOfDate) lines.push("The plan is out of date: update it before Shoot it.");
  if (job.sheet) {
    lines.push("The sheet:");
    for (const row of job.sheet.rows) lines.push(sheetRowLine(row));
    for (const line of job.sheet.script) lines.push(`  line ${line.lineId}, ${line.speaker}: ${line.text}`, ...(job.sheet.lyrics ?? []).filter((one) => one.lineId === line.lineId).map((one) => `    It says "${one.said}" from the song in their ad: change this line before Shoot it.`));
    for (const shot of job.sheet.shots) {
      const who = shot.people.length > 0 ? `, ${shot.people.join(" and ")}` : "";
      lines.push(`  shot ${shot.itemId}: ${shot.kind}, ${shot.seconds} s${who}${shot.place ? `, at ${shot.place}` : ""}`);
    }
    for (const broll of job.sheet.broll) lines.push(`  b-roll ${broll.itemId}: ${broll.seconds} s, on ${broll.on}`);
    for (const need of job.sheet.needs) lines.push(`  still needs: a ${need.kind} for ${need.id}`);
  }
  if (job.presses.length > 0) lines.push("What you pressed:");
  for (const press of job.presses) lines.push(`  ${consoleDot(press.line)}. ${pressUsedLine(press, job.steps)}`);
  const spent = jobSpentLine(job);
  if (spent) lines.push(spent);
  const written = job.steps.filter((step) => step.costCents !== null || step.costUnknown).length;
  if (job.steps.length > 0) {
    lines.push(`${job.steps.length} ${job.steps.length === 1 ? "step" : "steps"} so far, ${written} with their cost known.`);
    lines.push(...stepDetailLines(job));
  }
  const canRetryWrite = job.wait?.reason === "missing" && job.wait.item === "write" && job.can.includes("redo-step");
  for (const note of job.notes) lines.push(jobNoteLine(note, canRetryWrite, job));
  if (job.film) {
    const secs = job.film.seconds ? ` (${job.film.seconds} s)` : "";
    // N10: the film's page, not its raw storage file link, when the dashboard is known; `--json` keeps `film.url`.
    if (job.film.url && sheetUrl) lines.push(`Your film is ready${secs}. Open your film: ${sheetUrl}`);
    else if (job.film.url) lines.push(job.film.seconds ? `Film: ${job.film.url} (${job.film.seconds} s).` : `Film: ${job.film.url}`);
    else lines.push(`Film: made${secs}. This server sends no link for it yet.`);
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
