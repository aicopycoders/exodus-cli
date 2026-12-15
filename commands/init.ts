import { isLocalPath } from "../lib/read-bytes.js";
import fs from "node:fs";
import path from "node:path";
import {
  writeEnvScaffold,
  ensureGitignore,
  writeSkillsWithReport,
  writeReferences,
  writeDocsWithReport,
  writeStandards,
  ensureBaseDirs,
} from "../lib/scaffold.js";
import { loadWorkspaceEnv } from "../lib/load-env.js";
import { ensureBrandDir } from "../lib/layout.js";
import { pkgRef } from "../lib/channel.js";
import { setScaffoldVersion } from "../lib/state.js";
import { getVersion } from "../lib/version.js";
import { CLI_CRASH_REPORTS_SWITCHED_ON } from "../lib/crash-report.js";
import { findAgents, type FoundAgent } from "../lib/agents.js";
import {
  AGENTS_SKILLS,
  GROK_SKILLS,
  type SkillBackup,
  type SkillLeftAlone,
} from "../lib/scaffold-skills.js";

export const helpText = `
exodus init — Set up (or refresh) an Exodus workspace in the current folder

Usage:
  npx ${pkgRef()} init        Scaffold the workspace + install skills
  npx ${pkgRef()} init --root <dir>   Target a specific folder

Run this in a fresh, empty folder. It creates the workspace layout, writes the
Exodus + Genesis skills into .claude/skills/ (Claude Code) and .agents/skills/
(Codex, Cursor, Antigravity), writes AGENTS.md and CLAUDE.md, scaffolds a comment-only .env,
creates STANDARDS.md (your taste file) the first time, and prints the setup
command. Safe to re-run: it never overwrites your .env, your STANDARDS.md or
your brand folders — re-running refreshes the skills and catches up new brands.
A skill Exodus no longer ships is moved to .exodus/retired-skills/, never
deleted; skills you made yourself are left alone. A bundled skill, CLAUDE.md or
AGENTS.md you changed is copied to .exodus/backups/ before it is refreshed.
`.trim();

/** The line for the agent when a changed guide file was copied to .exodus/backups/ (Dani, Dec 13). */
export const BACKUP_AGENT_LINE = "Show the member their own lines from that copy and ask which to keep.";

export interface InitOptions {
  /** The agents found on this computer; default findAgents(). Only `.grok/skills/` depends on it. */
  agents?: FoundAgent[];
}

export interface InitResult {
  existing: boolean;
  envCreated: boolean;
  skills: string[];
  prunedSkills: string[];
  skippedLinkedSkills: string[];
  retiredNotMoved: string[];
  docs: string[];
  claudeMdBackup: string | null;
  agentsMdBackup: string | null;
  /** Guide files with the member's lines left as they are (no `.exodus/backups/` could be made). */
  guideFilesLeftAlone: string[];
  standardsCreated: boolean;
  agents: FoundAgent[];
  /** Skill folders written, `.claude/skills` first. */
  skillFolders: string[];
  skippedSkillFolders: string[];
  skillBackups: SkillBackup[];
  skillsLeftAlone: SkillLeftAlone[];
}

// Pure core: no console output, returns what happened. `root` is the workspace
// root (cwd for the real command).
export function scaffoldInit(root: string, options: InitOptions = {}): InitResult {
  const agents = options.agents ?? findAgents();
  const extraFolders = [AGENTS_SKILLS, ...(agents.some((a) => a.id === "grok-build") ? [GROK_SKILLS] : [])];
  const existing = fs.existsSync(path.join(root, ".env"));
  // Record before ensureBaseDirs seeds state.json so a fresh `init` never runs
  // the legacy retired-skill prune list against a member's own folders.
  const hadStateBefore = fs.existsSync(path.join(root, ".exodus", "state.json"));
  ensureBaseDirs(root);
  const { created: envCreated } = writeEnvScaffold(root);
  ensureGitignore(root);
  const {
    written: skills,
    pruned: prunedSkills,
    skippedLinks: skippedLinkedSkills,
    notMoved: retiredNotMoved,
    folders: skillFolders,
    skippedFolders: skippedSkillFolders,
    backups: skillBackups,
    leftAlone: skillsLeftAlone,
  } = writeSkillsWithReport(root, undefined, undefined, {
    allowLegacyPrune: hadStateBefore,
    extraFolders,
  });
  writeReferences(root);
  const { written: docs, claudeMdBackup, agentsMdBackup, leftAlone: guideFilesLeftAlone } = writeDocsWithReport(root);
  const { created: standardsCreated } = writeStandards(root);
  // Stamp AFTER the writes land, so a half-finished scaffold never claims to
  // be current. This is the only writer of the stamp — `ensureBaseDirs` seeds
  // state.json only when it is absent, so an existing install would otherwise
  // stay unstamped forever and doctor could never see stale skills (#588).
  setScaffoldVersion(getVersion(), root);
  return {
    existing,
    envCreated,
    skills,
    prunedSkills,
    skippedLinkedSkills,
    retiredNotMoved,
    docs,
    claudeMdBackup,
    agentsMdBackup,
    guideFilesLeftAlone,
    standardsCreated,
    agents,
    skillFolders,
    skippedSkillFolders,
    skillBackups,
    skillsLeftAlone,
  };
}

