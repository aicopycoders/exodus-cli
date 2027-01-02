import path from "node:path";

/**
 * Where this CLI sends a member's key. A request that carries the key goes to an address when one of these holds:
 *   - it is this computer (localhost, 127.0.0.1, [::1]; any port, http too);
 *   - the member names the host in EXODUS_ALLOW_SERVER, in the shell (a full http:// address allows plain http);
 *   - it is https and either an Exodus back end or dashboard (exact host), or the address and the key come from the
 *     same place: one `.env`, or both from the shell. Whoever wrote that place holds the key and chose the server.
 * Any other computer gets the key over https only.
 * Every sender of the key asks `serverRefusal` first, so an address from one place never takes a key from another.
 */

const LIVE_BACKEND = "accomplished-tapir-106";
const DEV_BACKEND = "good-cod-360";
const LIVE_DASHBOARD = "https://xo.copycoders.ai";
const DEV_DASHBOARD = "https://dev.xo.copycoders.ai";

/**
 * Hosts the member allows on purpose, separated by commas or spaces: `my-stack.convex.site` (https), or a full address
 * for plain http (`http://192.168.1.20:3000`). Read from the shell only: lib/load-env.ts never takes it from a `.env`.
 */
export const ALLOW_SERVER_ENV = "EXODUS_ALLOW_SERVER";

export const API_URL_NAMES = ["EXODUS_API_URL", "CONVEX_SITE_URL"] as const;
export const API_KEY_NAMES = ["EXODUS_API_KEY", "VAD_API_KEY"] as const;

/** The source of a value that was set in the shell. Any other source is the full path of a `.env`. */
export const FROM_SHELL = "shell";

/** The source name of a `.env` file. */
export function fileSource(envPath: string): string {
  return path.resolve(envPath);
}

const copiedFromFile = new Map<string, { value: string; file: string }>();

/** lib/load-env.ts tells here each value it copies from a `.env` into the environment. */
export function noteCopiedFromFile(name: string, value: string, envPath: string): void {
  copiedFromFile.set(name, { value, file: fileSource(envPath) });
}

export function forgetCopiedFromFileForTest(): void {
  copiedFromFile.clear();
}

/**
 * The environment without the values copied in from a `.env`: for a child CLI in the same folder, which loads that
 * file itself and so knows the source of each value too.
 */
export function envForChildCli(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const [name, copied] of copiedFromFile) {
    if (env[name] === copied.value) delete env[name];
  }
  return env;
}

/**
 * The `.env` this value of the variable was copied from, or null. The name matches in any letter case: on Windows the
 * environment reads a `.env` line `exodus_api_url=…` as EXODUS_API_URL.
 */
function copiedFile(name: string, value: string): string | null {
  const wanted = name.toUpperCase();
  for (const [copiedName, copied] of copiedFromFile) {
    if (copied.value === value && copiedName.toUpperCase() === wanted) return copied.file;
  }
  return null;
}

/** The first of these variables that is set, with its source: the `.env` it was copied from, or the shell. */
export function envSetting(
  names: readonly string[],
  env: Record<string, string | undefined> = process.env,
): { value: string; source: string } {
  for (const name of names) {
    const value = env[name];
    if (value === undefined) continue;
    return { value, source: copiedFile(name, value) ?? FROM_SHELL };
  }
  return { value: "", source: FROM_SHELL };
}

const backendHosts = (deployment: string): string[] => [`${deployment}.convex.site`, `${deployment}.convex.cloud`];
const LIVE_BACKEND_HOSTS = backendHosts(LIVE_BACKEND);
const DEV_BACKEND_HOSTS = backendHosts(DEV_BACKEND);
export const EXODUS_HOSTS: ReadonlySet<string> = new Set([
  ...LIVE_BACKEND_HOSTS,
  ...DEV_BACKEND_HOSTS,
  new URL(LIVE_DASHBOARD).host,
  new URL(DEV_DASHBOARD).host,
]);
/** The Genesis API: the live server (a VPS) and its Vercel fallback. Live and dev Exodus share it (docs/ARCHITECTURE.md). */
export const GENESIS_HOSTS: ReadonlySet<string> = new Set(["gas.copycoders.ai", "genesis.copycoders.ai"]);
const THIS_COMPUTER: ReadonlySet<string> = new Set(["localhost", "127.0.0.1", "[::1]"]);

