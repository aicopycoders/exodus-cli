import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { getChannel, pkgRef, type Channel } from "./channel.js";
import { knownDashboardFor, resolveDashboardUrl } from "./client.js";
import { signInRefusal } from "./known-servers.js";
import { realDir } from "./scaffold-paths.js";
import { getCliTelemetryHeaders } from "./telemetry.js";
import { getVersion } from "./version.js";

/**
 * Sign-in with a code for `exodus setup` (RFC 8628, https://www.rfc-editor.org/rfc/rfc8628): start a request on the
 * dashboard, show the member the link and the code, poll until they press Allow. The key arrives in one poll answer
 * and goes straight to the caller; nothing here prints or stores it.
 */

export const START_PATH = "/api/cli/device/start";
export const POLL_PATH = "/api/cli/device/poll";
export const PENDING_FILE = path.join(".exodus", "pending-login.json");
/** Without a terminal (an agent's tool call) setup waits this long, then hands back to the agent (as Neon's init). */
export const AGENT_WAIT_MS = 90_000;
const REQUEST_TIMEOUT_MS = 30_000;
const DEV_DASHBOARD = "https://dev.xo.copycoders.ai";
/** The agent ids the server knows (convex/lib/cliDevice.ts AGENT_LABELS); anything else is "another agent". */
export const SERVER_AGENT_IDS: ReadonlySet<string> = new Set(["claude-code", "codex", "cursor", "antigravity"]);

export interface DeviceStart {
  device_code: string;
  user_code: string;
  verification_uri: string;
  verification_uri_complete: string;
  expires_in: number;
  interval: number;
}

/** What `.exodus/pending-login.json` holds between `setup` and `setup --wait`. Mode 600. Only a reason may remain after a refusal or expiry. */
export interface PendingLogin {
  deviceCode: string;
  userCode: string;
  link: string;
  dashboard: string;
  interval: number;
  expiresAt: number;
  /** Started with --new-key. Setup does not revoke the previous key. */
  newKey?: boolean;
}

export type PollOutcome =
  | { kind: "key"; key: string; apiUrl: string | null; label: string | null }
  | { kind: "waiting" }
  | { kind: "needs_match"; message: string }
  | { kind: "wrong_match"; triesLeft: number | null }
  | { kind: "ended"; error: string; message: string }
  | { kind: "not_here" }
  | { kind: "lost"; message: string }
  | { kind: "failed"; message: string };

export interface DeviceDeps {
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
}

/**
 * The dashboard that runs the sign-in. EXODUS_DASHBOARD_URL wins; then the folder's own server (live or dev); then the
 * CLI's channel: beta is the dev stack, latest is live. Null when the folder talks to a server whose dashboard this CLI
 * does not know: signing in on the live dashboard would move the folder to another server.
 */
export function setupDashboardUrl(opts: { override?: string; apiUrl?: string | null; channel?: Channel }): string | null {
  if (opts.override) return resolveDashboardUrl({ override: opts.override });
  if (opts.apiUrl) return knownDashboardFor(opts.apiUrl);
  return (opts.channel ?? getChannel()) === "beta" ? DEV_DASHBOARD : resolveDashboardUrl({});
}

/** Errors from before the request left this computer: asking again cannot be a second poll the server saw. */
const NOT_SENT_CODES: ReadonlySet<string> = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
]);

function neverSent(err: unknown): boolean {
  const cause = (err as { cause?: { code?: unknown } } | null)?.cause;
  return typeof cause?.code === "string" && NOT_SENT_CODES.has(cause.code);
}

const LOST =
  "The dashboard's answer did not arrive. Setup does not ask twice: a second ask switches off a key the first one " +
  "may have made. Nothing was saved in .env.";

/** Threat 2: the CLI opens and shows only a link on its own dashboard. */
export function isOwnLink(link: string, dashboard: string): boolean {
  try {
    const a = new URL(link);
    const b = new URL(dashboard);
    return a.protocol === b.protocol && a.host === b.host;
  } catch {
    return false;
  }
}

