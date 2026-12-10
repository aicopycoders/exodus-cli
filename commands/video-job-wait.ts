/**
 * `exodus video job get <jobId> --wait`: polls the job every 10 s until it leaves an active state (`prepping`,
 * `shooting`, `editing`), printing each state and step once to stderr and holding a Ctrl-C resume line in `onStop`.
 */
import type { ApiResponse } from "../lib/client.js";
import type { AdLinkDeps } from "./video-job-ad.js";
import type { JobView } from "./video-job-lines.js";

export const JOB_WAIT_POLL_MS = 10_000;
export const JOB_WAIT_MAX_MS = 30 * 60_000;
const ACTIVE_STATES = new Set(["prepping", "shooting", "editing"]);

export type WaitDeps = Pick<AdLinkDeps, "get" | "sleep" | "now" | "say" | "onStop">;

export type WaitResult =
  | { kind: "done"; res: ApiResponse<unknown>; job: JobView }
  | { kind: "error"; res: ApiResponse<unknown> }
  | { kind: "stop"; job: JobView | null; lines: string[] };

const resumeLine = (jobId: string, state: string) =>
  `The job is still ${state}. It goes on without you. To watch it again: exodus video job get ${jobId} --wait`;

/** A step is one press's try at one item: a redo's press, or a retry, makes the same step and item again. */
const stepKey = (step: JobView["steps"][number]) => `${step.press}:${step.step}:${step.item}:${step.attempt}`;

function jobFrom(data: unknown): JobView | null {
  if (typeof data !== "object" || data === null) return null;
  const job = (data as { job?: unknown }).job;
  if (typeof job !== "object" || job === null) return null;
  const { state, steps, presses, notes, can } = job as Record<string, unknown>;
  if (typeof state !== "string" || ![steps, presses, notes, can].every(Array.isArray)) return null;
  return job as JobView;
}

/** Polls `jobPath?jobId=<jobId>` until the job is no longer prepping, shooting or editing. */
export async function waitForJob(
  jobPath: string,
  jobId: string,
  deps: WaitDeps,
  errorLine: (res: ApiResponse<unknown>) => string,
): Promise<WaitResult> {
  const path = `${jobPath}?jobId=${encodeURIComponent(jobId)}`;
  const until = deps.now() + JOB_WAIT_MAX_MS;
  const seenSteps = new Set<string>();
  let lastJob: JobView | null = null;
  let lastState: string | null = null;
  let told = false;
  try {
    for (;;) {
      let res: ApiResponse<unknown>;
      try {
        res = await deps.get(path);
      } catch (error) {
        // A dropped connection mid-wait keeps the resume line; before the first answer it is the plain get's error.
        if (!told) throw error;
        return { kind: "stop", job: lastJob, lines: ["The server could not be reached.", resumeLine(jobId, lastJob?.state ?? "running")] };
      }
      if (!res.ok) {
        if (!told) return { kind: "error", res };
        return { kind: "stop", job: lastJob, lines: [errorLine(res), resumeLine(jobId, lastJob?.state ?? "running")] };
      }
      const job = jobFrom(res.data);
      if (!job) {
        const unread = "The server's answer did not read.";
        return { kind: "stop", job: lastJob, lines: told ? [unread, resumeLine(jobId, lastJob?.state ?? "running")] : [unread] };
      }
      lastJob = job;
      if (!ACTIVE_STATES.has(job.state)) {
        if (told && lastState !== job.state) deps.say(`  It is ${job.state}.`);
        return { kind: "done", res, job };
      }
      if (!told) {
        told = true;
        lastState = job.state;
        deps.say(`Waiting for job ${jobId}: it is ${job.state}. Stopping here (Ctrl-C) is safe: the job goes on without you.`);
        deps.onStop(resumeLine(jobId, job.state));
        for (const step of job.steps) seenSteps.add(stepKey(step));
      } else {
        if (lastState !== job.state) {
          lastState = job.state;
          deps.say(`  It is ${job.state}.`);
          deps.onStop(resumeLine(jobId, job.state));
        }
        for (const step of job.steps) {
          const key = stepKey(step);
          if (seenSteps.has(key)) continue;
          seenSteps.add(key);
          const named = step.item && step.item !== step.step ? `  ${step.step} (${step.item})` : `  ${step.step}`;
          deps.say(step.attempt > 0 ? `${named}, try ${step.attempt + 1}` : named);
        }
      }
      if (deps.now() >= until) {
        return {
          kind: "stop",
          job,
          lines: [`Still ${job.state} after ${JOB_WAIT_MAX_MS / 60_000} minutes.`, resumeLine(jobId, job.state)],
        };
      }
      await deps.sleep(JOB_WAIT_POLL_MS);
    }
  } finally {
    if (told) deps.onStop(null);
  }
}
