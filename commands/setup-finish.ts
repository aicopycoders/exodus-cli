import path from "node:path";
import { getChannel, pkgRef } from "../lib/channel.js";
import type { FoundAgent } from "../lib/agents.js";
import { readStateFile } from "../lib/layout.js";
import { checkEnvPermissions } from "../lib/doctor-checks.js";
import { clearEndedLogin, SERVER_AGENT_IDS } from "../lib/device-login.js";
import { lastFour, otherKeyLine, readFolderKey } from "../lib/env-write.js";
import { checkKey } from "../lib/setup-check.js";
import { readEnvValue } from "../lib/keys-sync.js";
import { restartLines } from "./init.js";
import type { SetupDeps, SetupResult } from "./setup.js";

export function stop(deps: SetupDeps, step: string, lines: string[], exitCode: 1 | 2 = 1, extra: Record<string, unknown> = {}): SetupResult {
  for (const l of lines) deps.out(l);
  return { exitCode, json: { ok: false, ready: false, step, message: lines.join(" "), ...extra } };
}

export async function finish(
  root: string,
  key: string,
  apiUrl: string,
  kept: boolean,
  agents: readonly FoundAgent[],
  folders: string[],
  deps: SetupDeps,
): Promise<SetupResult> {
  if (kept) {
    clearEndedLogin(root);
    deps.out(`The key in .env (${lastFour(key)}) works, so it was kept. No sign-in needed.`);
  }
  const pulled = await deps.pullKeys(root, kept);
  deps.out(
    pulled === null
      ? `Could not pull the member's model keys now. Later, run: npx ${pkgRef()} keys pull`
      : pulled.count === 0
        ? "No model keys to pull into .env (Settings → Developers)."
        : `Pulled ${pulled.count} of the member's model keys into .env.`,
  );
  for (const line of pulled?.heldBack ?? []) deps.out(line);
  if (pulled !== null && !pulled.heldBack.length && !readEnvValue(path.join(root, ".env"), "GENESIS_API_KEY")) {
    deps.out(`No Genesis key yet: on the dashboard, connect Genesis (Settings → Developers), then run: npx ${pkgRef()} keys pull`);
  }
  const brands = await deps.syncBrands(root);
  if (brands?.length) deps.out(`Brand folders: ${brands.join(", ")}`);

  const perm = checkEnvPermissions(root);
  if (perm) deps.out(`${perm.label}: ${perm.detail}. Fix: ${perm.fix}`);
  // The one free test call: it also marks the key Ready on the dashboard.
  const fromElsewhere = !readFolderKey(root)?.apiUrlInFile;
  const check = await checkKey(deps.fetch, apiUrl, key, { setupCheck: true, addressFromElsewhere: fromElsewhere });
  if (check.kind !== "works") {
    const why = check.kind === "refused" ? `the server refused the key (HTTP ${check.status})` : check.message;
    return stop(deps, "check_failed", [`The test call failed: ${why}. Run: npx ${pkgRef()} doctor`]);
  }
  const other = otherKeyLine(root);
  if (other) {
    deps.out(`.env also has ${other.name} (${other.lastFour}), which Exodus does not use. If it is not needed, revoke it on the dashboard.`);
  }
  if (check.email) deps.out(`The key belongs to ${check.email}.`);
  const brand = check.brand ?? check.brandSlug ?? readStateFile(root).activeBrand ?? null;
  const names = agents.filter((a) => SERVER_AGENT_IDS.has(a.id)).map((a) => a.label);
  deps.out("");
  deps.out(`Ready. Exodus works in ${names.length ? names.join(", ") : "this folder"}.`);
  for (const line of restartLines(agents)) deps.out(line);
  const ref = getChannel() === "latest" ? "@aicopycoders/exodus" : pkgRef();
  deps.out(`Try: Run npx ${ref} whoami and tell me which brand is active.`);
  return {
    exitCode: 0,
    json: { ok: true, ready: true, step: "ready", key_kept: kept, key: lastFour(key), account: check.email, brand, folders, agents: agents.map((a) => a.id) },
  };
}
