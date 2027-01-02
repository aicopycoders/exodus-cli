/**
 * Safe CLI telemetry headers and follow-up/poll marker (COP-808, PR 4).
 *
 * Emits only:
 * - `X-Exodus-Cli-Version`: package version from `exodus/package.json`
 * - `X-Exodus-Cli-Command`: bare top-level command name (never flags, args, or briefs)
 * - `X-Exodus-Agent`: the agent that runs the CLI (`claude-code`, `codex`, `cursor`, `antigravity`), when known: set by
 *   `exodus setup --agent`, or EXODUS_AGENT. The key's Ready fields show it (agent setup, PR 2 and 5).
 * - `X-Exodus-Cli-Poll`: `"1"` on every request after the first request of a
 *   CLI process so the server records one event per command run (plus any
 *   4xx/5xx failure). The first request of a process is never marked, even
 *   inside a poll scope (so `exodus video job get <id> --wait` records 1 event).
 *
 * With CLI telemetry off (`exodus telemetry off`, EXODUS_NO_TELEMETRY, DO_NOT_TRACK, --no-telemetry) every request
 * carries only `X-Exodus-Cli-Telemetry: off`, and the server records no CLI request event for it.
 */

import { AsyncLocalStorage } from "node:async_hooks";
import { EXODUS_HOSTS } from "./known-servers.js";
import { getTelemetryOptOutReason } from "./telemetry-opt-out.js";
import { getVersion } from "./version.js";

export const CLI_TELEMETRY_OFF_HEADER = "X-Exodus-Cli-Telemetry";

const SAFE_CLI_COMMAND_RE = /^[a-z][a-z0-9-]{0,31}$/;

const pollScopeStorage = new AsyncLocalStorage<boolean>();

let activeCliCommand: string | null = null;
let cliAgent: string | null = null;
const SAFE_AGENT_RE = /^[a-z][a-z-]{1,23}$/;
let cachedVersion: string | null = null;
let hasBuiltFirstRequest = false;
let cachedOptOut: string | null | undefined;

/** Read once per process; a setting that cannot be read counts as off. */
export function telemetryOptOut(): string | null {
  if (cachedOptOut === undefined) {
    try {
      cachedOptOut = getTelemetryOptOutReason();
    } catch {
      cachedOptOut = "unreadable telemetry setting";
    }
  }
  return cachedOptOut;
}

function readCliVersion(): string {
  if (cachedVersion === null) {
    cachedVersion = getVersion();
  }
  return cachedVersion;
}

/**
 * Sets the active top-level CLI command name for outgoing requests. Rejects
 * anything that is not a bare lowercase command token (no flags, spaces, or
 * briefs can ever enter `X-Exodus-Cli-Command`).
 */
export function setActiveCliCommand(command: string | null): void {
  if (typeof command === "string" && SAFE_CLI_COMMAND_RE.test(command)) {
    activeCliCommand = command;
  } else {
    activeCliCommand = null;
  }
}

/** The agent that runs this CLI, for `X-Exodus-Agent`. Only a bare lowercase id ever enters the header. */
export function setCliAgent(agent: string | null): void {
  cliAgent = typeof agent === "string" && SAFE_AGENT_RE.test(agent) ? agent : null;
}

function currentAgent(): string | null {
  if (cliAgent) return cliAgent;
  const fromEnv = process.env.EXODUS_AGENT?.trim().toLowerCase();
  return fromEnv && SAFE_AGENT_RE.test(fromEnv) ? fromEnv : null;
}

export function getActiveCliCommand(): string | null {
  return activeCliCommand;
}

/** Resets per-process telemetry state between unit tests. */
export function resetCliTelemetryForTest(): void {
  activeCliCommand = null;
  cliAgent = null;
  hasBuiltFirstRequest = false;
  cachedOptOut = undefined;
}

/** Marks follow-up HTTP requests made inside `fn` as poll-loop ticks. */
export function runInCliPollScope<T>(fn: () => Promise<T>): Promise<T> {
  return pollScopeStorage.run(true, fn);
}

export function isInCliPollScope(): boolean {
  return pollScopeStorage.getStore() === true;
}

/**
 * Builds safe telemetry headers for one outgoing CLI HTTP request.
 * Flips `hasBuiltFirstRequest` synchronously so two requests started together
 * produce exactly one unmarked request and one marked follow-up.
 */
export function getCliTelemetryHeaders(poll?: boolean): Record<string, string> {
  const isFirstRequest = !hasBuiltFirstRequest;
  hasBuiltFirstRequest = true;
  void poll;
  if (telemetryOptOut() !== null) return { [CLI_TELEMETRY_OFF_HEADER]: "off" };

  const headers: Record<string, string> = {
    "X-Exodus-Cli-Version": readCliVersion(),
  };
  if (activeCliCommand) {
    headers["X-Exodus-Cli-Command"] = activeCliCommand;
  }
  const agent = currentAgent();
  if (agent) headers["X-Exodus-Agent"] = agent;
  if (!isFirstRequest) {
    headers["X-Exodus-Cli-Poll"] = "1";
  }
  return headers;
}
export const videoRun = new AsyncLocalStorage<{ invocation: string; flow?: string; sheet: string }>();
export function fetchForCommand(url: string, init: RequestInit & { headers: Record<string, string> }) {
  const run = videoRun.getStore();
  if (!run || !url.startsWith("https://") || !EXODUS_HOSTS.has(new URL(url).host)) return fetch(url, init);
  init.headers["X-Exodus-Invocation"] = run.invocation;
  if (run.flow) init.headers["X-Exodus-Flow"] = run.flow;
  return fetch(url, init);
}
