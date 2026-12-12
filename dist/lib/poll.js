import { apiGet } from "./client.js";
import { isTerminalRunStatus, normalizeRunStatus } from "./runStatus.js";
import { runInCliPollScope } from "./telemetry.js";
function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
export async function pollCheckFirst(opts) {
    const sleep = opts.sleep ?? delay;
    const now = opts.now ?? Date.now;
    const start = now();
    const deadline = start + opts.timeoutMs;
    let checks = 0;
    while (true) {
        const outcome = await opts.check(checks);
        checks += 1;
        if (outcome.done) {
            return { timedOut: false, value: outcome.value, checks };
        }
        const elapsed = now() - start;
        const step = typeof opts.stepMs === "function" ? opts.stepMs(checks, elapsed) : opts.stepMs;
        if (now() + step > deadline) {
            return { timedOut: true, checks };
        }
        await sleep(step);
    }
}
export async function pollUntilDone(opts) {
    const { path, intervalMs = 3000, timeoutMs = 600_000, terminalStatuses, onProgress, isDone, sleep = delay, now = Date.now, } = opts;
    const extraTerminal = new Set(terminalStatuses ?? []);
    const deadline = now() + timeoutMs;
    let last;
    while (true) {
        const res = await runInCliPollScope(() => last
            ? apiGet(path, { ifNoneMatch: last.etag })
            : apiGet(path));
        const notModified = last !== undefined && res.status === 304;
        const data = notModified && last ? last.data : res.data;
        if (!notModified)
            last = res.etag ? { etag: res.etag, data: res.data } : undefined;
        if (onProgress) {
            onProgress(data);
        }
        const status = typeof data["status"] === "string" ? data["status"] : undefined;
        if (!res.ok && !notModified) {
            return { ok: false, data, timedOut: false };
        }
        const canonical = status ? normalizeRunStatus(status) : undefined;
        if (canonical === "failed" || canonical === "cancelled") {
            return { ok: false, data, timedOut: false };
        }
        const statusTerminal = status
            ? isTerminalRunStatus(status) || extraTerminal.has(status)
            : false;
        const customDone = isDone ? isDone(data) : true;
        if (statusTerminal && customDone) {
            return { ok: true, data, timedOut: false };
        }
        if (now() + intervalMs > deadline) {
            return { ok: false, data, timedOut: true };
        }
        await sleep(intervalMs);
    }
}
