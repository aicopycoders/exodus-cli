/**
 * `exodus video job get <jobId> --wait`: polls the job until it leaves an active state (`prepping`,
 * `shooting`, `editing`), printing step state changes to stderr and holding a Ctrl-C resume line in `onStop`.
 */
import type { ApiResponse } from "../lib/client.js";
import { runInCliPollScope } from "../lib/telemetry.js";
import type { AdLinkDeps } from "./video-job-ad.js";
import { calmRetryLine, retriedFailures, stepLabel, type JobStepRow, type JobView, type RetriedFailure } from "./video-job-lines.js";

export const JOB_WAIT_DEFAULT_MINUTES = 30;
export const JOB_WAIT_MAX_MINUTES = 1440;
/** Poll interval while no paid call of the job is running: between calls and at its end (matches `exodus/lib/poll.ts`). */
export const JOB_WAIT_POLL_MS = 3_000;
/**
 * Poll interval while a paid call runs (a receipt held or ordered). Each read sends the job's whole view, its receipts
 * included (270-440 KB on dev, Dec 11), and a running call takes longer than this anyway.
 */
export const JOB_WAIT_BUSY_POLL_MS = 10_000;
/** Backoff before retrying a transient read failure (dropped connection, 5xx, 429). */
export const JOB_WAIT_RETRY_MS = 10_000;
/** Failed reads in a row (dropped connection, 5xx, 429) tried again before the wait stops. */
export const JOB_WAIT_MAX_RETRIES = 3;
export const JOB_WAIT_MAX_MS = JOB_WAIT_DEFAULT_MINUTES * 60_000;
const ACTIVE_STATES = new Set(["prepping", "shooting", "editing"]);

export type WaitDeps = Pick<AdLinkDeps, "get" | "sleep" | "now" | "say" | "onStop">;

export interface WaitOptions {
  /** Stop waiting after this many minutes (defaults to 30). */
  timeoutMinutes?: number;
}

export type WaitResult =
  | { kind: "done"; res: ApiResponse<unknown>; job: JobView }
  | { kind: "error"; res: ApiResponse<unknown> }
  | { kind: "stop"; job: JobView | null; lines: string[] };

type StepPhase = "active" | "paid" | "failed" | "released" | "check-bill" | "other";

interface TrackedStep {
  phase: StepPhase;
  /** CLI clock (`deps.now()`) when this step was first observed active; null if never seen active. */
  cliStartedAt: number | null;
}

const watchCommand = (jobId: string, timeoutMinutes?: number): string =>
  timeoutMinutes === undefined
    ? `exodus video job get ${jobId} --wait`
    : `exodus video job get ${jobId} --wait --timeout ${timeoutMinutes}`;

const resumeLine = (jobId: string, state: string, timeoutMinutes?: number) =>
  `The job is still ${state}. It goes on without you. To watch it again: ${watchCommand(jobId, timeoutMinutes)}`;

const timeoutLines = (jobId: string, state: string, minutes: number, explicitTimeout?: number): string[] => [
  `Still ${state} after ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`,
  `The job still runs on the server and nothing is lost. To go on waiting: ${watchCommand(jobId, explicitTimeout)}`,
];

/** A step is one press's try at one item: a redo's press, or a retry, makes the same step and item again. */
const stepKey = (step: JobStepRow) => `${step.press}:${step.step}:${step.item}:${step.attempt}`;

function phaseOf(state: string): StepPhase {
  if (state === "held" || state === "ordered") return "active";
  if (state === "paid") return "paid";
  if (state === "failed") return "failed";
  if (state === "released") return "released";
  if (state === "check-bill") return "check-bill";
  return "other";
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return secs === 0 ? `${mins}m` : `${mins}m ${secs}s`;
}

