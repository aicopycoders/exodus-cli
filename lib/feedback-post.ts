/**
 * The one sender of `POST /api/v2/feedback` (feedback, PR 2), for notes and problem reports.
 *
 * It never throws, holds a hard time cap, and reads only the closed parts of the answer. A server without the route
 * (an older one) answers 404: that is `no_route`, so the caller can say one plain line and go on.
 */
import { resolveActiveBrand } from "./layout.js";
import { scrubCliText } from "./crash-scrub.js";
import { CLI_TELEMETRY_OFF_HEADER } from "./telemetry.js";
import { getTelemetryOptOutReason } from "./telemetry-opt-out.js";
import { getVersion } from "./version.js";

export const FEEDBACK_PATH = "/api/v2/feedback";

export interface FeedbackCredentials {
  apiUrl: string;
  apiKey: string;
}

export type FeedbackPostResult =
  | { ok: true; status: number; id?: string }
  | { ok: false; reason: "no_route" | "rate_limited" | "rejected" | "timeout" | "network"; status?: number; message?: string };

export interface PostFeedbackOptions {
  fetchFn?: typeof fetch;
  timeoutMs: number;
  version?: string;
  /** Tests only: the brand header, in place of the folder's active brand. */
  activeBrand?: string | null;
  /** A shared cap: the waiting reports of one run end together when it fires. */
  signal?: AbortSignal;
  /** Background sends: the timer does not keep the process open by itself. */
  unrefTimer?: boolean;
  /** The folder whose `exodus telemetry` setting counts. Default: found from the working folder. */
  root?: string;
  env?: Record<string, string | undefined>;
}

/**
 * `X-Exodus-Cli-Telemetry: off` when CLI telemetry is off, on every send: the server then drops any report (its second
 * lock behind the CLI's own switch) and still saves a note, which the member sent by hand.
 */
function telemetryHeader(opts: PostFeedbackOptions): Record<string, string> {
  let off: boolean;
  try {
    off = getTelemetryOptOutReason({ env: opts.env, ...(opts.root ? { root: opts.root } : {}) }) !== null;
  } catch {
    off = true;
  }
  return off ? { [CLI_TELEMETRY_OFF_HEADER]: "off" } : {};
}

function activeBrandHeader(opts: PostFeedbackOptions): Record<string, string> {
  let slug: string | null | undefined = opts.activeBrand;
  if (slug === undefined) {
    try {
      slug = resolveActiveBrand().slug;
    } catch {
      slug = null;
    }
  }
  return slug ? { "X-Active-Brand": slug } : {};
}

/** The server's own short reason, scrubbed and on one line, or undefined. */
function serverMessage(data: unknown): string | undefined {
  if (!data || typeof data !== "object") return undefined;
  const error = (data as { error?: unknown }).error;
  const raw = typeof error === "string"
    ? error
    : error && typeof error === "object" && typeof (error as { message?: unknown }).message === "string"
      ? (error as { message: string }).message
      : undefined;
  if (!raw) return undefined;
  const line = scrubCliText(raw).replace(/\s+/g, " ").trim().slice(0, 200);
  return line || undefined;
}

export async function postFeedback(
  creds: FeedbackCredentials,
  body: Record<string, unknown>,
  opts: PostFeedbackOptions,
): Promise<FeedbackPostResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs);
  if (opts.unrefTimer) timer.unref?.();
  const stop = () => controller.abort();
  if (opts.signal?.aborted) controller.abort();
  else opts.signal?.addEventListener("abort", stop, { once: true });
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
    const data: unknown = await res.json().catch(() => null);
    if (res.status === 201 || res.status === 202 || res.status === 204) {
      const id = data && typeof (data as { id?: unknown }).id === "string" ? (data as { id: string }).id : undefined;
      return { ok: true, status: res.status, ...(id ? { id } : {}) };
    }
    if (res.status === 404) return { ok: false, reason: "no_route", status: 404 };
    const message = serverMessage(data);
    return {
      ok: false,
      reason: res.status === 429 ? "rate_limited" : "rejected",
      status: res.status,
      ...(message ? { message } : {}),
    };
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    return { ok: false, reason: name === "AbortError" || name === "TimeoutError" ? "timeout" : "network" };
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", stop);
  }
}
