import { runInCliPollScope } from "../lib/telemetry.js";
export const CLOSENESS_LEVELS = ["mirror", "close", "retold", "same-bones", "same-idea", "rewrite"];
export const CLOSENESS_FAULT = 'For a new swipe use --closeness mirror or --closeness rewrite. In --swipe-file use {"closeness":{"levelId":"rewrite"}}. Existing close, retold, same-bones and same-idea requests still work.';
export function closenessFault(value) {
    if (typeof value !== "object" || value === null || Array.isArray(value))
        return CLOSENESS_FAULT;
    const keys = Object.keys(value);
    const levelId = value.levelId;
    if (keys.length !== 1 || keys[0] !== "levelId" || typeof levelId !== "string" || !CLOSENESS_LEVELS.includes(levelId)) {
        return CLOSENESS_FAULT;
    }
    return null;
}
export const BREAKDOWNS_PATH = "/api/v2/video/breakdowns";
export const BREAKDOWN_POLL_MS = 10_000;
export const BREAKDOWN_WAIT_MS = 25 * 60_000;
export const NO_SCHEME = "--ad-link takes their ad's whole link, with https:// at its start.";
export const NOT_A_LINK = "--ad-link does not read as a link: give their ad's whole link, with https:// at its start.";
export function adLinkOf(value) {
    const trimmed = value.trim();
    if (!trimmed)
        return { bad: NOT_A_LINK };
    if (!/^https?:\/\//i.test(trimmed))
        return /[./]/.test(trimmed) ? { bad: NO_SCHEME } : { id: trimmed };
    try {
        new URL(trimmed);
    }
    catch {
        return { bad: NOT_A_LINK };
    }
    return /\s/.test(trimmed) ? { bad: NOT_A_LINK } : { link: trimmed };
}
export function adLinkDeps(deps) {
    return {
        get: deps.get,
        post: deps.post,
        sleep: deps.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms))),
        now: deps.now ?? Date.now,
        say: deps.say ?? (() => { }),
        onStop: deps.onStop ?? (() => { }),
    };
}
export function shellWord(word) {
    return /^[A-Za-z0-9_@%+=:,./-]+$/.test(word) ? word : `'${word.replace(/'/g, "'\\''")}'`;
}
const SWIPE_FIELDS = ["audience", "mechanism", "closeness", "actor", "style", "authority"];
const text = (value, most) => typeof value === "string" && value.trim().length > 0 && value.trim().length <= most;
export function swipeFileFault(swipe) {
    if (typeof swipe !== "object" || swipe === null || Array.isArray(swipe))
        return "--swipe-file holds one JSON object: the swipe's choices.";
    const extra = Object.keys(swipe).find((key) => !SWIPE_FIELDS.includes(key));
    if (extra)
        return `--swipe-file has "${extra}", which a swipe's choices do not take (they are ${SWIPE_FIELDS.join(", ")}).`;
    const { audience, mechanism, closeness } = swipe;
    if (audience !== undefined && (!audience || !["segment", "persona"].includes(audience.kind) || !text(audience.words, 400))) {
        return '--swipe-file "audience" must be {"kind": "segment" or "persona", "words": "..."}, at most 400 characters.';
    }
    if (mechanism !== undefined && !text(mechanism, 800)) {
        return '--swipe-file "mechanism" must be how our product works, in words, at most 800 characters.';
    }
    return closeness === undefined ? null : closenessFault(closeness);
}
const isRecord = (value) => typeof value === "object" && value !== null;
function rowOf(data) {
    const row = isRecord(data) && isRecord(data.breakdown) ? data.breakdown : null;
    if (!row || typeof row.status !== "string")
        return null;
    const steps = Array.isArray(row.steps)
        ? row.steps.flatMap((step) => (isRecord(step) && typeof step.id === "string" ? [{ id: step.id, label: typeof step.label === "string" && step.label.trim() ? step.label : step.id, status: String(step.status) }] : []))
        : [];
    const spentUsd = typeof row.spentUsd === "number" && Number.isFinite(row.spentUsd) && row.spentUsd >= 0 ? row.spentUsd : null;
    return { status: row.status, error: typeof row.error === "string" ? row.error : null, steps, spentUsd, reused: row.reused === true, costIsEstimate: row.costIsEstimate === true };
}
const dollars = (usd) => (usd > 0 && usd < 0.005 ? "less than $0.01" : `$${usd.toFixed(2)}`);
const whoseKeys = (made) => (made ? "your own OpenRouter and ElevenLabs keys" : "the keys of the member who started it");
export function breakdownPriceLine(row, made) {
    if (row.reused && !row.spentUsd)
        return "Reading their ad cost $0.00: it reused an earlier read of the same video.";
    if (row.spentUsd === null)
        return "The cost of reading their ad was not reported.";
    return `Reading their ad cost ${dollars(row.spentUsd)}${row.costIsEstimate ? " (partly an estimate)" : ""}, on ${whoseKeys(made)}.`;
}
export function failedBreakdownSpentLine(row, made) {
    if (row.spentUsd === null)
        return "Spent: unknown (the server did not report what was spent before it failed).";
    if (row.spentUsd === 0)
        return "Spent: $0.00.";
    return `Spent: ${dollars(row.spentUsd)}${row.costIsEstimate ? " (partly an estimate)" : ""} on ${whoseKeys(made)}.`;
}
const resumeLine = (id) => `Their ad is still being read (ad read ${id}). It goes on without you: run the same command again to pick it up, at no new cost.`;
async function waitFor(id, deps, errorLine, made = false) {
    const said = new Set();
    const until = deps.now() + BREAKDOWN_WAIT_MS;
    let told = false;
    try {
        for (;;) {
            const res = await runInCliPollScope(() => deps.get(`${BREAKDOWNS_PATH}?id=${encodeURIComponent(id)}`));
            if (!res.ok)
                return { kind: "stop", lines: [errorLine(res), resumeLine(id)] };
            const row = rowOf(res.data);
            if (!row)
                return { kind: "stop", lines: ["The server's answer about reading their ad could not be read.", resumeLine(id)] };
            if (!told && row.status !== "done") {
                told = true;
                deps.say(`Reading their ad, shot by shot (ad read ${id}). Stopping here (Ctrl-C) is safe: the same command picks it up again, at no new cost.`);
                deps.onStop(resumeLine(id));
            }
            for (const step of told ? row.steps : []) {
                if (step.status === "waiting" || said.has(step.id))
                    continue;
                said.add(step.id);
                deps.say(`  ${step.label}`);
            }
            if (row.status === "done") {
                if (told || made)
                    deps.say(breakdownPriceLine(row, made));
                return { kind: "ref", ref: id };
            }
            if (row.status === "failed") {
                return {
                    kind: "stop",
                    lines: [
                        `Reading their ad failed: ${row.error ?? "no reason was given."}`,
                        failedBreakdownSpentLine(row, made),
                        "Nothing was quoted. To read it again: the same command with --make-breakdown.",
                    ],
                };
            }
            if (deps.now() >= until)
                return { kind: "stop", lines: [`Still reading after ${BREAKDOWN_WAIT_MS / 60_000} minutes.`, resumeLine(id)] };
            await deps.sleep(BREAKDOWN_POLL_MS);
        }
    }
    finally {
        if (told)
            deps.onStop(null);
    }
}
export async function adLinkRef(link, make, withMake, deps, errorLine) {
    const found = await deps.get(`${BREAKDOWNS_PATH}?url=${encodeURIComponent(link)}`);
    if (!found.ok)
        return { kind: "stop", lines: [errorLine(found)] };
    const earlier = isRecord(found.data) && isRecord(found.data.earlier) ? found.data.earlier.breakdownId : undefined;
    if (typeof earlier === "string" && earlier)
        return waitFor(earlier, deps, errorLine);
    if (!make) {
        return {
            kind: "stop",
            lines: [
                "Their ad has not been read in this brand yet, so it has no price yet. Nothing was sent and nothing was paid.",
                "Reading their ad goes shot by shot: it writes down every word and takes a picture of each shot, in a few minutes, on your own OpenRouter and ElevenLabs keys.",
                `To read it first, then quote: ${withMake}`,
            ],
        };
    }
    const made = await deps.post(BREAKDOWNS_PATH, { url: link });
    if (!made.ok)
        return { kind: "stop", lines: [errorLine(made), ...(made.status >= 400 && made.status < 500 ? ["Spent: $0.00."] : [])] };
    const id = isRecord(made.data) ? made.data.breakdownId : undefined;
    if (typeof id !== "string" || !id)
        return { kind: "stop", lines: ["The server did not say which ad read it started. Run the same command again: it finds it, at no new cost."] };
    return waitFor(id, deps, errorLine, !(isRecord(made.data) && made.data.existing === true));
}