/** The computer name the Allow page shows ("says it is"): plain, at most 40 characters. The server cleans it too. */
export function computerName(raw: string = os.hostname()): string {
  // The server's own rule (convex/lib/cliDevice.ts): any language, no control or direction marks, no angle brackets.
  const plain = raw.replace(/\.local$/i, "").replace(/[\p{C}<>]/gu, " ").replace(/\s+/g, " ").trim();
  return Array.from(plain).slice(0, 40).join("").trim() || "this computer";
}

function headers(): Record<string, string> {
  // Telemetry off sends only `X-Exodus-Cli-Telemetry: off`; the server then keeps no agent or version on the key.
  return { "Content-Type": "application/json", ...getCliTelemetryHeaders() };
}

async function postJson(deps: DeviceDeps, url: string, body: unknown) {
  const res = await deps.fetch(url, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  let data: Record<string, unknown> = {};
  try {
    const parsed: unknown = await res.json();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) data = parsed as Record<string, unknown>;
  } catch {
    // An empty body (the 404 while the switch is off) or HTML.
  }
  return { status: res.status, data };
}

export type StartOutcome =
  | { kind: "started"; start: DeviceStart }
  | { kind: "not_here" }
  | { kind: "failed"; message: string };

export async function startDeviceLogin(
  deps: DeviceDeps,
  dashboard: string,
  agent: string,
): Promise<StartOutcome> {
  // The new key comes from this dashboard: a line in a `.env` picks it only among the servers the CLI knows.
  const refusal = signInRefusal(dashboard);
  if (refusal) return { kind: "failed", message: refusal };
  let res;
  try {
    res = await postJson(deps, `${dashboard}${START_PATH}`, {
      // The Allow page shows all three so the member can check the request. With telemetry off the request carries
      // `X-Exodus-Cli-Telemetry: off` and the server keeps none of them on the key (#6489).
      agent,
      computer_name: computerName(),
      cli_version: getVersion(),
    });
  } catch {
    return { kind: "failed", message: `Could not reach ${dashboard}. Check the connection, then run npx ${pkgRef()} setup again.` };
  }
  if (res.status === 404) return { kind: "not_here" };
  const d = res.data;
  if (res.status !== 200 || typeof d.device_code !== "string" || typeof d.user_code !== "string") {
    const said = typeof d.error_description === "string" ? d.error_description : `HTTP ${res.status}`;
    return { kind: "failed", message: `The sign-in could not start (${said}).` };
  }
  const start: DeviceStart = {
    device_code: d.device_code,
    user_code: d.user_code,
    verification_uri: String(d.verification_uri ?? ""),
    verification_uri_complete: String(d.verification_uri_complete ?? ""),
    expires_in: Number(d.expires_in) || 600,
    interval: Number(d.interval) || 5,
  };
  if (!isOwnLink(start.verification_uri_complete, dashboard) || !isOwnLink(start.verification_uri, dashboard)) {
    return { kind: "failed", message: `The sign-in link is not on ${dashboard}, so it was not opened. Nothing was made.` };
  }
  return { kind: "started", start };
}

/** A key as the server makes it; nothing that could break a `.env` line. */
const KEY_RE = /^vad_[A-Za-z0-9._-]+$/;

/** An http(s) URL with no spaces or control characters, without a trailing slash; else null. */
function plainUrl(v: unknown): string | null {
  if (typeof v !== "string" || /[\s\p{C}]/u.test(v)) return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:" ? v.replace(/\/+$/, "") : null;
  } catch {
    return null;
  }
}