function httpUrl(address: string): URL | null {
  try {
    const url = new URL(address);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

/** The dashboard of the Exodus back end at this address (exact host), or null for any other server. */
export function dashboardOfBackend(apiUrl: string): string | null {
  const url = httpUrl(apiUrl);
  if (url?.protocol !== "https:") return null;
  const host = url.host;
  if (LIVE_BACKEND_HOSTS.includes(host)) return LIVE_DASHBOARD;
  if (DEV_BACKEND_HOSTS.includes(host)) return DEV_DASHBOARD;
  return null;
}

const hasCredentials = (url: URL): boolean => Boolean(url.username || url.password);

function allowedOnPurpose(url: URL, env: Record<string, string | undefined>): boolean {
  for (const entry of (env[ALLOW_SERVER_ENV] ?? "").split(/[\s,]+/)) {
    if (!entry) continue;
    const allowed = httpUrl(entry.includes("://") ? entry : `https://${entry}`);
    if (allowed && !hasCredentials(allowed) && allowed.protocol === url.protocol && allowed.host === url.host) return true;
  }
  return false;
}

/**
 * Why a request that carries the member's key must not go to this address, or null when it may.
 * `sameSource`: the address and the key come from the same place (one `.env`, or both from the shell).
 * `known`: the hosts this key belongs to, which need neither (the Exodus servers unless told otherwise).
 */
export function serverRefusal(
  address: string,
  from: { sameSource: boolean; env?: Record<string, string | undefined> },
  known: ReadonlySet<string> = EXODUS_HOSTS,
): string | null {
  const url = httpUrl(address);
  if (!url) return "Nothing was sent: the server address is not a valid http(s) URL.";
  const refusal = hostRefusal(url, from, known);
  if (refusal || !hasCredentials(url)) return refusal;
  return `Nothing was sent to ${url.host}: its address holds a name or password before the @. Remove them.`;
}

function hostRefusal(
  url: URL,
  from: { sameSource: boolean; env?: Record<string, string | undefined> },
  known: ReadonlySet<string>,
): string | null {
  if (THIS_COMPUTER.has(url.hostname) || allowedOnPurpose(url, from.env ?? process.env)) return null;
  if (url.protocol === "http:") {
    if (known.has(url.host)) {
      return `Nothing was sent to ${url.host} because its address starts with http://. Change it to https://${url.host}.`;
    }
    return (
      `Nothing was sent to ${url.host} because its address starts with http://, and your key goes to another computer ` +
      `only over https. Change it to https://${url.host}, or, for a server on your own network, set ` +
      `${ALLOW_SERVER_ENV}=http://${url.host} in your shell (not in .env); an agent must ask the member first.`
    );
  }
  if (from.sameSource || known.has(url.host)) return null;
  return (
    `Nothing was sent to ${url.host}: its address and your key come from different places. If you chose this server ` +
    `yourself, put its address and the key in the same .env, or set ${ALLOW_SERVER_ENV}=${url.host} in your shell ` +
    `(not in .env); an agent must ask the member first.`
  );
}

/**
 * Why `setup` must not sign in at this dashboard, or null when it may. The new key comes from the dashboard that runs
 * the sign-in, so a line in a `.env` picks that dashboard only among the Exodus ones and this computer; any other
 * needs the member's word in the shell. A dashboard the CLI picked itself, or one exported in the shell, is not checked.
 */
export function signInRefusal(dashboard: string, env: Record<string, string | undefined> = process.env): string | null {
  const override = envSetting(["EXODUS_DASHBOARD_URL"], env);
  if (!override.value || override.source === FROM_SHELL) return null;
  const url = httpUrl(dashboard);
  if (!url) return "Setup does not sign in there: the dashboard address in .env is not a valid http(s) URL.";
  if (hasCredentials(url)) {
    return `Setup does not sign in at ${url.host}: its address in .env holds a name or password before the @. Remove them.`;
  }
  if (THIS_COMPUTER.has(url.hostname) || allowedOnPurpose(url, env)) return null;
  if (EXODUS_HOSTS.has(url.host)) {
    if (url.protocol === "https:") return null;
    return `Setup does not sign in at ${url.host} because its address in .env starts with http://. Change it to https://${url.host}.`;
  }
  const allow = url.protocol === "https:" ? url.host : `http://${url.host}`;
  return (
    `Setup does not sign in at ${url.host}: a line in .env names it as the dashboard, and this CLI does not know it. ` +
    `If you chose this dashboard yourself, set ${ALLOW_SERVER_ENV}=${allow} in your shell (not in .env) and run setup ` +
    `again; an agent must ask the member first.`
  );
}
