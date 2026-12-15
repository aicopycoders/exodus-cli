import { pkgRef } from "./channel.js";
import fs from "node:fs";
import path from "node:path";
import { apiGetDashboard, apiKeySource } from "./client.js";
import { ALLOW_SERVER_ENV, GENESIS_HOSTS, fileSource, serverRefusal } from "./known-servers.js";

/**
 * Pulls the caller's own pipeline keys from the dashboard
 * (GET /api/settings/keys, decrypted server-side, scoped to the API key's
 * user) and writes them into the workspace `.env` so the local Pixar host can
 * read them via process.env. The user enters keys once in the dashboard
 * (Settings → Developers); this is the bridge to local files.
 *
 * Zero-dependency by design — exodus keeps an empty `dependencies` list, so
 * this uses node builtins only (matches lib/load-env.ts, lib/client.ts).
 */

// Maps a dashboard pipeline-key provider to the env var the Pixar pipeline
// code actually reads. Verified against scout/src/pixar/keys.ts (resolveLlmKey
// / resolveElevenLabsKey / resolveKieKey) and bot-call.ts (GENESIS_API_KEY).
export const PROVIDER_ENV_MAP: Record<string, string> = {
  genesis: "GENESIS_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
  elevenlabs: "ELEVENLABS_API_KEY",
  kie: "KIE_API_KEY",
};

// Providers the dashboard stores but that have NO local `.env` mapping by
// design — they're resolved server-side per run from the member's encrypted
// dashboard keys (strict BYOK), never read from process.env on the local host.
// `imgflip` is a username+password JSON blob, not a flat API key, and the old
// shared-account env fallback (IMGFLIP_USERNAME / IMGFLIP_PASSWORD) was removed
// (see src/lib/meme/imgflip.ts). So `keys pull` must NOT write it to `.env` and
// must NOT report it as an unknown-mapping skip — it's expected + already usable
// from the dashboard. (#325)
// `scrapecreators` follows the same pattern: the Wild Source scraper key is
// snapshotted onto the scraper run row server-side and decrypted in the
// Trigger worker — the local host never reads it from .env.
// `apify` is the same story (#911): the Wild Source Apify scraper key is used
// server-side per run from Settings → Developers, never from a local .env var. It
// belongs on the "used server-side; no .env entry needed" line with its
// siblings, not in the ambiguous "no known env var mapping" skip bucket.
// `browserbase` joins them (#1405): the Organic Scout research-account browser
// key is an {apiKey, projectId} JSON pair that gets decrypted server-side when a
// Door 2 run starts. The local host never reads it from .env — our own env-level
// BROWSERBASE_* vars are the internal pilot's, never the member's — so
// `keys pull` must not write it, and must not flag it as an unknown-mapping skip.
// `fal` (COP-440): the member's optional fal.ai key for One-take's ultra filter,
// snapshotted onto the run and decrypted in the Trigger worker only.
export const SERVER_RESOLVED_PROVIDERS = new Set<string>([
  "imgflip",
  "scrapecreators",
  "apify",
  "browserbase",
  "fal",
]);

export interface RemoteKeys {
  /** provider → plaintext key (only providers the user has set) */
  keys: Record<string, string>;
  /** providers whose stored ciphertext failed to decrypt server-side */
  failed: string[];
}

export async function fetchRemoteKeys(): Promise<RemoteKeys> {
  const res = await apiGetDashboard<RemoteKeys & { error?: string }>(
    "/api/settings/keys",
  );
  if (!res.ok) {
    const msg =
      (res.data as { error?: string } | null)?.error ??
      `failed to fetch keys from dashboard (HTTP ${res.status})`;
    throw new Error(msg);
  }
  return { keys: res.data.keys ?? {}, failed: res.data.failed ?? [] };
}

/**
 * Find the nearest `.env` walking up from cwd (matches load-env / client). If
 * none exists, fall back to `<cwd>/.env` so a fresh workspace still gets one.
 */