function durationNote(step: JobStepRow, tracked: TrackedStep | undefined, now: number): string {
  if (typeof step.heldAt === "number" && Number.isFinite(step.heldAt) && typeof step.paidAt === "number" && Number.isFinite(step.paidAt) && step.paidAt >= step.heldAt) {
    return ` (${formatDuration(step.paidAt - step.heldAt)})`;
  }
  if (typeof step.heldAt === "number" && Number.isFinite(step.heldAt) && now >= step.heldAt) {
    return ` (about ${formatDuration(now - step.heldAt)})`;
  }
  if (tracked?.cliStartedAt !== null && tracked?.cliStartedAt !== undefined && now >= tracked.cliStartedAt) {
    return ` (about ${formatDuration(now - tracked.cliStartedAt)})`;
  }
  return "";
}

function stepChangeLine(step: JobStepRow, phase: StepPhase, tracked: TrackedStep | undefined, now: number): string {
  const label = stepLabel(step);
  if (phase === "active") return `  ${label} started`;
  if (phase === "paid") return `  ${label} finished${durationNote(step, tracked, now)}`;
  if (phase === "failed") return `  ${label} failed${durationNote(step, tracked, now)}`;
  if (phase === "released") return `  ${label} skipped`;
  if (phase === "check-bill") return `  ${label} needs a bill check`;
  return `  ${label}: ${step.state}`;
}

function jobFrom(data: unknown): JobView | null {
  if (typeof data !== "object" || data === null) return null;
  const job = (data as { job?: unknown }).job;
  if (typeof job !== "object" || job === null) return null;
  const { state, steps, presses, notes, can } = job as Record<string, unknown>;
  if (typeof state !== "string" || ![steps, presses, notes, can].every(Array.isArray)) return null;
  return job as JobView;
}

function reportStepChanges(
  steps: readonly JobStepRow[],
  seen: Map<string, TrackedStep>,
  retriedNoted: Set<string>,
  now: number,
  say: (line: string) => void,
): void {
  const retries = retriedFailures(steps);
  const retryByNextKey = new Map<string, RetriedFailure>();
  for (const retry of retries) retryByNextKey.set(stepKey(retry.next), retry);

  for (const step of steps) {
    const key = stepKey(step);
    const retry = retryByNextKey.get(key);
    if (retry && !retriedNoted.has(retry.key)) {
      retriedNoted.add(retry.key);
      if (phaseOf(retry.next.state) === "active") say(`  ${calmRetryLine(retry.failed)}`);
    }
    const phase = phaseOf(step.state);
    const prev = seen.get(key);
    if (!prev) {
      const tracked: TrackedStep = { phase, cliStartedAt: phase === "active" ? now : null };
      seen.set(key, tracked);
      say(stepChangeLine(step, phase, tracked, now));
    } else if (prev.phase !== phase) {
      const nextTracked: TrackedStep = {
        phase,
        cliStartedAt: prev.cliStartedAt ?? (phase === "active" ? now : null),
      };
      seen.set(key, nextTracked);
      say(stepChangeLine(step, phase, prev, now));
    }
  }
  for (const retry of retries) {
    if (!retriedNoted.has(retry.key)) {
      retriedNoted.add(retry.key);
      if (phaseOf(retry.next.state) === "active") say(`  ${calmRetryLine(retry.failed)}`);
    }
  }
}