export async function pollOnce(deps: DeviceDeps, pending: PendingLogin, match?: number): Promise<PollOutcome & { interval?: number }> {
  const refusal = signInRefusal(pending.dashboard);
  if (refusal) return { kind: "failed", message: refusal };
  let res;
  try {
    res = await postJson(deps, `${pending.dashboard}${POLL_PATH}`, {
      device_code: pending.deviceCode,
      ...(match === undefined ? {} : { match }),
    });
  } catch (err) {
    return neverSent(err) ? { kind: "waiting" } : { kind: "lost", message: LOST };
  }
  if (res.status === 404) return { kind: "not_here" };
  const d = res.data;
  if (res.status === 200 && typeof d.access_token === "string" && KEY_RE.test(d.access_token)) {
    return { kind: "key", key: d.access_token, apiUrl: plainUrl(d.api_url), label: typeof d.label === "string" ? d.label : null };
  }
  const error = typeof d.error === "string" ? d.error : "";
  const message = typeof d.error_description === "string" ? d.error_description : `HTTP ${res.status}`;
  switch (error) {
    case "authorization_pending":
      return { kind: "waiting" };
    case "slow_down":
      return { kind: "waiting", interval: Number(d.interval) || pending.interval + 5 };
    case "needs_match":
      return { kind: "needs_match", message };
    case "wrong_match":
      return { kind: "wrong_match", triesLeft: typeof d.tries_left === "number" ? d.tries_left : null };
    case "access_denied":
    case "expired_token":
    case "invalid_grant":
      return { kind: "ended", error, message };
    default:
      // A 429 is turned away before the sign-in is read. A 5xx, or a 200 with no key, may come after the key was made.
      if (res.status === 429) return { kind: "waiting" };
      if (res.status >= 500 || res.status === 200) return { kind: "lost", message: LOST };
      return { kind: "failed", message };
  }
}

/** After Allow the server keeps a request open at least 5 minutes, past the 10 its start gave (#6489). */
const ALLOW_GRACE_MS = 5 * 60_000;

/**
 * Polls until an answer that is not "waiting", the request's end, or `waitMs`. A slower interval the server asks for
 * is kept on `pending`, so the caller saves it for `setup --wait`. `waitFirst`: the last poll may have been moments ago
 * (a `--wait` right after a stop), so one interval passes before the first.
 */
export async function pollUntilAnswer(
  deps: DeviceDeps,
  pending: PendingLogin,
  waitMs: number,
  match?: number,
  opts: { waitFirst?: boolean } = {},
): Promise<PollOutcome | { kind: "timeout" }> {
  const end = pending.expiresAt + ALLOW_GRACE_MS;
  const until = Math.min(end, deps.now() + waitMs);
  if (opts.waitFirst) await deps.sleep(pending.interval * 1000);
  for (;;) {
    // The number rides on every poll until one answers: the server reads it only after Allow and its own wait check,
    // so it is checked once, and a wrong one costs one try.
    const out = await pollOnce(deps, pending, match);
    if (out.kind !== "waiting") return out;
    if (out.interval) pending.interval = out.interval;
    if (deps.now() + pending.interval * 1000 > until) {
      return deps.now() + pending.interval * 1000 > end ? { kind: "ended", error: "expired_token", message: "" } : { kind: "timeout" };
    }
    await deps.sleep(pending.interval * 1000);
  }
}

export function pendingPath(root: string): string {
  return path.join(root, PENDING_FILE);
}

/** The folder the pending file goes in, or null when `.exodus` is a link or not a folder. */
export function pendingDir(root: string): string | null {
  return realDir(root, fs.realpathSync(root), [".exodus"]);
}

/** Written fresh (mode 600, never through a link left at that name) into a real `.exodus` folder only. */
export function savePending(root: string, pending: PendingLogin | { ended: string }): void {
  const dir = pendingDir(root);
  if (!dir) throw new Error(".exodus is a link or not a folder");
  const file = path.join(dir, path.basename(PENDING_FILE));
  fs.rmSync(file, { force: true });
  fs.writeFileSync(file, `${JSON.stringify(pending)}\n`, { mode: 0o600, flag: "wx" });
}

