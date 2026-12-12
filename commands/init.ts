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

export const helpText = `
exodus init — Set up (or refresh) an Exodus workspace in the current folder

Usage:
  npx ${pkgRef()} init        Scaffold the workspace + install skills
  npx ${pkgRef()} init --root <dir>   Target a specific folder

Run this in a fresh, empty folder. It creates the workspace layout, writes the
Exodus + Genesis skills into .claude/skills/, scaffolds a comment-only .env,
creates STANDARDS.md (your taste file) the first time, and prints the dashboard
paste step. Safe to re-run: it never overwrites your .env, your STANDARDS.md or
your brand folders — re-running refreshes the skills and catches up new brands.
A skill Exodus no longer ships is moved to .exodus/retired-skills/, never
deleted; skills you made yourself are left alone.
`.trim();

export interface InitResult {
  existing: boolean;
  envCreated: boolean;
  skills: string[];
  prunedSkills: string[];
  skippedLinkedSkills: string[];
  retiredNotMoved: string[];
  docs: string[];
  claudeMdBackup: string | null;
  standardsCreated: boolean;
}

// Pure core: no console output, returns what happened. `root` is the workspace
// root (cwd for the real command).
export function scaffoldInit(root: string): InitResult {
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
  } = writeSkillsWithReport(root, undefined, undefined, {
    allowLegacyPrune: hadStateBefore,
  });
  writeReferences(root);
  const { written: docs, claudeMdBackup } = writeDocsWithReport(root);
  const { created: standardsCreated } = writeStandards(root);
  // Stamp AFTER the writes land, so a half-finished scaffold never claims to
  // be current. This is the only writer of the stamp — `ensureBaseDirs` seeds
  // state.json only when it is absent, so an existing install would otherwise
  // stay unstamped forever and doctor could never see stale skills (#588).
  setScaffoldVersion(getVersion(), root);
  return { existing, envCreated, skills, prunedSkills, skippedLinkedSkills, retiredNotMoved, docs, claudeMdBackup, standardsCreated };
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

export async function run(flags: Record<string, string | boolean>): Promise<void> {
  const root = typeof flags.root === "string" ? path.resolve(flags.root) : process.cwd();
  const r = scaffoldInit(root);

  console.log(
    `${r.existing ? "Refreshed" : "Initialized"} Exodus workspace at ${root}`,
  );
  console.log(`  Installed ${r.skills.length} skills into .claude/skills/`);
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
  if (r.claudeMdBackup) {
    console.log(`  Backed up existing CLAUDE.md to ${r.claudeMdBackup}`);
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
    console.log("NEXT STEP — add your keys:");
    console.log("  1. Open your Exodus dashboard -> Settings -> Claude Code.");
    console.log('  2. Click "Copy .env block".');
    console.log(`  3. Paste it into ${path.join(root, ".env")} below the comment, save.`);
    console.log("  4. Restart this Claude Code session (or /clear) so the skills load.");
    if (CLI_CRASH_REPORTS_SWITCHED_ON) {
      console.log(
        "  Crash reports are on by default once signed in (turn off: exodus telemetry off or EXODUS_NO_TELEMETRY=1).",
      );
    }
  } else {
    console.log("  .env already present — left untouched.");
    console.log("  Restart the session (or /clear) to pick up refreshed skills.");
  }
}