/** Polls `jobPath?jobId=<jobId>` until the job is no longer prepping, shooting or editing. */
export async function waitForJob(
  jobPath: string,
  jobId: string,
  deps: WaitDeps,
  errorLine: (res: ApiResponse<unknown>) => string,
  options?: WaitOptions,
): Promise<WaitResult> {
  const path = `${jobPath}?jobId=${encodeURIComponent(jobId)}`;
  const explicitTimeout = options?.timeoutMinutes;
  const timeoutMinutes = explicitTimeout ?? JOB_WAIT_DEFAULT_MINUTES;
  const until = deps.now() + timeoutMinutes * 60_000;
  const seen = new Map<string, TrackedStep>();
  const retriedNoted = new Set<string>();
  let lastJob: JobView | null = null;
  let lastState: string | null = null;
  let told = false;
  let lastEdit = "";
  let restarts = 0;
  let blips = 0;
  try {
    for (;;) {
      let res: ApiResponse<unknown> | null = null;
      let failure: string | null = null;
      try {
        res = await runInCliPollScope(() => deps.get(path));
      } catch (error) {
        // Before the first answer a dropped connection is the plain get's error.
        if (!told) throw error;
        failure = "The server could not be reached.";
      }
      if (res && !res.ok) {
        if (!told) return { kind: "error", res };
        failure = errorLine(res);
      }
      if (failure !== null || !res) {
        // Mid-wait, a dropped connection, a 5xx or a 429 is tried again a few times; anything else stops at once.
        const passing = res === null || res.status >= 500 || res.status === 429;
        const stopLines = [failure ?? "The server could not be reached.", resumeLine(jobId, lastJob?.state ?? "running", explicitTimeout)];
        if (!passing || blips >= JOB_WAIT_MAX_RETRIES || deps.now() >= until) return { kind: "stop", job: lastJob, lines: stopLines };
        blips += 1;
        deps.say(`  The server did not answer. Trying again in ${JOB_WAIT_RETRY_MS / 1000} s (${blips} of ${JOB_WAIT_MAX_RETRIES}).`);
        await deps.sleep(JOB_WAIT_RETRY_MS);
        continue;
      }
      blips = 0;
      const job = jobFrom(res.data);
      if (!job) {
        const unread = "The server's answer did not read.";
        return { kind: "stop", job: lastJob, lines: told ? [unread, resumeLine(jobId, lastJob?.state ?? "running", explicitTimeout)] : [unread] };
      }
      lastJob = job;
      const pollNow = deps.now();
      if (!ACTIVE_STATES.has(job.state)) {
        if (told) {
          reportStepChanges(job.steps, seen, retriedNoted, pollNow, deps.say);
          if (lastState !== job.state) deps.say(`  It is ${job.state}.`);
        }
        return { kind: "done", res, job };
      }
      if (!told) {
        told = true;
        lastState = job.state;
        deps.say(`Waiting for job ${jobId}: it is ${job.state}. Stopping here (Ctrl-C) is safe: the job goes on without you.`);
        deps.onStop(resumeLine(jobId, job.state, explicitTimeout));
        for (const step of job.steps) {
          const phase = phaseOf(step.state);
          seen.set(stepKey(step), { phase, cliStartedAt: null });
        }
        for (const retry of retriedFailures(job.steps)) {
          retriedNoted.add(retry.key);
          if (phaseOf(retry.next.state) === "active") deps.say(`  ${calmRetryLine(retry.failed)}`);
        }
      } else {
        if (lastState !== job.state) {
          lastState = job.state;
          deps.say(`  It is ${job.state}.`);
          deps.onStop(resumeLine(jobId, job.state, explicitTimeout));
        }
        reportStepChanges(job.steps, seen, retriedNoted, pollNow, deps.say);
      }
      const edit = job.state === "editing" && job.editProgress;
      if (edit && typeof edit.part === "string" && Number.isFinite(edit.since)) {
        const elapsed = Math.max(0, pollNow - edit.since);
        const label = [edit.part, edit.since, Math.floor(elapsed / 30_000)].join(":");
        if (edit.restarts > restarts) {
          deps.say("  Restarting the edit with your saved shots. No extra charge.");
          restarts = edit.restarts;
        }
        if (lastEdit !== label) deps.say(`  ${edit.part} · ${formatDuration(elapsed)}`);
        lastEdit = label;
      }
      if (pollNow >= until) {
        return {
          kind: "stop",
          job,
          lines: timeoutLines(jobId, job.state, timeoutMinutes, explicitTimeout),
        };
      }
      await deps.sleep(job.steps.some((step) => phaseOf(step.state) === "active") ? JOB_WAIT_BUSY_POLL_MS : JOB_WAIT_POLL_MS);
    }
  } finally {
    if (told) deps.onStop(null);
  }
}
