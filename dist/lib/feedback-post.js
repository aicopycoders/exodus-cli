import { resolveActiveBrand } from "./layout.js";
import { scrubCliText } from "./crash-scrub.js";
import { CLI_TELEMETRY_OFF_HEADER } from "./telemetry.js";
import { getTelemetryOptOutReason } from "./telemetry-opt-out.js";
import { getVersion } from "./version.js";
export const FEEDBACK_PATH = "/api/v2/feedback";
function telemetryHeader(opts) {
    let off;
    try {
        off = getTelemetryOptOutReason({ env: opts.env, ...(opts.root ? { root: opts.root } : {}) }) !== null;
    }
    catch {
        off = true;
    }
    return off ? { [CLI_TELEMETRY_OFF_HEADER]: "off" } : {};
}
function activeBrandHeader(opts) {
    let slug = opts.activeBrand;
    if (slug === undefined) {
        try {
            slug = resolveActiveBrand().slug;
        }
        catch {
            slug = null;
        }
    }
    return slug ? { "X-Active-Brand": slug } : {};
}
function serverMessage(data) {
    if (!data || typeof data !== "object")
        return undefined;
    const error = data.error;
    const raw = typeof error === "string"
        ? error
        : error && typeof error === "object" && typeof error.message === "string"
            ? error.message
            : undefined;
    if (!raw)
        return undefined;
    const line = scrubCliText(raw).replace(/\s+/g, " ").trim().slice(0, 200);
    return line || undefined;
}
export async function postFeedback(creds, body, opts) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs);
    if (opts.unrefTimer)
        timer.unref?.();
    const stop = () => controller.abort();
    if (opts.signal?.aborted)
        controller.abort();
    else
        opts.signal?.addEventListener("abort", stop, { once: true });
    try {
        const res = await (opts.fetchFn ?? fetch)(`${creds.apiUrl}${FEEDBACK_PATH}`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${creds.apiKey}`,
                "X-Exodus-Cli-Version": opts.version ?? getVersion(),
                ...activeBrandHeader(opts),
                ...telemetryHeader(opts),
            },
            body: JSON.stringify(body),
            signal: controller.signal,
        });
        const data = await res.json().catch(() => null);
        if (res.status === 201 || res.status === 202 || res.status === 204) {
            const id = data && typeof data.id === "string" ? data.id : undefined;
            return { ok: true, status: res.status, ...(id ? { id } : {}) };
        }
        if (res.status === 404)
            return { ok: false, reason: "no_route", status: 404 };
        const message = serverMessage(data);
        return {
            ok: false,
            reason: res.status === 429 ? "rate_limited" : "rejected",
            status: res.status,
            ...(message ? { message } : {}),
        };
    }
    catch (err) {
        const name = err instanceof Error ? err.name : "";
        return { ok: false, reason: name === "AbortError" || name === "TimeoutError" ? "timeout" : "network" };
    }
    finally {
        clearTimeout(timer);
        opts.signal?.removeEventListener("abort", stop);
    }
}
