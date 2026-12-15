import {
  GENESIS_KEY_REFUSED_LINES,
  PROVIDER_ENV_MAP,
  SERVER_RESOLVED_PROVIDERS,
  checkGenesisKey,
  fetchRemoteKeys,
  genesisRefusalLines,
  keysToWrite,
  mapKeysToEnvVars,
  readEnvValue,
  resolveEnvFilePath,
  upsertEnvVars,
} from "../lib/keys-sync.js";
import { apiKeySource } from "../lib/client.js";

export const helpText = `
exodus keys — sync your provider API keys from the dashboard to local .env

You enter your keys once in the dashboard (Settings → Developers): your provider
LLM key (Anthropic or OpenRouter) plus Kie.ai. This command pulls them down
(decrypted, scoped to you) and writes them into the workspace .env so the local
manual-Genesis path (the genesis-bots skill calls bots with your provider key)
and other local tools have them — you never have to edit .env by hand.

Usage:
  exodus keys status     Show which keys are set in the dashboard vs locally
  exodus keys pull       Pull your dashboard keys into the workspace .env

Notes:
  • Uses your EXODUS_API_KEY (.env) to authenticate — run 'exodus whoami' first
    if you're unsure which account you're on.
  • Values are never printed. Only key names and statuses are shown.
  • 'pull' preserves every other line in your .env and only upserts the keys.
    It also adds GENESIS_BASE_URL (the Genesis server address) when your .env
    has none, and asks Genesis (free) whether it takes your Genesis key.
  • The Genesis key and the Anthropic or OpenRouter key go beside
    GENESIS_BASE_URL only when it is a Genesis server, this computer, a host in
    EXODUS_ALLOW_SERVER (shell), or an https address in the same .env as your
    EXODUS_API_KEY. Otherwise pull does not write them or check the key.
`.trim();

const PROVIDER_LABEL: Record<string, string> = {
  genesis: "Genesis",
  anthropic: "Anthropic",
  openrouter: "OpenRouter",
  elevenlabs: "ElevenLabs",
  kie: "Kie.ai",
  imgflip: "Imgflip",
  scrapecreators: "ScrapeCreators",
  apify: "Apify",
  browserbase: "Browserbase",
  fal: "fal.ai",
};

async function status(json = false): Promise<void> {
  let remote;
  try {
    remote = await fetchRemoteKeys();
  } catch (e) {
    const msg = (e as Error).message;
    if (json) {
      console.log(JSON.stringify({ ok: false, error: msg }));
    } else {
      console.error(`Could not reach the dashboard: ${msg}`);
    }
    process.exit(1);
    return;
  }

  const providers = Object.keys(PROVIDER_ENV_MAP);
  if (json) {
    console.log(
      JSON.stringify({
        ok: true,
        keys: providers.map((provider) => {
          const envVar = PROVIDER_ENV_MAP[provider];
          return {
            provider,
            label: PROVIDER_LABEL[provider] ?? provider,
            envVar,
            inDashboard: provider in remote.keys,
            inLocalEnv: Boolean(process.env[envVar]),
          };
        }),
        serverResolved: [...SERVER_RESOLVED_PROVIDERS].map((provider) => ({
          provider,
          label: PROVIDER_LABEL[provider] ?? provider,
          inDashboard: provider in remote.keys,
        })),
        failed: remote.failed,
      }),
    );
    return;
  }

  console.log("Pipeline keys\n");
  for (const provider of providers) {
    const inDashboard = provider in remote.keys;
    const envName = PROVIDER_ENV_MAP[provider];
    const localSet = !!process.env[envName];
    const label = (PROVIDER_LABEL[provider] ?? provider).padEnd(11);
    const dash = inDashboard ? "dashboard ✓" : "dashboard —";
    const local = localSet ? "local ✓" : "local —";
    console.log(`  ${label} ${dash}   ${local}   (${envName})`);
  }
  // Server-resolved providers (e.g. Imgflip for classic memes) live only in the
  // dashboard and are read server-side per run — there's no local .env column to
  // show, so render them separately rather than omitting them entirely (#325).
  for (const provider of SERVER_RESOLVED_PROVIDERS) {
    const inDashboard = provider in remote.keys;
    const label = (PROVIDER_LABEL[provider] ?? provider).padEnd(11);
    const dash = inDashboard ? "dashboard ✓" : "dashboard —";
    console.log(`  ${label} ${dash}   server-side   (Settings → Developers; no .env)`);
  }
  if (remote.failed.length) {
    console.log(
      `\n⚠ Could not decrypt: ${remote.failed.join(", ")} — re-save in the dashboard.`,
    );
  }
  console.log(`\nRun 'exodus keys pull' to write dashboard keys into your .env.`);
}