export function resolveEnvFilePath(): string {
  let dir = process.cwd();
  for (let i = 0; i <= 5; i++) {
    const candidate = path.join(dir, ".env");
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return path.join(process.cwd(), ".env");
}

export interface UpsertResult {
  name: string;
  action: "added" | "updated" | "unchanged";
}

/**
 * Upsert KEY=value lines into an `.env` file, preserving every other line and
 * comment. Callers must never log the values. A value containing whitespace,
 * `#`, or quotes is double-quoted so the file stays parseable.
 */
export function upsertEnvVars(
  filePath: string,
  vars: Record<string, string>,
): UpsertResult[] {
  let content = "";
  try {
    content = fs.readFileSync(filePath, "utf8");
  } catch (e) {
    // Only a missing file starts empty; an unreadable one must not be overwritten with just our lines.
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  const lines = content.length ? content.split(/\r?\n/) : [];
  const results: UpsertResult[] = [];

  for (const [name, value] of Object.entries(vars)) {
    const formatted = `${name}=${formatEnvValue(value)}`;
    const idx = lines.findIndex((l) => {
      const t = l.trim();
      if (!t || t.startsWith("#")) return false;
      const eq = t.indexOf("=");
      return eq > 0 && t.slice(0, eq).trim() === name;
    });
    if (idx === -1) {
      lines.push(formatted);
      results.push({ name, action: "added" });
    } else if (lines[idx] === formatted) {
      results.push({ name, action: "unchanged" });
    } else {
      lines[idx] = formatted;
      results.push({ name, action: "updated" });
    }
  }

  const existed = fs.existsSync(filePath);
  let out = lines.join("\n");
  if (!out.endsWith("\n")) out += "\n";
  // mode is honored only when the file is newly created; existing files keep
  // their permissions. Secrets-bearing, so create tight.
  fs.writeFileSync(filePath, out, { mode: 0o600 });
  if (!existed && process.platform !== "win32") {
    try {
      fs.chmodSync(filePath, 0o600);
    } catch {
      // Ignore chmod errors on filesystems that do not support POSIX modes.
    }
  }
  return results;
}

/**
 * Map remote provider keys to their env-var names. A provider lands in one of
 * three buckets: written to `.env` (in PROVIDER_ENV_MAP), `serverResolved`
 * (intentionally dashboard-only, e.g. imgflip — present + usable but has no
 * `.env` mapping by design), or `skipped` (genuinely unknown — not written
 * under a guessed name). Keeping serverResolved separate stops `keys pull` from
 * flagging an expected provider as a missing-mapping problem (#325).
 */
export function mapKeysToEnvVars(
  keys: Record<string, string>,
): { vars: Record<string, string>; serverResolved: string[]; skipped: string[] } {
  const vars: Record<string, string> = {};
  const serverResolved: string[] = [];
  const skipped: string[] = [];
  for (const [provider, value] of Object.entries(keys)) {
    const envName = PROVIDER_ENV_MAP[provider];
    if (envName) vars[envName] = value;
    else if (SERVER_RESOLVED_PROVIDERS.has(provider)) serverResolved.push(provider);
    else skipped.push(provider);
  }
  return { vars, serverResolved, skipped };
}

function formatEnvValue(value: string): string {
  if (/[\s#'"]/.test(value)) {
    return `"${value.replace(/"/g, '\\"')}"`;
  }
  return value;
}

/**
 * N7 (Dani's member test, Dec 13): `keys pull` wrote GENESIS_API_KEY but not GENESIS_BASE_URL, so the genesis-bots
 * helper stopped with "GENESIS_BASE_URL is not set". The dashboard's .env block writes this same address
 * (src/lib/install-sentence.ts GENESIS_BASE_URL; keys-sync.test.ts checks they match). Genesis is one server for
 * live and dev.
 */
export const DEFAULT_GENESIS_BASE_URL = "https://gas.copycoders.ai/api/v1";

/** The value of one KEY in an .env file (quotes taken off), or undefined when the file or the line is missing. */
export function readEnvValue(filePath: string, name: string): string | undefined {
  return envLines(filePath).find(([key]) => key === name)?.[1];
}

/** Every KEY=value line of an .env file, in file order, quotes taken off; empty when the file cannot be read. */
function envLines(filePath: string): Array<[string, string]> {
  let content: string;
  try {
    content = fs.readFileSync(filePath, "utf8");
  } catch {
    return [];
  }
  const lines: Array<[string, string]> = [];
  for (const line of content.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq <= 0) continue;
    let value = t.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1).replace(/\\"/g, '"');
    }
    lines.push([t.slice(0, eq).trim(), value]);
  }
  return lines;
}

/** GENESIS_BASE_URL to add to the .env: none when the file already has one (a member's own value always stays). */
export function genesisBaseUrlToAdd(filePath: string): Record<string, string> {
  return readEnvValue(filePath, "GENESIS_BASE_URL") ? {} : { GENESIS_BASE_URL: DEFAULT_GENESIS_BASE_URL };
}

/** The keys the genesis-bots helper sends to GENESIS_BASE_URL: the Genesis key, and a model key as X-Provider-Key. */
export const KEYS_SENT_TO_GENESIS = ["GENESIS_API_KEY", "ANTHROPIC_API_KEY", "OPENROUTER_API_KEY"];

/**
 * Why the keys in KEYS_SENT_TO_GENESIS must not be written beside this `.env`'s GENESIS_BASE_URL or checked there, or
 * null when they may. They come from the dashboard on the member's Exodus key, so they go with that key's place
 * (`keySource`, from lib/client.ts): the Genesis servers, this computer, a host the member allows in the shell, or an
 * https address in the same `.env` as the Exodus key. Every GENESIS_BASE_URL line counts, in any letter case: a loader
 * may keep the last one, and Windows reads `genesis_base_url` as the same variable.
 */
export function genesisServerRefusal(
  envPath: string,
  keySource: string,
  env: Record<string, string | undefined> = process.env,
): string | null {
  const sameSource = keySource === fileSource(envPath);
  const addresses = envLines(envPath)
    .filter(([key, value]) => key.toUpperCase() === "GENESIS_BASE_URL" && value)
    .map(([, value]) => value);
  for (const address of [...addresses, ...Object.values(genesisBaseUrlToAdd(envPath))]) {
    const refusal = serverRefusal(address, { sameSource, env }, GENESIS_HOSTS);
    if (!refusal) continue;
    if (serverRefusal(address, { sameSource: true, env }, GENESIS_HOSTS)) return refusal;
    const host = new URL(address).host;
    return (
      `Nothing was sent to ${host}: GENESIS_BASE_URL names it, it is not a Genesis server, and your EXODUS_API_KEY ` +
      `comes from another place. If you chose this server yourself, put GENESIS_BASE_URL in the same .env as your ` +
      `EXODUS_API_KEY, or set ${ALLOW_SERVER_ENV}=${host} in your shell (not in .env); an agent must ask the member first.`
    );
  }
  return null;
}

/**
 * What `keys pull` and `setup` write into this `.env`: the pulled keys and, when the file has none, the Genesis
 * address. When GENESIS_BASE_URL is refused, the keys the helper would send there stay out and no address is added.
 */
export function keysToWrite(
  envPath: string,
  vars: Record<string, string>,
  keySource: string,
  env: Record<string, string | undefined> = process.env,
): { write: Record<string, string>; withheld: string[]; refusal: string | null; heldBefore: string[] } {
  const sentToGenesis = KEYS_SENT_TO_GENESIS.filter((name) => vars[name]);
  const refusal = sentToGenesis.length ? genesisServerRefusal(envPath, keySource, env) : null;
  if (!refusal) return { write: { ...vars, ...genesisBaseUrlToAdd(envPath) }, withheld: [], refusal, heldBefore: [] };
  const write = Object.fromEntries(Object.entries(vars).filter(([name]) => !KEYS_SENT_TO_GENESIS.includes(name)));
  const heldBefore = [
    ...new Set(
      envLines(envPath)
        .map(([key]) => key.toUpperCase())
        .filter((key) => KEYS_SENT_TO_GENESIS.includes(key)),
    ),
  ];
  return { write, withheld: sentToGenesis, refusal, heldBefore };
}

/** What the member reads when `keysToWrite` held keys back. Names only, never a value. */
export function genesisRefusalLines(envPath: string, withheld: string[], refusal: string, heldBefore: string[]): string[] {
  const lines = [
    `⚠ Not written to ${envPath}: ${withheld.join(", ")}. The genesis-bots helper sends them to GENESIS_BASE_URL.`,
    `  ${refusal}`,
  ];
  if (heldBefore.length) {
    lines.push(`  That .env already holds ${heldBefore.join(", ")} from before. Remove them, or fix GENESIS_BASE_URL.`);
  }
  return lines;
}

export type GenesisKeyAnswer = "accepted" | "refused" | "unchecked";

/**
 * Genesis's word on the pulled Genesis key. GET <base>/models checks the key and lists the bots without calling a
 * model, so it costs nothing (the same check Settings runs when it saves a key: src/lib/genesis-key-check.ts).
 * "refused" only for its 401/403 with `error.type: "auth_error"`, as Settings reads it; anything else (no answer, slow,
 * 5xx, 429, a 401 from something in front of Genesis) is "unchecked" and says nothing.
 */
export async function checkGenesisKey(
  baseUrl: string,
  key: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GenesisKeyAnswer> {
  try {
    const res = await fetchImpl(`${baseUrl.replace(/\/+$/, "")}/models`, {
      headers: { Authorization: `Bearer ${key}` },
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return "accepted";
    if (res.status !== 401 && res.status !== 403) return "unchecked";
    const body = (await res.json()) as { error?: { type?: unknown } } | null;
    return body?.error?.type === "auth_error" ? "refused" : "unchecked";
  } catch {
    return "unchecked";
  }
}

/** What the member reads when Genesis refuses the dashboard's Genesis key. No status number, no key. */
export const GENESIS_KEY_REFUSED_LINES = [
  "Genesis did not accept the Genesis key from your dashboard, so the Genesis bots will not run with it.",
  "Get a new key: on the dashboard, open Settings → Developers. For Genesis, choose Refresh or Connect Genesis. Check the row menu if needed.",
  `Then run npx ${pkgRef()} keys pull again.`,
];

/**
 * `setup`'s `keys pull`: the member's own model keys into this folder's .env. Never prints a value. A key setup
 * just saved was not put beside this .env's GENESIS_BASE_URL by the member, so only a Genesis server, this computer or
 * a host allowed in the shell gets the keys the genesis-bots helper sends there (#7075).
 */
export async function pullKeysInto(root: string, kept: boolean): Promise<{ count: number; heldBack: string[] } | null> {
  try {
    const remote = await fetchRemoteKeys();
    const { vars } = mapKeysToEnvVars(remote.keys);
    const file = path.join(root, ".env");
    const { write, withheld, refusal, heldBefore } = keysToWrite(file, vars, kept ? apiKeySource() : SAVED_BY_SETUP);
    upsertEnvVars(file, write);
    const count = Object.keys(vars).length - withheld.length;
    if (!refusal) return { count, heldBack: [] };
    const hint = kept ? [] : [`  Setup just saved your key in this .env. If you chose that server yourself, run: npx ${pkgRef()} keys pull`];
    return { count, heldBack: [...genesisRefusalLines(file, withheld, refusal, heldBefore), ...hint] };
  } catch {
    return null;
  }
}

/** The key's source when setup itself just wrote it into the .env: never the same place as a line already there. */
const SAVED_BY_SETUP = "saved by setup";
