import { runInCliPollScope } from "./telemetry.js";
export const isRecord = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
export const serverFault = (res) => !res || res.status >= 500;
export const cutOrFault = (res) => serverFault(res) || res?.status === 0;
export const viewIn = (res) => res?.ok && isRecord(res.data) && typeof res.data.isTerminal === "boolean" ? res.data : null;
const POST_TRIES = 3;
export async function postOnce(deps, path, body, again = serverFault) {
    let last = null;
    for (let i = 0; i < POST_TRIES; i++) {
        if (i > 0)
            await deps.sleep(2000 * i);
        last = await deps.post(path, body).catch(() => null);
        if (last && !again(last))
            return last;
    }
    return last ?? { ok: false, status: 0, data: { error: "The dashboard didn't answer." } };
}
const POLL_MS = 5000;
const MISSES = 3;
export async function waitUntilDone(deps, path, until, onView, missed = serverFault) {
    let misses = 0;
    for (;;) {
        const res = await runInCliPollScope(() => deps.get(path)).catch(() => null);
        const view = viewIn(res);
        if (!res || missed(res) || res.status === 429 || (res.ok && !view)) {
            if (++misses >= MISSES)
                return { stopped: "no-answer" };
        }
        else if (!view) {
            return { refused: res };
        }
        else {
            misses = 0;
            await onView(view);
            if (view.isTerminal)
                return { view };
        }
        if (deps.now() + POLL_MS > until)
            return { stopped: "timeout" };
        await deps.sleep(POLL_MS);
    }
}
