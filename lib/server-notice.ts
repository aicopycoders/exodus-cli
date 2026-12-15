import fs from "node:fs";
import path from "node:path";
import { describeServer } from "./backend-hint.js";
import { findParentRoot, readStateFile } from "./layout.js";

/**
 * N6 (Dani's member test, Dec 13): the CLI follows any EXODUS_API_URL in the folder's .env. A pasted .env line sent
 * every call to another server and nothing said so. Before the first server call of a run, the CLI says in one plain
 * line on stderr which server it talks to when that is not the live one, or when it changed since the last call from
 * this folder. Only the `exodus` command turns this on (`enableServerNotice`), so unit tests that call the client
 * directly print nothing and write no state file. stdout (and so `--json`) is never touched.
 */

const LIVE_HOST = "accomplished-tapir-106.convex.site";

let enabled = false;
let readOnly = false;
let said = false;

/** Turned on by bin/exodus.ts for a real run. */
export function enableServerNotice(options?: { readOnly: boolean }): void {
  readOnly = options?.readOnly ?? false;
  enabled = true;
}

/** Tests only: start again as a fresh run. */
export function resetServerNoticeForTest(): void {
  enabled = false;
  readOnly = false;
  said = false;
}

function hostOf(apiUrl: string): string {
  try {
    return new URL(apiUrl).host;
  } catch {
    return apiUrl;
  }
}

/** The server by name, with its host when it has no plain name. */
export function serverName(apiUrl: string): string {
  const named = describeServer(apiUrl);
  return named === "custom Exodus server" ? `another Exodus server (${hostOf(apiUrl)})` : named;
}

/** The one line to say, or null. `lastHost` is the server host of this folder's last call, if any. */
export function serverNoticeLine(apiUrl: string, lastHost: string | undefined): string | null {
  const host = hostOf(apiUrl);
  const isLive = host === LIVE_HOST || host === LIVE_HOST.replace(/\.site$/, ".cloud");
  if (lastHost && lastHost !== host) {
    return `Note: this folder now talks to ${serverName(apiUrl)}. Last time it was ${serverName(`https://${lastHost}`)}. The server comes from EXODUS_API_URL in your .env.`;
  }
  if (!isLive) return `Server: ${serverName(apiUrl)}.`;
  return null;
}

/** Says the line once a run (stderr), and keeps the server host in `.exodus/state.json` as `lastServerHost`. */
export function noteServer(apiUrl: string, write: (line: string) => void = (line) => console.error(line)): void {
  if (!enabled || said || !apiUrl) return;
  said = true;
  const root = findParentRoot();
  let lastHost: string | undefined;
  try {
    const last: unknown = readStateFile(root).lastServerHost;
    lastHost = typeof last === "string" && last ? last : undefined;
  } catch {
    lastHost = undefined;
  }
  const line = serverNoticeLine(apiUrl, lastHost);
  if (readOnly) {
    if (line) write(lastHost && lastHost !== hostOf(apiUrl)
      ? "This folder now talks to a different Exodus server."
      : "This folder uses a custom or development Exodus server.");
    return;
  }
  if (line) write(line);
  const host = hostOf(apiUrl);
  if (host === lastHost) return;
  // Keep the state file as it is and only add our field; write it only where the folder already has `.exodus/`.
  const stateDir = path.join(root, ".exodus");
  if (!fs.existsSync(stateDir)) return;
  try {
    const statePath = path.join(stateDir, "state.json");
    const current = fs.existsSync(statePath) ? (JSON.parse(fs.readFileSync(statePath, "utf-8")) as unknown) : {};
    if (current === null || typeof current !== "object" || Array.isArray(current)) return;
    fs.writeFileSync(statePath, JSON.stringify({ ...current, lastServerHost: host }, null, 2) + "\n", "utf-8");
  } catch {
    // A state file we cannot read or write never stops the command.
  }
}
