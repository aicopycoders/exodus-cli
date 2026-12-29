// Posting a paid order and waiting for it, shared by `exodus swipe` and `exodus image`. The request id sits in the
// body, so sending the same body again after no answer is never a second paid run.
import type { ApiResponse } from "./client.js";
import { runInCliPollScope } from "./telemetry.js";

export interface PostAndWaitDeps {
  post: (path: string, body: unknown) => Promise<ApiResponse<unknown>>;
  get: (path: string) => Promise<ApiResponse<unknown>>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
}

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

type Answer = ApiResponse<unknown> | null;
/** Only no answer or a server fault is sent again; a refusal (any 4xx, a rate limit included) is the answer. */
export const serverFault = (res: Answer): boolean => !res || res.status >= 500;
/** The same, for a caller that has checked its settings first: status 0 is then a cut connection, not a missing key. */
export const cutOrFault = (res: Answer): boolean => serverFault(res) || res?.status === 0;

/** What a look at a run answered, or null when that isn't one: a web page has been known to come back as a good answer. */
export const viewIn = <T extends { isTerminal: boolean }>(res: Answer): T | null =>
  res?.ok && isRecord(res.data) && typeof res.data.isTerminal === "boolean" ? res.data as unknown as T : null;

/** How many times a post that got no answer is sent again, with the same request id. */
const POST_TRIES = 3;

/** POST, re-sent unchanged (same request id inside `body`) while `again` says the answer never came. */
export async function postOnce(
  deps: Pick<PostAndWaitDeps, "post" | "sleep">, path: string, body: unknown, again = serverFault,
): Promise<ApiResponse<unknown>> {
  let last: Answer = null;
  for (let i = 0; i < POST_TRIES; i++) {
    if (i > 0) await deps.sleep(2000 * i);
    last = await deps.post(path, body).catch(() => null);
    if (last && !again(last)) return last;
  }
  return last ?? { ok: false, status: 0, data: { error: "The dashboard didn't answer." } };
}

const POLL_MS = 5000;
const MISSES = 3;

export type Waited<T> = { view: T } | { stopped: "no-answer" | "timeout" } | { refused: ApiResponse<unknown> };

/** Reads `path` until its answer says `isTerminal`. `onView` sees every view, the last one included; an answer without one is a miss. */
export async function waitUntilDone<T extends { isTerminal: boolean }>(
  deps: Pick<PostAndWaitDeps, "get" | "sleep" | "now">, path: string, until: number,
  onView: (view: T) => void | Promise<void>, missed = serverFault,
): Promise<Waited<T>> {
  let misses = 0;
  for (;;) {
    const res = await runInCliPollScope(() => deps.get(path)).catch(() => null);
    const view = viewIn<T>(res);
    if (!res || missed(res) || res.status === 429 || (res.ok && !view)) {
      if (++misses >= MISSES) return { stopped: "no-answer" };
    } else if (!view) {
      return { refused: res };
    } else {
      misses = 0;
      await onView(view);
      if (view.isTerminal) return { view };
    }
    if (deps.now() + POLL_MS > until) return { stopped: "timeout" };
    await deps.sleep(POLL_MS);
  }
}