async function pull(): Promise<void> {
  let remote;
  try {
    remote = await fetchRemoteKeys();
  } catch (e) {
    console.error(`Could not reach the dashboard: ${(e as Error).message}`);
    process.exit(1);
    return;
  }

  const count = Object.keys(remote.keys).length;
  if (count === 0) {
    console.log(
      "No keys are set in the dashboard yet. Add them at Settings → Developers, then run this again.",
    );
    if (remote.failed.length) {
      console.log(`(Could not decrypt: ${remote.failed.join(", ")}.)`);
    }
    return;
  }

  const { vars, serverResolved, skipped } = mapKeysToEnvVars(remote.keys);
  const envPath = resolveEnvFilePath();
  // N7: the genesis-bots helper needs GENESIS_BASE_URL too; added when the .env has none. #7075: the keys it sends
  // there are written only beside an address the member's settings name.
  const { write, withheld, refusal, heldBefore } = keysToWrite(envPath, vars, apiKeySource());
  let written;
  try {
    written = upsertEnvVars(envPath, write);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code ?? (e as Error).message;
    console.error(`Could not update ${envPath} (${code}). Check that you can read and write it, then run this again.`);
    process.exit(1);
    return;
  }
  const results = written.filter((r) => r.name in vars);

  const added = written.filter((r) => r.action === "added").map((r) => r.name);
  const updated = written.filter((r) => r.action === "updated").map((r) => r.name);
  const unchanged = results.filter((r) => r.action === "unchanged").map((r) => r.name);

  console.log(`Synced ${results.length} key(s) → ${envPath}\n`);
  if (added.length) console.log(`  added:     ${added.join(", ")}`);
  if (updated.length) console.log(`  updated:   ${updated.join(", ")}`);
  if (unchanged.length) console.log(`  unchanged: ${unchanged.join(", ")}`);
  if (serverResolved.length) {
    console.log(
      `  dashboard: ${serverResolved.join(", ")} — used server-side from Settings → Developers; no .env entry needed.`,
    );
  }
  if (skipped.length) {
    console.log(`  skipped:   ${skipped.join(", ")} (no known env var mapping)`);
  }
  if (remote.failed.length) {
    console.log(
      `\n⚠ Could not decrypt: ${remote.failed.join(", ")} — re-save in the dashboard.`,
    );
  }
  if (refusal) console.log(`\n${genesisRefusalLines(envPath, withheld, refusal, heldBefore).join("\n")}`);
  // N7: a Genesis key Genesis refuses fails later inside the bots helper as a bare status number. Say it here.
  const genesisKey = write["GENESIS_API_KEY"];
  const genesisBase = readEnvValue(envPath, "GENESIS_BASE_URL");
  if (genesisKey && genesisBase && (await checkGenesisKey(genesisBase, genesisKey)) === "refused") {
    console.log(`\n⚠ ${GENESIS_KEY_REFUSED_LINES.join("\n  ")}`);
  }
}

export async function run(flags: Record<string, string | boolean> = {}): Promise<void> {
  // process.argv[2] = "keys", first non-flag positional after it = sub-action
  const sub = process.argv.slice(3).find((a) => !a.startsWith("--")) ?? "status";
  const json = flags.json === true;

  if (sub === "pull") return pull();
  if (sub === "status") return status(json);

  console.error(`Unknown 'keys' sub-action: "${sub}"`);
  console.error("Usage: exodus keys status | exodus keys pull");
  process.exit(1);
}