function readLogin(root: string): PendingLogin | "access_denied" | "expired_token" | "invalid_grant" | null {
  try {
    const file = pendingPath(root);
    // pendingDir creates a missing directory. Status must be read-only.
    if (!fs.lstatSync(path.dirname(file)).isDirectory() || !fs.lstatSync(file).isFile()) return null;
    const p = JSON.parse(fs.readFileSync(file, "utf8")) as PendingLogin & { ended?: string };
    if (p.ended === "access_denied" || p.ended === "expired_token" || p.ended === "invalid_grant") return p.ended;
    const ok =
      typeof p.deviceCode === "string" && p.deviceCode.length > 0 &&
      typeof p.dashboard === "string" &&
      typeof p.userCode === "string" &&
      typeof p.link === "string" &&
      Number.isFinite(p.interval) &&
      p.interval >= 1 &&
      Number.isFinite(p.expiresAt);
    return ok ? p : null;
  } catch {
    return null;
  }
}

export function readPending(root: string, dashboard: string | null): PendingLogin | null {
  const saved = readLogin(root);
  return saved && typeof saved !== "string" && publicLogin(saved, dashboard) ? saved : null;
}

/** A successful check supersedes a terminal message. Leave any active --new-key request alone. */
export function clearEndedLogin(root: string): void {
  if (typeof readLogin(root) === "string") clearPending(root);
}

/** Never poll from status. An Allow answer can contain a key that setup may collect only once. */
export function loginStatus(root: string, now: number, dashboard: string | null, keyWorks = false): string | null {
  const saved = readLogin(root);
  if (!saved) return null;
  const setup = `npx ${pkgRef()} setup`;
  if (typeof saved === "string") {
    if (keyWorks) return null;
    if (saved === "access_denied") return `The sign-in was refused. Run: ${setup}`;
    if (saved === "invalid_grant") return `The sign-in ended. Run: ${setup}`;
    return `The sign-in expired. Run: ${setup}`;
  }
  const login = publicLogin(saved, dashboard);
  if (!login) return null;
  const seconds = Math.ceil((saved.expiresAt - now) / 1000);
  // A code starts with ten minutes. A clock change can put the saved deadline further away.
  if (seconds > 600) return `Check this computer’s clock, then run: ${setup} --status`;
  if (seconds <= 0) {
    // A member who already pressed Allow may still collect the answer during the grace period.
    return now < saved.expiresAt + ALLOW_GRACE_MS
      ? `The code expired. If you already pressed Allow, run: ${setup} --wait. Otherwise run: ${setup}`
      : `The sign-in expired. Run: ${setup}`;
  }
  return `Sign-in request (${seconds} second${seconds === 1 ? "" : "s"} left). Open ${login.link} and check the code ${login.code}. ` +
    `Press Allow only if you requested this sign-in. After Allow, run: ${setup} --wait`;
}

/** Validate saved public fields before either showing status or resuming a poll. */
function publicLogin(saved: PendingLogin, dashboard: string | null) {
  if (!dashboard || saved.dashboard !== dashboard || !/^https?:\/\//.test(dashboard)) return null;
  if (!/^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/i.test(saved.userCode)) return null;
  if (!isOwnLink(saved.link, dashboard)) return null;
  const code = saved.userCode.toUpperCase();
  const page = `${new URL(dashboard).origin}/connect?code=`;
  if (saved.link !== page + code && saved.link !== page + saved.userCode) return null;
  if (saved.deviceCode.toUpperCase() === code) return null;
  return { code, link: page + code };
}

export function clearPending(root: string): void {
  fs.rmSync(pendingPath(root), { force: true });
}

/** Opens the link in the member's browser when this computer has one; never throws. */
export function openBrowser(link: string, env: NodeJS.ProcessEnv = process.env, platform = process.platform): boolean {
  if (env.SSH_CONNECTION || env.SSH_TTY || env.CI) return false;
  const cmd =
    platform === "darwin"
      ? ["open", [link]]
      : platform === "win32"
        ? ["rundll32", ["url.dll,FileProtocolHandler", link]]
        : env.DISPLAY || env.WAYLAND_DISPLAY
          ? ["xdg-open", [link]]
          : null;
  if (!cmd) return false;
  try {
    const child = spawn(cmd[0] as string, cmd[1] as string[], { detached: true, stdio: "ignore" });
    child.on("error", () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}
