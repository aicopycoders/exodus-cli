import { runInCliPollScope } from "../lib/telemetry.js";
import { calmRetryLine, retriedFailures, stepLabel } from "./video-job-lines.js";
export const JOB_WAIT_DEFAULT_MINUTES = 30;
export const JOB_WAIT_MAX_MINUTES = 1440;
export const JOB_WAIT_POLL_MS = 3_000;
export const JOB_WAIT_BUSY_POLL_MS = 10_000;
export const JOB_WAIT_RETRY_MS = 10_000;
export const JOB_WAIT_MAX_RETRIES = 3;
export const JOB_WAIT_MAX_MS = JOB_WAIT_DEFAULT_MINUTES * 60_000;
const ACTIVE_STATES = new Set(["prepping", "shooting", "editing"]);
const watchCommand = (jobId, timeoutMinutes) => timeoutMinutes === undefined
    ? `exodus video job get ${jobId} --wait`
    : `exodus video job get ${jobId} --wait --timeout ${timeoutMinutes}`;
const resumeLine = (jobId, state, timeoutMinutes) => `The job is still ${state}. It goes on without you. To watch it again: ${watchCommand(jobId, timeoutMinutes)}`;
const timeoutLines = (jobId, state, minutes, explicitTimeout) => [
    `Still ${state} after ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`,
    `The job still runs on the server and nothing is lost. To go on waiting: ${watchCommand(jobId, explicitTimeout)}`,
];
const stepKey = (step) => `${step.press}:${step.step}:${step.item}:${step.attempt}`;
function phaseOf(state) {
    if (state === "held" || state === "ordered")
        return "active";
    if (state === "paid")
        return "paid";
    if (state === "failed")
        return "failed";
    if (state === "released")
        return "released";
    if (state === "check-bill")
        return "check-bill";
    return "other";
}
function formatDuration(ms) {
    const totalSec = Math.max(0, Math.round(ms / 1000));
    if (totalSec < 60)
        return `${totalSec}s`;
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return secs === 0 ? `${mins}m` : `${mins}m ${secs}s`;
}
function durationNote(step, tracked, now) {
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
function stepChangeLine(step, phase, tracked, now) {
    const label = stepLabel(step);
    if (phase === "active")
        return `  ${label} started`;
    if (phase === "paid")
        return `  ${label} finished${durationNote(step, tracked, now)}`;
    if (phase === "failed")
        return `  ${label} failed${durationNote(step, tracked, now)}`;
    if (phase === "released")
        return `  ${label} skipped`;
    if (phase === "check-bill")
        return `  ${label} needs a bill check`;
    return `  ${label}: ${step.state}`;
}
function jobFrom(data) {
    if (typeof data !== "object" || data === null)
        return null;
    const job = data.job;
    if (typeof job !== "object" || job === null)
        return null;
    const { state, steps, presses, notes, can } = job;
    if (typeof state !== "string" || ![steps, presses, notes, can].every(Array.isArray))
        return null;
    return job;
}
function reportStepChanges(steps, seen, retriedNoted, now, say) {
    const retries = retriedFailures(steps);
    const retryByNextKey = new Map();
    for (const retry of retries)
        retryByNextKey.set(stepKey(retry.next), retry);
    for (const step of steps) {
        const key = stepKey(step);
        const retry = retryByNextKey.get(key);
        if (retry && !retriedNoted.has(retry.key)) {
            retriedNoted.add(retry.key);
            if (phaseOf(retry.next.state) === "active")
                say(`  ${calmRetryLine(retry.failed)}`);
        }
        const phase = phaseOf(step.state);
        const prev = seen.get(key);
        if (!prev) {
            const tracked = { phase, cliStartedAt: phase === "active" ? now : null };
            seen.set(key, tracked);
            say(stepChangeLine(step, phase, tracked, now));
        }
        else if (prev.phase !== phase) {
            const nextTracked = {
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
            if (phaseOf(retry.next.state) === "active")
                say(`  ${calmRetryLine(retry.failed)}`);
        }
    }
}
export async function waitForJob(jobPath, jobId, deps, errorLine, options) {
    const path = `${jobPath}?jobId=${encodeURIComponent(jobId)}`;
    const explicitTimeout = options?.timeoutMinutes;
    const timeoutMinutes = explicitTimeout ?? JOB_WAIT_DEFAULT_MINUTES;
    const until = deps.now() + timeoutMinutes * 60_000;
    const seen = new Map();
    const retriedNoted = new Set();
    let lastJob = null;
    let lastState = null;
    let told = false;
    let lastEdit = "";
    let restarts = 0;
    let blips = 0;
    try {
        for (;;) {
            let res = null;
            let failure = null;
            try {
                res = await runInCliPollScope(() => deps.get(path));
            }
            catch (error) {
                if (!told)
                    throw error;
                failure = "The server could not be reached.";
            }
            if (res && !res.ok) {
                if (!told)
                    return { kind: "error", res };
                failure = errorLine(res);
            }
            if (failure !== null || !res) {
                const passing = res === null || res.status >= 500 || res.status === 429;
                const stopLines = [failure ?? "The server could not be reached.", resumeLine(jobId, lastJob?.state ?? "running", explicitTimeout)];
                if (!passing || blips >= JOB_WAIT_MAX_RETRIES || deps.now() >= until)
                    return { kind: "stop", job: lastJob, lines: stopLines };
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
                    if (lastState !== job.state)
                        deps.say(`  It is ${job.state}.`);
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
                    if (phaseOf(retry.next.state) === "active")
                        deps.say(`  ${calmRetryLine(retry.failed)}`);
                }
            }
            else {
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
                if (lastEdit !== label)
                    deps.say(`  ${edit.part} · ${formatDuration(elapsed)}`);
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
    }
    finally {
        if (told)
            deps.onStop(null);
    }
}