/** What happened to skills beyond the plain refresh: backups, skills left alone, folders not written. */
export function skillReportLines(r: InitResult): string[] {
  const lines: string[] = [];
  if (r.skillBackups.length) {
    lines.push(
      `Saved your changed copy of ${r.skillBackups.length} skill(s) before the refresh: ${r.skillBackups
        .map((b) => `${b.folder}/${b.name} -> ${b.backupPath}`)
        .join(", ")}`,
    );
  }
  const others = r.skillsLeftAlone.filter((s) => s.reason === "other");
  if (others.length) {
    lines.push(
      `Left ${others.length} skill(s) as they are: another tool put a skill of the same name there: ${others
        .map((s) => `${s.folder}/${s.name}`)
        .join(", ")}`,
    );
  }
  const noBackup = r.skillsLeftAlone.filter((s) => s.reason === "no-backup");
  if (noBackup.length) {
    lines.push(
      `Left ${noBackup.length} changed skill(s) as they are: .exodus/backups/ could not be made for a copy: ${noBackup
        .map((s) => `${s.folder}/${s.name}`)
        .join(", ")}`,
    );
  }
  for (const file of r.guideFilesLeftAlone ?? []) {
    lines.push(`Left ${file} as it is: it has your own lines and .exodus/backups/ could not be made for a copy.`);
  }
  for (const folder of r.skippedSkillFolders) {
    lines.push(`Did not write ${folder}/: it is not a folder, or it is a link out of this workspace.`);
  }
  return lines;
}

/** What to do so each agent found sees the refreshed skills. */
export function restartLines(agents: readonly FoundAgent[]): string[] {
  if (agents.length === 0) return ["Start a new chat in your agent to pick up the refreshed skills."];
  return agents.map((a) => a.restart);
}

export async function syncBrands(
  root: string,
): Promise<{ synced: string[] } | { skipped: "no-key" | "api-error" }> {
  loadWorkspaceEnv(root);
  if (!process.env.EXODUS_API_KEY) return { skipped: "no-key" };

  // Lazy-import the API-backed brand helpers so the no-key path stays offline.
  try {
    const { fetchMineOrThrow, refreshBrandProfileMd } = await import("./brand.js");
    const mine = await fetchMineOrThrow();
    const synced: string[] = [];
    for (const brand of mine.brands ?? []) {
      ensureBrandDir(root, { slug: brand.slug, name: brand.name });
      await refreshBrandProfileMd({ slug: brand.slug });
      synced.push(brand.slug);
    }
    return { synced };
  } catch {
    return { skipped: "api-error" };
  }
}

export function localRoot(root: string): string {
  if (!isLocalPath(root)) {
    console.error("Choose a workspace folder on this computer.");
    process.exit(1);
  }
  return root;
}

export async function run(flags: Record<string, string | boolean>): Promise<void> {
  const root = typeof flags.root === "string" ? path.resolve(localRoot(flags.root)) : process.cwd();
  const r = scaffoldInit(root);

  console.log(
    `${r.existing ? "Refreshed" : "Initialized"} Exodus workspace at ${root}`,
  );
  console.log(`  Installed ${r.skills.length} skills into ${r.skillFolders.map((f) => `${f}/`).join(" and ")}`);
  for (const line of skillReportLines(r)) console.log(`  ${line}`);
  if (r.agents.length) console.log(`  Agents found on this computer: ${r.agents.map((a) => a.label).join(", ")}`);
  if (r.prunedSkills.length) {
    console.log(
      `  Moved ${r.prunedSkills.length} retired skill(s) to .exodus/retired-skills/: ${r.prunedSkills.join(", ")}`,
    );
  }
  if (r.retiredNotMoved.length) {
    console.log(
      `  Could not move ${r.retiredNotMoved.length} retired skill(s) to .exodus/retired-skills/ this time, will try again on the next update: ${r.retiredNotMoved.join(", ")}`,
    );
  }
  if (r.skippedLinkedSkills.length) {
    console.log(
      `  Left ${r.skippedLinkedSkills.length} skill(s) you linked to your own folder as they are, not updated: ${r.skippedLinkedSkills.join(", ")}`,
    );
  }
  for (const [file, backup] of [
    ["CLAUDE.md", r.claudeMdBackup],
    ["AGENTS.md", r.agentsMdBackup],
  ] as const) {
    if (!backup) continue;
    console.log(`  Your ${file} had your own lines. A copy is at ${backup}; the new ${file} is in place.`);
    console.log(`  For the agent: ${BACKUP_AGENT_LINE}`);
  }
  if (r.docs.length) {
    console.log(`  Installed workspace docs: ${r.docs.join(", ")}`);
  }
  if (r.standardsCreated) {
    console.log("  Created STANDARDS.md — your taste, read by every skill before it produces");
  }

  const brands = await syncBrands(root);
  if ("synced" in brands && brands.synced.length) {
    console.log(`  Synced ${brands.synced.length} brand folder(s): ${brands.synced.join(", ")}`);
  } else if ("skipped" in brands && brands.skipped === "api-error") {
    console.log("  (Skipped brand sync — couldn't reach the API; check your key/URL, then re-run.)");
  }

  if (r.envCreated) {
    console.log("");
    console.log(`NEXT STEP — run: npx ${pkgRef()} setup`);
    console.log('No browser here? Open the setup link on another device. If sign-in is off, open Settings → Developers, choose "Copy .env block" if shown and paste it into .env yourself.');
    if (CLI_CRASH_REPORTS_SWITCHED_ON) {
      console.log(
        "  Crash reports are on by default once signed in (turn off: exodus telemetry off or EXODUS_NO_TELEMETRY=1).",
      );
    }
  } else {
    console.log("  .env already present — left untouched.");
    for (const line of restartLines(r.agents)) console.log(`  ${line}`);
  }
}
