import { createHash } from "node:crypto";
import { one } from "./video-job-edit.js";
import { isRecord } from "./video-job-upload.js";
import { MEGA_SWIPE_PATH } from "./video-mega-swipe-input.js";
import { COMMAND, flagWord } from "./video-mega-swipe-show.js";
const WAIT_MS = 8 * 60_000;
const POLL_MS = 3_000;
const RETRY_MAX_MS = 30_000;
const LATE_START_MS = 60_000;
const validId = (s) => typeof s === "string" && /^\w[\w-]*$/.test(s);
const pinned = (brand) => !!brand && validId(brand.activeBrandOverride) && validId(brand.expectedWorkspaceId);
export function inSwipeBrand(deps, local, p) {
    const slug = one(p, "brand");
    const id = one(p, "workspace");
    let brand = slug && id ? { activeBrandOverride: slug, expectedWorkspaceId: id } : undefined;
    async function pinBrand(signal) {
        if (!brand) {
            const resolve = () => deps.get("/api/v2/whoami", { activeBrandOverride: local, signal: signal ?? AbortSignal.timeout(30_000) });
            const who = p.bools.has("wait") ? await resolve() : await attempt(resolve);
            if (who && !who.ok)
                return who;
            const data = who && isRecord(who.data) ? who.data : {};
            if (data.workspaceId === null)
                return { ok: false, status: 400, data: { error: { code: "NO_WORKSPACE", message: "No active brand. Set one with: exodus brand use <slug>" } } };
            if (typeof data.workspaceSlug === "string" && typeof data.workspaceId === "string") {
                brand = { activeBrandOverride: data.workspaceSlug, expectedWorkspaceId: data.workspaceId };
            }
        }
        if (!pinned(brand)) {
            return { ok: false, status: 400, data: { error: { code: "NO_WORKSPACE", message: "I couldn't confirm the active brand. Check it with exodus brand current." } } };
        }
    }
    return {
        ...deps, pinBrand,
        get brand() { return brand; },
        get: async (path, opts) => (await pinBrand(opts?.signal)) ?? deps.get(path, { ...opts, ...brand }),
        post: async (path, body, opts) => (await pinBrand()) ?? deps.post(path, body, { ...opts, ...brand }),
    };
}
export function stepCheck(input) {
    if (!input.step)
        return "next";
    const fields = [input.step, input.version, input.note?.trim(), input.more?.person.trim(), input.more?.look];
    return `redo-${createHash("sha256").update(JSON.stringify(fields)).digest("hex")}`;
}
async function attempt(send) {
    try {
        const res = await send();
        const error = isRecord(res.data) ? res.data.error : undefined;
        if (res.status === 0 && typeof error === "string" && error.startsWith("Could not reach "))
            return null;
        if ([408, 502, 503, 504].includes(res.status) && !isRecord(error))
            return null;
        if (res.ok && isRecord(res.data) && res.data.httpStatus === res.status)
            return null;
        return res;
    }
    catch (error) {
        if (error instanceof Error && (["AbortError", "TimeoutError"].includes(error.name) || /^(fetch failed|terminated)$/.test(error.message)))
            return null;
        throw error;
    }
}
export function swipeWait(deps, target) {
    const until = deps.now() + WAIT_MS;
    const remaining = (deadline = until) => Math.max(0, deadline - deps.now());
    const pause = (ms, deadline = until) => deps.sleep(Math.min(ms, remaining(deadline)));
    const signal = (deadline = until) => AbortSignal.timeout(Math.max(1, Math.min(60_000, remaining(deadline))));
    const command = (known, wait = true) => {
        const swipe = known ?? target.swipeId;
        const { brand } = deps;
        const words = [COMMAND, "status"];
        if (swipe)
            words.push(flagWord("swipe", swipe));
        if (wait)
            words.push("--wait");
        if (wait && !known && target.check) {
            if (target.requestId)
                words.push(flagWord("request", target.requestId));
            words.push(flagWord("check", target.check));
            if (target.at)
                words.push(flagWord("at", target.at));
        }
        if (pinned(brand))
            words.push(flagWord("brand", brand.activeBrandOverride), flagWord("workspace", brand.expectedWorkspaceId));
        return words.join(" ");
    };
    let printed = false;
    function hint(swipeId) {
        if (printed)
            return;
        console.error(`If this command times out, go on with: ${command(swipeId)}`);
        printed = true;
    }
    async function read(path, mode = "status", late) {
        const deadline = late?.deadline ?? until;
        let delay = POLL_MS;
        while (remaining(deadline)) {
            const limit = signal(deadline);
            const res = await attempt(() => deps.get(path, { signal: limit }));
            if (res)
                return res;
            if (late && limit.aborted) {
                late.cutOff = true;
                return null;
            }
            if (late)
                late.negatives = 0;
            hint();
            if (delay === POLL_MS && mode !== "check") {
                const progress = mode === "poll" ? "The step goes on." : "Any step in progress goes on.";
                console.error(`Connection lost. ${progress} I'll try again automatically.`);
            }
            delay = Math.min(delay * 2, RETRY_MAX_MS);
            await pause(delay, deadline);
        }
        return null;
    }
    async function checkOnce(late, snapshot = false) {
        const { check, swipeId, requestId } = target;
        if (!check)
            return null;
        const params = new URLSearchParams();
        if (swipeId)
            params.set("swipeId", swipeId);
        if (requestId)
            params.set("requestId", requestId);
        params.set("check", check);
        if (snapshot && target.step)
            params.set("step", target.step);
        if (snapshot)
            params.set("snapshot", "1");
        const path = `${MEGA_SWIPE_PATH}?${params}`;
        const res = snapshot ? await attempt(() => deps.get(path, { signal: signal() })) : await read(path, "check", late);
        if (!res || !isRecord(res.data))
            return null;
        const data = res.data;
        if (!res.ok) {
            const code = isRecord(data.error) && data.error.code;
            if (snapshot && res.status === 503 && code)
                return res;
            const refusal = typeof code === "string" && code !== "BAD_REQUEST" && res.status >= 400 && res.status < 500;
            return refusal || [0, 401, 403, 429].includes(res.status) ? res : null;
        }
        if (data.checked !== `${check}:${swipeId ?? ""}:${requestId ?? ""}`)
            return null;
        if (!snapshot && data.run === null && Object.keys(data).length === 2)
            return "absent";
        if (!isRecord(data.view) || !validId(data.view.swipeId) || (swipeId && data.view.swipeId !== swipeId))
            return null;
        if (snapshot && data.run === null) {
            if (typeof data.view.at !== "string" || !data.view.at.trim())
                return null;
            target.at = data.view.at;
            target.swipeId = data.view.swipeId;
            return "absent";
        }
        if (check === "start")
            return isRecord(data.quote) && data.quote.id ? res : null;
        if (check === "film")
            return isRecord(data.view.film) && Array.isArray(data.say) ? res : null;
        return isRecord(data.run) && ["running", "done", "failed"].includes(String(data.run.state)) ? res : null;
    }
    async function check() {
        const first = await checkOnce();
        if (first !== "absent")
            return first;
        if (!pinned(deps.brand) || (target.check === "film" && !target.swipeId))
            return null;
        const since = deps.now();
        const deadline = Math.min(until, since + LATE_START_MS);
        const late = { deadline, negatives: 1 };
        for (const offset of [6_000, 18_000, 33_000, 51_000]) {
            const delay = since + offset - deps.now();
            if (delay > 0)
                await pause(delay, deadline);
            const found = await checkOnce(late);
            if (late.cutOff && late.negatives >= 3)
                return "absent";
            if (found !== "absent")
                return found;
            late.negatives++;
        }
        return "absent";
    }
    async function start(path, body) {
        if (target.fresh) {
            const before = await checkOnce(undefined, true);
            if (before === null) {
                await pause(POLL_MS);
                const retry = remaining() ? await checkOnce(undefined, true) : null;
                if (retry && retry !== "absent" && (retry.ok || [0, 401, 403, 429].includes(retry.status)))
                    return retry;
                target.check = undefined;
                const query = target.swipeId ? `?swipeId=${encodeURIComponent(target.swipeId)}` : "";
                const status = await read(`${MEGA_SWIPE_PATH}${query}`);
                if (!status?.ok)
                    return status;
                const view = isRecord(status.data) && status.data.view;
                if (!isRecord(view) || !validId(view.swipeId) || (target.swipeId && target.swipeId !== view.swipeId))
                    return null;
                return status;
            }
            if (before !== "absent")
                return before;
            body = { ...body, swipeId: target.swipeId, at: target.at };
        }
        if (target.check === "start") {
            const fault = await deps.pinBrand?.();
            if (fault)
                return fault;
            hint();
        }
        const first = await attempt(() => deps.post(path, body, { signal: signal() }));
        if (first)
            return first;
        console.error("Connection lost. I'll check whether Exodus took the request.");
        hint();
        await pause(POLL_MS * 2);
        return check();
    }
    async function poll(first, path, active) {
        let now = first;
        while (active(now) && remaining()) {
            hint(first.view.swipeId);
            await pause(POLL_MS);
            const res = await read(path, "poll");
            if (!res)
                break;
            if (!res.ok)
                return { fault: res };
            now = res.data;
        }
        return now;
    }
    return { read, start, check, poll, command, notStarted: () => notStarted(target, command(target.swipeId, false)) };
}
function notStarted({ check, requestId, swipeId, at }, status) {
    const missing = requestId ? `Exodus has no record of request ${requestId}.` : "The draft didn't open.";
    let command = status;
    let how = "Check the swipe before deciding what to do next.";
    if (check === "start" && swipeId) {
        how = "To go ahead, open the same draft.";
        command = `${COMMAND} start ${flagWord("draft", swipeId)}`;
    }
    else if (requestId && (check === "start" || (check === "next" && at))) {
        const request = flagWord("request", requestId);
        how = check === "start" ? `To go ahead, add ${request} to the original free start. Use the swipe ID it returns.`
            : "To go ahead, use the intended swipe ID.";
        const point = flagWord("at", check === "start" ? "0" : at);
        command = `${COMMAND} next ${swipeId ? flagWord("swipe", swipeId) : "--swipe <id>"} ${point} ${request}`;
    }
    const error = `${missing} Nothing was started or paid. ${how}`;
    return { lines: [error, command], facts: { error, command } };
}
export function unconfirmed(command) {
    return {
        lines: ["I couldn't confirm the status. Any step in progress goes on. Don't start it again.", `Go on with: ${command}`],
        facts: { working: true, command },
    };
}
