export const JOB_WAIT_POLL_MS = 10_000;
export const JOB_WAIT_MAX_MS = 30 * 60_000;
const ACTIVE_STATES = new Set(["prepping", "shooting", "editing"]);
const resumeLine = (jobId, state) => `The job is still ${state}. It goes on without you. To watch it again: exodus video job get ${jobId} --wait`;
const stepKey = (step) => `${step.press}:${step.step}:${step.item}:${step.attempt}`;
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
export async function waitForJob(jobPath, jobId, deps, errorLine) {
    const path = `${jobPath}?jobId=${encodeURIComponent(jobId)}`;
    const until = deps.now() + JOB_WAIT_MAX_MS;
    const seenSteps = new Set();
    let lastJob = null;
    let lastState = null;
    let told = false;
    try {
        for (;;) {
            let res;
            try {
                res = await deps.get(path);
            }
            catch (error) {
                if (!told)
                    throw error;
                return { kind: "stop", job: lastJob, lines: ["The server could not be reached.", resumeLine(jobId, lastJob?.state ?? "running")] };
            }
            if (!res.ok) {
                if (!told)
                    return { kind: "error", res };
                return { kind: "stop", job: lastJob, lines: [errorLine(res), resumeLine(jobId, lastJob?.state ?? "running")] };
            }
            const job = jobFrom(res.data);
            if (!job) {
                const unread = "The server's answer did not read.";
                return { kind: "stop", job: lastJob, lines: told ? [unread, resumeLine(jobId, lastJob?.state ?? "running")] : [unread] };
            }
            lastJob = job;
            if (!ACTIVE_STATES.has(job.state)) {
                if (told && lastState !== job.state)
                    deps.say(`  It is ${job.state}.`);
                return { kind: "done", res, job };
            }
            if (!told) {
                told = true;
                lastState = job.state;
                deps.say(`Waiting for job ${jobId}: it is ${job.state}. Stopping here (Ctrl-C) is safe: the job goes on without you.`);
                deps.onStop(resumeLine(jobId, job.state));
                for (const step of job.steps)
                    seenSteps.add(stepKey(step));
            }
            else {
                if (lastState !== job.state) {
                    lastState = job.state;
                    deps.say(`  It is ${job.state}.`);
                    deps.onStop(resumeLine(jobId, job.state));
                }
                for (const step of job.steps) {
                    const key = stepKey(step);
                    if (seenSteps.has(key))
                        continue;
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
    }
    finally {
        if (told)
            deps.onStop(null);
    }
}
