export const ERROR_CODE_RE = /^[A-Z][A-Z0-9_]{1,39}$/;
export const JOB_ID_RE = /^[a-z0-9]{16,64}$/;
export const NO_ANSWER_CODE = "NETWORK";
let last = null;
let lastFailure = null;
let lastJobId = null;
function closedCode(data) {
    if (!data || typeof data !== "object")
        return undefined;
    const record = data;
    const nested = record.error && typeof record.error === "object" ? record.error.code : undefined;
    for (const candidate of [nested, record.code]) {
        if (typeof candidate === "string" && ERROR_CODE_RE.test(candidate))
            return candidate;
    }
    return undefined;
}
function jobIdOf(path, body) {
    if (body && typeof body === "object" && !Array.isArray(body)) {
        const fromBody = body.jobId;
        if (typeof fromBody === "string" && JOB_ID_RE.test(fromBody))
            return fromBody;
    }
    const query = path.indexOf("?");
    if (query === -1)
        return null;
    const fromQuery = new URLSearchParams(path.slice(query + 1)).get("jobId");
    return fromQuery && JOB_ID_RE.test(fromQuery) ? fromQuery : null;
}
function noteJob(path, body) {
    const jobId = jobIdOf(path, body);
    if (jobId)
        lastJobId = jobId;
}
export function recordApiAnswer(path, body, status, data) {
    noteJob(path, body);
    const code = closedCode(data);
    last = { status, ...(code ? { code } : {}) };
    if (status >= 400)
        lastFailure = last;
}
export function recordApiNoAnswer(path, body) {
    noteJob(path, body);
    last = { code: NO_ANSWER_CODE };
    lastFailure = last;
}
export function getLastApiOutcome() {
    return { last, lastFailure, jobId: lastJobId };
}
export function lastRequestFailedHard(outcome = getLastApiOutcome()) {
    const newest = outcome.last;
    if (!newest)
        return false;
    return newest.status === undefined || newest.status >= 500;
}
export function resetApiOutcomeForTest() {
    last = null;
    lastFailure = null;
    lastJobId = null;
}
