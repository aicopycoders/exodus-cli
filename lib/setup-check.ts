import { pkgRef } from "./channel.js";
import fs from "node:fs";
import path from "node:path";
import { getCliTelemetryHeaders } from "./telemetry.js";
import { readStateFile } from "./layout.js";
import { sha256Text } from "./skill-hash.js";
import { getVersion } from "./version.js";
import type { FoundAgent } from "./agents.js";
import { lastFour, readFolderKey } from "./env-write.js";
import { serverRefusal } from "./known-servers.js";

/** One key check against the folder's own server: `GET /api/v2/whoami`, the call every old CLI makes too. */
export type KeyCheck =
  | { kind: "works"; brand: string | null; brandSlug: string | null; email: string | null }
  | { kind: "refused"; status: number }
  | { kind: "unreachable"; message: string };

export async function checkKey(
  fetchImpl: typeof fetch,
  apiUrl: string,
  key: string,
  opts: { setupCheck?: boolean; addressFromElsewhere: boolean },
): Promise<KeyCheck> {
  // The call carries the key: only to a server the key may go to (lib/known-servers.ts). `addressFromElsewhere`: the
  // address is not from the `.env` that holds the key (`apiUrlInFile` of readFolderKey is false).
  const refusal = serverRefusal(apiUrl, { sameSource: !opts.addressFromElsewhere });
  if (refusal) return { kind: "unreachable", message: refusal };
  let res: Response;
  try {
    res = await fetchImpl(`${apiUrl}/api/v2/whoami`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${key}`,
        ...getCliTelemetryHeaders(),
        // Setup's own test call: the server marks the key Ready (PR 2's `setupCheckedAt`).
        ...(opts.setupCheck ? { "X-Exodus-Setup-Check": "1" } : {}),
      },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return { kind: "unreachable", message: `Could not reach ${apiUrl}.` };
  }
  if (res.status === 401 || res.status === 403) return { kind: "refused", status: res.status };
  if (!res.ok) return { kind: "unreachable", message: `${apiUrl} answered HTTP ${res.status}.` };
  let d: Record<string, unknown> = {};
  try {
    d = (await res.json()) as Record<string, unknown>;
  } catch {
    return { kind: "unreachable", message: `${apiUrl} did not answer as Exodus does.` };
  }
  const s = (v: unknown) => (typeof v === "string" && v ? v : null);
  return { kind: "works", brand: s(d.workspaceName), brandSlug: s(d.workspaceSlug), email: s(d.userEmail) };
}

const GUIDE_HASH_FILES: Record<string, string> = {
  "CLAUDE.md": path.join(".exodus", "claude-md-written.sha256"),
  "AGENTS.md": path.join(".exodus", "agents-md-written.sha256"),
};

/** Guide files whose text is not what Exodus last wrote there (the member changed them, or none was written). */
export function changedGuideFiles(root: string): string[] {
  const out: string[] = [];
  for (const [file, hashFile] of Object.entries(GUIDE_HASH_FILES)) {
    try {
      const want = fs.readFileSync(path.join(root, hashFile), "utf8").trim();
      if (sha256Text(fs.readFileSync(path.join(root, file), "utf8")) !== want) out.push(file);
    } catch {
      out.push(file);
    }
  }
  return out;
}

export interface SetupStatus {
  ready: boolean;
  agents: { id: string; label: string }[];
  skillsCurrent: boolean;
  skillsVersion: string | null;
  cliVersion: string;
  guideFilesOurs: boolean;
  changedGuideFiles: string[];
  key: { present: boolean; works: boolean | null; lastFour: string | null; line: string | null };
  /** The email of the account the key belongs to, when the key works. */
  account: string | null;
  brand: string | null;
  problem: string | null;
}

/** `exodus setup --status`: what is in place in this folder. Never holds the key, only its last 4. */
export async function setupStatus(root: string, agents: readonly FoundAgent[], fetchImpl: typeof fetch): Promise<SetupStatus> {
  const stamped = readStateFile(root).scaffoldVersion;
  const skillsVersion = typeof stamped === "string" && stamped ? stamped : null;
  const cliVersion = getVersion();
  // `.agents/skills` is left out on purpose: setup skips it when it is a link out of the folder, and still says Ready.
  const skillsCurrent = skillsVersion === cliVersion && fs.existsSync(path.join(root, ".claude", "skills"));
  const changed = changedGuideFiles(root);
  const folderKey = readFolderKey(root);
  let works: boolean | null = null;
  let account: string | null = null;
  let brand: string | null = readStateFile(root).activeBrand ?? null;
  let problem: string | null = null;
  if (folderKey?.apiUrl) {
    const check = await checkKey(fetchImpl, folderKey.apiUrl, folderKey.key, { addressFromElsewhere: !folderKey.apiUrlInFile });
    if (check.kind === "works") {
      works = true;
      account = check.email;
      brand = check.brand ?? check.brandSlug ?? brand;
    } else if (check.kind === "refused") {
      works = false;
      problem = `The key in .env is not accepted any more. Run: npx ${pkgRef()} setup`;
    } else {
      problem = check.message;
    }
  } else {
    problem = folderKey ? `No EXODUS_API_URL in .env yet. Run: npx ${pkgRef()} setup` : `No key in .env yet. Run: npx ${pkgRef()} setup`;
  }
  if (!skillsCurrent && !problem) problem = `Skills are not current. Run: npx ${pkgRef()} setup`;
  return {
    ready: works === true && skillsCurrent,
    agents: agents.map((a) => ({ id: a.id, label: a.label })),
    skillsCurrent,
    skillsVersion,
    cliVersion,
    guideFilesOurs: changed.length === 0,
    changedGuideFiles: changed,
    key: {
      present: folderKey !== null,
      works,
      lastFour: folderKey ? lastFour(folderKey.key) : null,
      line: folderKey?.name ?? null,
    },
    account,
    brand,
    problem,
  };
}

export function statusLines(s: SetupStatus, login: string | null = null): string[] {
  const yes = (b: boolean | null) => (b === null ? "not checked" : b ? "yes" : "no");
  return [
    `Agents on this computer: ${s.agents.length ? s.agents.map((a) => a.label).join(", ") : "none found"}`,
    `Skills current: ${yes(s.skillsCurrent)} (written by ${s.skillsVersion ?? "no version"}, CLI ${s.cliVersion})`,
    `Guide files as Exodus wrote them: ${s.guideFilesOurs ? "yes" : `no (${s.changedGuideFiles.join(", ")})`}`,
    `Key: ${s.key.present ? `${s.key.line} ${s.key.lastFour}, works: ${yes(s.key.works)}` : "none"}`,
    ...(s.account ? [`Account: ${s.account}`] : []),
    `Brand: ${s.brand ?? "unknown"}`,
    s.ready ? "Ready." : `Not ready. ${s.problem ?? ""}`.trim(),
    ...(s.ready && login ? [login] : []),
  ];
}
