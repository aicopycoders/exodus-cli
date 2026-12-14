/**
 * The client's small recorder for the command log and problem reports (feedback, PR 2).
 *
 * After each request `exodus/lib/client.ts` hands it the answer. It keeps only closed shapes: the HTTP status, the
 * answer's `error.code` when it has the closed shape, and the job id the CLI itself put in the request (query or body)
 * when it has the Convex id shape. Never a message, a URL, a body or a header.
 */

/** The closed shape of an error code (the server's `ERROR_CODE_RE` in `convex/lib/feedback/fields.ts`). */
export const ERROR_CODE_RE = /^[A-Z][A-Z0-9_]{1,39}$/;
/** The shape of a Convex document id (the server's `JOB_ID_RE`). Ownership is checked on the server. */
export const JOB_ID_RE = /^[a-z0-9]{16,64}$/;
/** The code a request with no answer (network error, refused, timed out) is kept under. */
export const NO_ANSWER_CODE = "NETWORK";

export interface ApiOutcome {
  /** The HTTP status, or undefined when the request got no answer. */
  status?: number;
  /** The answer's `error.code` (closed shape), or `NETWORK` when the request got no answer. */
  code?: string;
}

export interface LastApiOutcome {
  /** The newest request of this run, or null when none was sent. */
  last: ApiOutcome | null;
  /** The newest failed request of this run (a 4xx, a 5xx or no answer), or null. */
  lastFailure: ApiOutcome | null;
  /** The newest job id the CLI put in a request, or null. */
  jobId: string | null;
}

let last: ApiOutcome | null = null;
let lastFailure: ApiOutcome | null = null;
let lastJobId: string | null = null;

function closedCode(data: unknown): string | undefined {
  if (!data || typeof data !== "object") return undefined;
  const record = data as { error?: unknown; code?: unknown };
  const nested = record.error && typeof record.error === "object" ? (record.error as { code?: unknown }).code : undefined;
  for (const candidate of [nested, record.code]) {
    if (typeof candidate === "string" && ERROR_CODE_RE.test(candidate)) return candidate;
  }
  return undefined;
}

function jobIdOf(path: string, body: unknown): string | null {
  if (body && typeof body === "object" && !Array.isArray(body)) {
    const fromBody = (body as { jobId?: unknown }).jobId;
    if (typeof fromBody === "string" && JOB_ID_RE.test(fromBody)) return fromBody;
  }
  const query = path.indexOf("?");
  if (query === -1) return null;
  const fromQuery = new URLSearchParams(path.slice(query + 1)).get("jobId");
  return fromQuery && JOB_ID_RE.test(fromQuery) ? fromQuery : null;
}

function noteJob(path: string, body: unknown): void {
  const jobId = jobIdOf(path, body);
  if (jobId) lastJobId = jobId;
}

/** A request got an HTTP answer. */
export function recordApiAnswer(path: string, body: unknown, status: number, data: unknown): void {
  noteJob(path, body);
  const code = closedCode(data);
  last = { status, ...(code ? { code } : {}) };
  if (status >= 400) lastFailure = last;
}

/** A request got no answer (the fetch threw). */
export function recordApiNoAnswer(path: string, body: unknown): void {
  noteJob(path, body);
  last = { code: NO_ANSWER_CODE };
  lastFailure = last;
}

export function getLastApiOutcome(): LastApiOutcome {
  return { last, lastFailure, jobId: lastJobId };
}

/** True when the newest request got a 5xx answer or no answer: the only API failures that make a report. */
export function lastRequestFailedHard(outcome: LastApiOutcome = getLastApiOutcome()): boolean {
  const newest = outcome.last;
  if (!newest) return false;
  return newest.status === undefined || newest.status >= 500;
}

/** Tests only. */
export function resetApiOutcomeForTest(): void {
  last = null;
  lastFailure = null;
  lastJobId = null;
}
