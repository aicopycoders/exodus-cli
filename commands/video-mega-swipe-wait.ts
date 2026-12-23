/** One clock for sending a step, finding a lost answer and waiting for the result. */
import { createHash } from "node:crypto";
import type { ApiResponse } from "../lib/client.js";
import type { VideoDeps } from "./video-job-deps.js";
import { one, type Parsed } from "./video-job-edit.js";
import { isRecord } from "./video-job-upload.js";
import type { MegaSwipeDeps } from "./video-mega-swipe.js";
import { MEGA_SWIPE_PATH } from "./video-mega-swipe-input.js";
import { COMMAND, flagWord } from "./video-mega-swipe-show.js";

// Breakdown can take three hours (STEP_MAX_SEC). Leave two minutes of Claude Code's ten for startup and output.
const WAIT_MS = 8 * 60_000;
const POLL_MS = 3_000;
const RETRY_MAX_MS = 30_000;
const LATE_START_MS = 60_000;
type Reply = ApiResponse<unknown>;
type SwipeBrand = { activeBrandOverride: string; expectedWorkspaceId: string };
export type SwipeWait = ReturnType<typeof swipeWait>;
export type StepInput = { step?: string; version?: number; note?: string; more?: { person: string; look: string } };
export type SwipeScope = { brand?: SwipeBrand; pinBrand?: () => Promise<Reply | undefined> };
type Deps = Pick<VideoDeps, "get" | "post" | "now" | "sleep"> & SwipeScope;
type Target = { swipeId?: string; requestId?: string; check?: string; at?: string; fresh?: boolean; step?: string };
type CheckResult = Reply | "absent" | null;
type LateChecks = { deadline: number; negatives: number; cutOff?: boolean };
const validId = (s: unknown): s is string => typeof s === "string" && /^\w[\w-]*$/.test(s);
const pinned = (brand?: SwipeBrand): brand is SwipeBrand => !!brand && validId(brand.activeBrandOverride) && validId(brand.expectedWorkspaceId);

