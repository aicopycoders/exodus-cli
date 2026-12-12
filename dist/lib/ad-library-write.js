import { apiGet, apiPost } from "./client.js";
import { formatError } from "./format.js";
import { pollCheckFirst } from "./poll.js";
import { runInCliPollScope } from "./telemetry.js";
function normalizeUrl(u) {
    return u.trim().replace(/\/+$/, "").toLowerCase();
}
async function listAdLibrary() {
    const res = await apiGet("/api/v2/idea-bank?source=ad-library&limit=200");
    if (!res.ok)
        return [];
    return Array.isArray(res.data.ideas) ? res.data.ideas : [];
}
export async function captureSwipeAndWrite(urls, opts, rt = {}) {
    const wanted = urls.map((u) => u.trim()).filter(Boolean);
    if (wanted.length === 0)
        return { dispatched: [], bankedFailed: [] };
    const wantedNorm = new Map(wanted.map((u) => [normalizeUrl(u), u]));
    const before = new Set((await listAdLibrary()).map((r) => r.key).filter(Boolean));
    const ideate = await apiPost("/api/v2/idea-bank/ideate", { source: "ad-library", urls: wanted }, { ccCommand: rt.cc });
    if (!ideate.ok) {
        console.log(formatError(ideate));
        process.exit(1);
    }
    const TIMEOUT_MS = 5 * 60 * 1000;
    const found = new Map();
    process.stdout.write(`  scraping ${wanted.length} ad${wanted.length === 1 ? "" : "s"} into ideas`);
    await pollCheckFirst({
        timeoutMs: TIMEOUT_MS,
        stepMs: (_checks, elapsed) => (elapsed < 20_000 ? 4_000 : 5_000),
        sleep: rt.sleep,
        now: rt.now,
        check: async () => {
            process.stdout.write(".");
            for (const row of await runInCliPollScope(() => listAdLibrary())) {
                if (!row.key || before.has(row.key) || found.has(normalizeUrl(row.sourceRef ?? "")))
                    continue;
                const ref = row.sourceRef ? normalizeUrl(row.sourceRef) : "";
                if (ref && wantedNorm.has(ref))
                    found.set(ref, row.key);
            }
            return found.size >= wantedNorm.size ? { done: true, value: undefined } : { done: false };
        },
    });
    process.stdout.write("\n");
    const bankedFailed = [...wantedNorm.entries()]
        .filter(([norm]) => !found.has(norm))
        .map(([, original]) => original);
    if (found.size === 0)
        return { dispatched: [], bankedFailed };
    const keys = [...found.values()];
    const steering = opts.steering?.trim();
    if (steering) {
        for (const key of keys) {
            const noted = await apiPost("/api/v2/idea-bank/notes", { key, notes: steering }, { ccCommand: rt.cc });
            if (!noted.ok)
                console.error(`  (couldn't attach steering to ${key}: ${formatError(noted)})`);
        }
    }
    const dispatch = await apiPost("/api/v2/idea-bank/dispatch", { keys, awarenessLevel: opts.awarenessLevel, variantCount: opts.variantCount, stopAtHooks: opts.stopAtHooks }, { ccCommand: rt.cc });
    if (!dispatch.ok) {
        console.log(formatError(dispatch));
        process.exit(1);
    }
    const keyToUrl = new Map([...found.entries()].map(([norm, key]) => [key, wantedNorm.get(norm)]));
    const dispatched = (dispatch.data.dispatched ?? []).map((d) => ({
        url: keyToUrl.get(d.key) ?? "",
        key: d.key,
        runId: d.runId,
    }));
    return { dispatched, bankedFailed };
}
