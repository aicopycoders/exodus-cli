import { preferences } from "./settings-preferences.js";
import { apiGet, getDashboardUrl } from "../lib/client.js";
import { MISSING_API_KEY_MESSAGE, SETUP_REQUIRED_MESSAGE } from "../lib/client-errors.js";

export const helpText = `
exodus settings — show saved connections and key status

Usage:
  exodus settings status [--json]
  exodus settings context show [--json]
  exodus settings context set <on|off> [--yes --revision <hash>] [--json]
  exodus settings drive-folder show [--json]
  exodus settings drive-folder set <folder-id-or-link> [--yes --revision <hash>] [--json]
  exodus settings image-limits [--json]
  exodus settings meta status [--json]

Set previews first. Repeat with --yes and the preview revision to save.
Context applies to your new Studio chats on the current dashboard brand.
The Drive folder is yours across brands. Connect Google Drive in Settings first,
then use a folder Exodus made in your Drive.
Show tells you whether a folder is set. Open Settings to check the folder itself.

Use a personal Exodus key as a brand owner or admin. Status reads saved
status only. Follow the Settings links to sign in or change a connection.
`.trim();

export function subcommandHelp() { return helpText; }

const services = {
  "google-drive": "Google Drive", genesis: "Genesis", meta: "Meta", scout: "Scout", canva: "Canva",
};
const providers = {
  genesis: "Genesis", openrouter: "OpenRouter", kie: "Kie.ai", elevenlabs: "ElevenLabs",
  scrapecreators: "Scrape Creators", fal: "fal.ai", imgflip: "Imgflip", browserbase: "Browserbase",
  googleAi: "Google AI",
};
const states = new Set(["connected", "not-connected", "needs-you", "connecting", "paused", "not-ready", "linked", "not-found"]);
type Status = {
  personalKey: string;
  setup: string;
  connections: Record<string, string>;
  keys: Record<string, boolean>;
};

function format(data: Status, dashboard: string) {
  if (!["none", "checking", "connected", "ready"].includes(data.setup) || data.personalKey !== "active" ||
      !data.connections["google-drive"] || !data.connections.genesis || typeof data.keys.genesis !== "boolean") throw Error();
  const personalKey = { status: "active", url: dashboard + "/settings/developers#api" };
  const setup = { status: data.setup, url: dashboard + "/settings/developers#cli" };
  const lines = [`Personal key: active  ${personalKey.url}`,
    `Setup check: ${setup.status === "none" ? "not set up yet" : setup.status}  ${setup.url}`, "Connections"];
  const connections: Record<string, { status: string; url: string }> = {};
  for (const [id, name] of Object.entries(services)) {
    const status = data.connections[id];
    if (status === undefined) continue;
    if (!states.has(status)) throw Error();
    const url = dashboard + "/settings/connections#connection-" + id;
    connections[id] = { status, url };
    lines.push(`  ${name}: ${status === "not-ready" ? "not available" : status.replaceAll("-", " ")}  ${url}`);
  }
  lines.push("Provider keys");
  const keys: Record<string, { saved: boolean; url: string }> = {};
  for (const [id, name] of Object.entries(providers)) {
    const saved = data.keys[id];
    if (saved === undefined) continue;
    if (typeof saved !== "boolean") throw Error();
    const url = dashboard + "/settings/developers#keys";
    keys[id] = { saved, url };
    lines.push(`  ${name}: ${saved ? "saved" : "missing"}  ${url}`);
  }
  return { data: { personalKey, setup, connections, keys }, text: lines.join("\n") };
}

export async function run(flags: Record<string, string | boolean>) {
  const args = process.argv.slice(3).filter(arg => arg !== "--json");
  const json = flags.json === true || process.argv.includes("--json");
  function fail(error: string) {
    process.exitCode = 1;
    if (json) console.log(JSON.stringify({ ok: false, error }));
    else console.error(error);
  }
  if (["context", "drive-folder", "image-limits", "meta"].includes(args[0])) {
    return preferences(args, json, fail);
  }
  if (args.length !== 1 || args[0] !== "status") return fail("Use exodus settings status [--json].");
  try {
    const address = new URL(getDashboardUrl());
    if (!["https:", "http:"].includes(address.protocol)) throw Error();
    const dashboard = address.origin;
    const response = await apiGet<Status>("/api/v2/member/settings/status", { redirect: "error" });
    const setupError = (response.data as { error?: unknown } | undefined)?.error;
    if (response.status === 0 && (setupError === SETUP_REQUIRED_MESSAGE || setupError === MISSING_API_KEY_MESSAGE)) {
      return fail(setupError);
    }
    if (response.status === 401) return fail("Use your personal Exodus key.");
    if (response.status === 403) return fail("Choose a brand you manage with exodus brand use <slug>.");
    if (response.status === 404) return fail(`This server doesn't support this command yet. Use ${dashboard}/settings/connections`);
    if (!response.ok) return fail("Could not read Settings. Check your connection and try again.");
    const result = format(response.data, dashboard);
    console.log(json ? JSON.stringify(result.data) : result.text);
  } catch {
    fail("Could not read Settings. Check your server and try again.");
  }
}