/** Resolve the key's actual workspace once, after local validation and before even the upload. */
export function inSwipeBrand(deps: MegaSwipeDeps, local: string, p: Parsed): MegaSwipeDeps {
  const slug = one(p, "brand");
  const id = one(p, "workspace");
  let brand = slug && id ? { activeBrandOverride: slug, expectedWorkspaceId: id } : undefined;
  async function pinBrand(signal?: AbortSignal): Promise<Reply | undefined> {
    if (!brand) {
      const resolve = () => deps.get("/api/v2/whoami", { activeBrandOverride: local, signal: signal ?? AbortSignal.timeout(30_000) });
      // Status can keep trying this read. A failed lookup before a start must never count as a sent start.
      const who = p.bools.has("wait") ? await resolve() : await attempt(resolve);
      if (who && !who.ok) return who;
      const data: Record<string, unknown> = who && isRecord(who.data) ? who.data : {};
      if (data.workspaceId === null) return { ok: false, status: 400, data: { error: { code: "NO_WORKSPACE", message: "No active brand. Set one with: exodus brand use <slug>" } } };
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

/** Match the server's trimmed redo inputs without including the member's words in the URL or command. */
export function stepCheck(input: StepInput): string {
  if (!input.step) return "next";
  const fields = [input.step, input.version, input.note?.trim(), input.more?.person.trim(), input.more?.look];
  return `redo-${createHash("sha256").update(JSON.stringify(fields)).digest("hex")}`;
}

/** Missing setup also has status zero. A server refusal (including NO_WORKER at 503) is a real answer. */
async function attempt(send: () => Promise<Reply>): Promise<Reply | null> {
  try {
    const res = await send();
    const error = isRecord(res.data) ? res.data.error : undefined;
    if (res.status === 0 && typeof error === "string" && error.startsWith("Could not reach ")) return null;
    if ([408, 502, 503, 504].includes(res.status) && !isRecord(error)) return null;
    // The client tags a non-JSON body with httpStatus, even if the gateway sent success headers.
    if (res.ok && isRecord(res.data) && res.data.httpStatus === res.status) return null;
    return res;
  } catch (error) {
    // fetch can resolve and then lose the connection while reading the body.
    if (error instanceof Error && (["AbortError", "TimeoutError"].includes(error.name) || /^(fetch failed|terminated)$/.test(error.message))) return null;
    throw error;
  }
}

export function swipeWait(deps: Deps, target: Target) {
  const until = deps.now() + WAIT_MS;
  const remaining = (deadline = until) => Math.max(0, deadline - deps.now());
  const pause = (ms: number, deadline = until) => deps.sleep(Math.min(ms, remaining(deadline)));
  const signal = (deadline = until) => AbortSignal.timeout(Math.max(1, Math.min(60_000, remaining(deadline))));
  const command = (known?: string, wait = true) => {
    const swipe = known ?? target.swipeId;
    const { brand } = deps;
    const words = [COMMAND, "status"];
    if (swipe) words.push(flagWord("swipe", swipe));
    if (wait) words.push("--wait");
    if (wait && !known && target.check) {
      if (target.requestId) words.push(flagWord("request", target.requestId));
      words.push(flagWord("check", target.check));
      if (target.at) words.push(flagWord("at", target.at));
    }
    if (pinned(brand)) words.push(flagWord("brand", brand.activeBrandOverride), flagWord("workspace", brand.expectedWorkspaceId));
    return words.join(" ");
  };
  let printed = false;
  function hint(swipeId?: string) {
    if (printed) return;
    console.error(`If this command times out, go on with: ${command(swipeId)}`);
    printed = true;
  }

  /** Only the first miss in a row prints. Keep progress off the single JSON line on stdout. */
  async function read(path: string, mode: "status" | "poll" | "check" = "status", late?: LateChecks): Promise<Reply | null> {
    const deadline = late?.deadline ?? until;
    let delay = POLL_MS;
    while (remaining(deadline)) {
      const limit = signal(deadline);
      const res = await attempt(() => deps.get(path, { signal: limit }));
      if (res) return res;
      if (late && limit.aborted) {
        late.cutOff = true;
        return null;
      }
      if (late) late.negatives = 0;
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

  /** Ordinary status, unsupported checks and mismatched answers prove nothing about this request. */
  async function checkOnce(late?: LateChecks, snapshot = false): Promise<CheckResult> {
    const { check, swipeId, requestId } = target;
    if (!check) return null;
    const params = new URLSearchParams();
    if (swipeId) params.set("swipeId", swipeId);
    if (requestId) params.set("requestId", requestId);
    params.set("check", check);
    if (snapshot && target.step) params.set("step", target.step);
    if (snapshot) params.set("snapshot", "1");
    const path = `${MEGA_SWIPE_PATH}?${params}`;
    const res = snapshot ? await attempt(() => deps.get(path, { signal: signal() })) : await read(path, "check", late);
    if (!res || !isRecord(res.data)) return null;
    const data = res.data;
    if (!res.ok) {
      const code = isRecord(data.error) && data.error.code;
      if (snapshot && res.status === 503 && code) return res;
      // Older servers reject the check itself with BAD_REQUEST. A member refusal still needs its own remedy.
      const refusal = typeof code === "string" && code !== "BAD_REQUEST" && res.status >= 400 && res.status < 500;
      return refusal || [0, 401, 403, 429].includes(res.status) ? res : null;
    }
    if (data.checked !== `${check}:${swipeId ?? ""}:${requestId ?? ""}`) return null;
    if (!snapshot && data.run === null && Object.keys(data).length === 2) return "absent";
    if (!isRecord(data.view) || !validId(data.view.swipeId) || (swipeId && data.view.swipeId !== swipeId)) return null;
    if (snapshot && data.run === null) {
      if (typeof data.view.at !== "string" || !data.view.at.trim()) return null;
      target.at = data.view.at;
      target.swipeId = data.view.swipeId;
      return "absent";
    }
    if (check === "start") return isRecord(data.quote) && data.quote.id ? res : null;
    if (check === "film") return isRecord(data.view.film) && Array.isArray(data.say) ? res : null;
    return isRecord(data.run) && ["running", "done", "failed"].includes(String(data.run.state)) ? res : null;
  }

  /** The original may still be arriving. Give it up to a minute after the first matching negative. */
  async function check(): Promise<CheckResult> {
    const first = await checkOnce();
    if (first !== "absent") return first;
    if (!pinned(deps.brand) || (target.check === "film" && !target.swipeId)) return null;
    const since = deps.now();
    const deadline = Math.min(until, since + LATE_START_MS);
    // Measure from the first negative so time spent reading counts towards the wait.
    const late: LateChecks = { deadline, negatives: 1 };
    for (const offset of [6_000, 18_000, 33_000, 51_000]) {
      const delay = since + offset - deps.now();
      if (delay > 0) await pause(delay, deadline);
      const found = await checkOnce(late);
      // Only our own deadline can stand in for the final read. Other failures reset the count.
      if (late.cutOff && late.negatives >= 3) return "absent";
      if (found !== "absent") return found;
      late.negatives++;
    }
    return "absent";
  }

  /** Send once. From here on only the agent can choose to start anything new. */
  async function start(path: string, body: object): Promise<CheckResult> {
    // A printed request must never acquire today's point. Even a fresh command can only use its first read.
    if (target.fresh) {
      const before = await checkOnce(undefined, true);
      if (before === null) {
        // A step may have finished during the outage. Retry the read to locate the swipe, then only show status.
        await pause(POLL_MS);
        const retry = remaining() ? await checkOnce(undefined, true) : null;
        if (retry && retry !== "absent" && (retry.ok || [0, 401, 403, 429].includes(retry.status))) return retry;
        target.check = undefined;
        const query = target.swipeId ? `?swipeId=${encodeURIComponent(target.swipeId)}` : "";
        const status = await read(`${MEGA_SWIPE_PATH}${query}`);
        if (!status?.ok) return status;
        const view = isRecord(status.data) && status.data.view;
        if (!isRecord(view) || !validId(view.swipeId) || (target.swipeId && target.swipeId !== view.swipeId)) return null;
        return status;
      }
      if (before !== "absent") return before;
      body = { ...body, swipeId: target.swipeId, at: target.at };
    }
    if (target.check === "start") {
      const fault = await deps.pinBrand?.();
      if (fault) return fault;
      hint();
    }
    const first = await attempt(() => deps.post(path, body, { signal: signal() }));
    if (first) return first;
    console.error("Connection lost. I'll check whether Exodus took the request.");
    hint();
    await pause(POLL_MS * 2);
    return check();
  }

  async function poll<T extends { view: { swipeId: string } }>(first: T, path: string, active: (answer: T) => boolean): Promise<T | { fault: Reply }> {
    let now = first;
    while (active(now) && remaining()) {
      hint(first.view.swipeId);
      await pause(POLL_MS);
      const res = await read(path, "poll");
      if (!res) break;
      if (!res.ok) return { fault: res };
      now = res.data as T;
    }
    return now;
  }

  return { read, start, check, poll, command, notStarted: () => notStarted(target, command(target.swipeId, false)) };
}

/** A late original and a manual retry must be one request. Redos and film presses stay read-only. */
function notStarted({ check, requestId, swipeId, at }: Target, status: string) {
  const missing = requestId ? `Exodus has no record of request ${requestId}.` : "The draft didn't open.";
  let command = status;
  let how = "Check the swipe before deciding what to do next.";
  if (check === "start" && swipeId) {
    how = "To go ahead, open the same draft.";
    command = `${COMMAND} start ${flagWord("draft", swipeId)}`;
  } else if (requestId && (check === "start" || (check === "next" && at))) {
    const request = flagWord("request", requestId);
    how = check === "start" ? `To go ahead, add ${request} to the original free start. Use the swipe ID it returns.`
      : "To go ahead, use the intended swipe ID.";
    const point = flagWord("at", check === "start" ? "0" : at!);
    command = `${COMMAND} next ${swipeId ? flagWord("swipe", swipeId) : "--swipe <id>"} ${point} ${request}`;
  }
  const error = `${missing} Nothing was started or paid. ${how}`;
  return { lines: [error, command], facts: { error, command } };
}

/** No confirmed view yet. Do not claim that a start succeeded, or suggest sending it again. */
export function unconfirmed(command: string) {
  return {
    lines: ["I couldn't confirm the status. Any step in progress goes on. Don't start it again.", `Go on with: ${command}`],
    facts: { working: true, command },
  };
}
