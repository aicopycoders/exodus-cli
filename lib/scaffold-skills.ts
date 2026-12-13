import fs from "node:fs";
import path from "node:path";
import { skillsDir } from "./assets.js";
import { getChannel, stampChannel, type Channel } from "./channel.js";
import {
  assertPathWithinRoot,
  backupsDir,
  isInsideDir,
  isSafeSkillName,
  lstatOrNull,
  retiredSkillsDir,
  safeExistingDir,
  sharedFolder,
  uniqueBackupPath,
} from "./scaffold-paths.js";
import { SHIPPED_SKILL_SHA256 } from "./shipped-hashes.js";
import { hashSkillDir } from "./skill-hash.js";
import { getManagedSkills, getSkillHashes, setManagedSkills, setSkillHashes } from "./state.js";

// Skills Exodus retired or merged after npm installs began, before
// `.exodus/state.json` tracked `managedSkills`. Used once when upgrading an
// existing pre-tracking Exodus workspace (one that already had
// `.exodus/state.json` before this run), and never on a fresh `init`. Older
// zip-era names are left out so generic member-owned skill names stay safe.
export const LEGACY_RETIRED_SKILLS: readonly string[] = [
  "exodus-creative",
  "exodus-foundation",
  "exodus-idea",
  "exodus-swipe",
  "exodus-template",
  "segment-grid",
  "ugc-preproduction",
  "ugc-swipe",
  "ugc-template",
  "ugc-write",
];


// Beta installs re-tag every `npx @aicopycoders/exodus` in what they scaffold —
// an untagged command in the workspace docs/skills would re-resolve to `latest`
// and silently swap a beta workspace onto the prod CLI (issue #514).
export function stampTree(dir: string, channel: Channel): void {
  if (channel !== "beta") return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      stampTree(p, channel);
      continue;
    }
    if (!entry.isFile()) continue;
    const raw = fs.readFileSync(p, "utf8");
    const stamped = stampChannel(raw, channel);
    if (stamped !== raw) fs.writeFileSync(p, stamped);
  }
}

/** Where Claude Code reads skills. Exodus has written here since the first npm release. */
export const CLAUDE_SKILLS = ".claude/skills";
/** Where Codex, Cursor (Grok Build's Agents Window) and Antigravity read skills: a copy, not a link. */
export const AGENTS_SKILLS = ".agents/skills";
/** Where Grok Build's terminal reads skills; written only when that terminal is on this computer. */
export const GROK_SKILLS = ".grok/skills";

export interface WriteSkillsOptions {
  /** Allow legacy retired-skill pruning when `managedSkills` is absent (true only for pre-existing Exodus workspaces). */
  allowLegacyPrune?: boolean;
  /** Override date used in `.exodus/retired-skills/<name>-<date>/` backup folder names. */
  now?: Date;
  /** Internal test seams for simulating mid-write or mid-prune I/O failures. */
  copySkill?: (srcPath: string, targetPath: string) => void;
  moveSkill?: (fromPath: string, toPath: string) => void;
  /** Skill folders written besides `.claude/skills/`, from the workspace root. Default: `.agents/skills`. */
  extraFolders?: readonly string[];
}

export interface RetiredSkillMove {
  name: string;
  backupPath: string;
}

export interface SkillBackup {
  name: string;
  /** The skill folder it was in, such as `.claude/skills`. */
  folder: string;
  /** Where the member's copy went, from the workspace root, such as `.exodus/backups/skills/exodus.2026-12-13T…`. */
  backupPath: string;
}

export interface SkillLeftAlone {
  name: string;
  folder: string;
  /** `other`: a skill of this name that Exodus did not write. `no-backup`: changed, and `.exodus/backups/` cannot be made. */
  reason: "other" | "no-backup";
}

export interface WriteSkillsResult {
  /** Bundled skills written to `.claude/skills/`. */
  written: string[];
  pruned: string[];
  retiredMoves: RetiredSkillMove[];
  /** Bundled skill names the member has replaced with a link of their own: left as they are, not refreshed. */
  skippedLinks: string[];
  /** Retired skills that could not be moved this run: left in place and kept in managedSkills to retry next run. */
  notMoved: string[];
  /** Every skill folder written this run, `.claude/skills` first. */
  folders: string[];
  /** Extra folders not written: a link out of the workspace, or not a folder. */
  skippedFolders: string[];
  /** Bundled skills the member changed: copied to `.exodus/backups/` before they were refreshed. */
  backups: SkillBackup[];
  /** Skills of a bundled name that were not refreshed (in a shared folder such as `.agents/skills/`, or with no backup). */
  leftAlone: SkillLeftAlone[];
  /** Retired skills moved out of the extra folders, named `<folder>/<name>`. */
  retiredOtherMoves: RetiredSkillMove[];
}

/** The backups sub-folder for a skill folder: `skills` for `.claude/skills`, `agents-skills` for `.agents/skills`. */
function backupTag(folder: string): string {
  return folder === CLAUDE_SKILLS ? "skills" : `${folder.split("/")[0].replace(/^\./, "")}-skills`;
}

export function writeSkillsWithReport(
  root: string,
  srcOverride?: string,
  channel: Channel = getChannel(),
  options: WriteSkillsOptions = {},
): WriteSkillsResult {
  const src = skillsDir(srcOverride);
  const statePath = path.join(root, ".exodus", "state.json");
  const allowLegacyPrune = options.allowLegacyPrune ?? fs.existsSync(statePath);
  const previousManaged = getManagedSkills(root);
  const previousHashes = getSkillHashes(root);
  const now = options.now ?? new Date();
  const stamp = now.toISOString().replace(/[:.]/g, "-");

  const claudeDir = path.join(root, ".claude");
  const dest = path.join(claudeDir, "skills");
  // Check existing symlinks (including dangling ones) BEFORE mkdirSync so a
  // symlinked `.claude` or `.claude/skills` pointing outside the workspace is
  // refused up front.
  const realRoot = fs.realpathSync(root);
  for (const checkPath of [claudeDir, dest]) {
    const st = lstatOrNull(checkPath);
    if (!st) continue;
    if (st.isSymbolicLink()) {
      let resolved: string;
      try {
        resolved = fs.realpathSync(checkPath);
      } catch {
        throw new Error(`Refusing to follow dangling symlink at ${checkPath}`);
      }
      if (!isInsideDir(realRoot, resolved)) {
        throw new Error(`Refusing to write or prune skills outside the workspace root (${resolved})`);
      }
    }
  }
  fs.mkdirSync(dest, { recursive: true });
  const { realTarget: realDest } = assertPathWithinRoot(root, dest, ".claude/skills");

  const copySkill =
    options.copySkill ??
    ((from: string, to: string) => {
      fs.cpSync(from, to, { recursive: true });
    });
  const moveSkill =
    options.moveSkill ??
    ((from: string, to: string) => {
      fs.renameSync(from, to);
    });

  const bundled = fs
    .readdirSync(src, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && isSafeSkillName(entry.name))
    .map((entry) => entry.name);
  const stampText = channel === "beta" ? (text: string) => stampChannel(text, channel) : undefined;
  const expected = new Map(bundled.map((name) => [name, hashSkillDir(path.join(src, name), stampText)]));

  const hashes: Record<string, string> = {};
  const skippedLinks: string[] = [];
  const backups: SkillBackup[] = [];
  const leftAlone: SkillLeftAlone[] = [];

  /**
   * Writes one bundled skill into one folder. In `.claude/skills/` a bundled name is Exodus's: a copy the member
   * changed is backed up, then replaced. In a shared folder (`.agents/skills/`) a skill Exodus never wrote there is
   * someone else's and is left alone, unless it is byte for byte a copy Exodus shipped.
   */
  const writeOne = (folder: string, folderDir: string, name: string, shared: boolean): boolean => {
    const target = path.join(folderDir, name);
    if (path.dirname(target) !== folderDir) return false;
    const key = `${folder}/${name}`;
    const stat = lstatOrNull(target);
    // Never follow a member-placed symlink at the target skill path.
    if (stat?.isSymbolicLink()) {
      if (shared) leftAlone.push({ name, folder, reason: "other" });
      else skippedLinks.push(name);
      return false;
    }
    if (stat && !stat.isDirectory() && shared) {
      leftAlone.push({ name, folder, reason: "other" });
      return false;
    }
    if (stat?.isDirectory()) {
      const onDisk = hashSkillDir(target);
      const recorded = previousHashes[key];
      const ours = onDisk === expected.get(name) || onDisk === recorded || SHIPPED_SKILL_SHA256.has(onDisk);
      if (!ours) {
        if (shared && recorded === undefined) {
          leftAlone.push({ name, folder, reason: "other" });
          return false;
        }
        const dir = backupsDir(root, realRoot, backupTag(folder));
        if (!dir) {
          leftAlone.push({ name, folder, reason: "no-backup" });
          // Still ours: without its record the next run would take it for another tool's skill and never refresh it.
          if (recorded !== undefined) hashes[key] = recorded;
          return false;
        }
        const backupPath = uniqueBackupPath(dir, name, stamp, ".");
        fs.cpSync(target, backupPath, { recursive: true });
        backups.push({ name, folder, backupPath: path.relative(root, backupPath).split(path.sep).join("/") });
      }
    }
    // The new copy is made beside the old one first: a copy that fails (disk full, permissions) leaves the old skill.
    const staging = path.join(folderDir, `.${name}.exodus-new`);
    fs.rmSync(staging, { recursive: true, force: true });
    copySkill(path.join(src, name), staging);
    stampTree(staging, channel);
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(staging, target);
    hashes[key] = hashSkillDir(target);
    return true;
  };

  const written = bundled.filter((name) => writeOne(CLAUDE_SKILLS, dest, name, false)).sort();
  skippedLinks.sort();

  // Never prune or overwrite managedSkills if the bundle produced 0 skills.
  if (written.length === 0) {
    return {
      written: [],
      pruned: [],
      retiredMoves: [],
      skippedLinks,
      notMoved: [],
      folders: [],
      skippedFolders: [],
      backups,
      leftAlone,
      retiredOtherMoves: [],
    };
  }

  const folders = [CLAUDE_SKILLS];
  const skippedFolders: string[] = [];
  for (const folder of options.extraFolders ?? [AGENTS_SKILLS]) {
    const folderDir = sharedFolder(root, realRoot, folder);
    if (!folderDir) {
      skippedFolders.push(folder);
      continue;
    }
    folders.push(folder);
    for (const name of bundled) writeOne(folder, folderDir, name, true);
  }

  const bundledSet = new Set(written);
  const rawCandidates = previousManaged ?? (allowLegacyPrune ? LEGACY_RETIRED_SKILLS : []);
  const eligibleCandidates: string[] = [];
  for (const candidate of rawCandidates) {
    if (bundledSet.has(candidate)) continue;
    if (!safeExistingDir(dest, realDest, candidate)) continue;
    if (!eligibleCandidates.includes(candidate)) eligibleCandidates.push(candidate);
  }
  eligibleCandidates.sort();

  const pruned: string[] = [];
  const retiredMoves: RetiredSkillMove[] = [];
  const notMoved: string[] = [];

  const retiredDir = eligibleCandidates.length > 0 ? retiredSkillsDir(root, realRoot) : null;
  if (eligibleCandidates.length > 0 && !retiredDir) notMoved.push(...eligibleCandidates);
  const dateStamp = now.toISOString().slice(0, 10);
  if (retiredDir) {
    for (const candidate of eligibleCandidates) {
      const target = path.join(dest, candidate);
      const backupPath = uniqueBackupPath(retiredDir, candidate, dateStamp);
      try {
        moveSkill(target, backupPath);
      } catch {
        // A move that fails (a file held open, permissions, another disk) must
        // not stop the update: leave the skill where it is and keep it in
        // managedSkills so the next `exodus update` tries again.
        notMoved.push(candidate);
        continue;
      }
      pruned.push(candidate);
      retiredMoves.push({ name: candidate, backupPath });
    }
  }

  // A retired skill in an extra folder is moved only when Exodus wrote it there (it has a recorded hash).
  const retiredOtherMoves: RetiredSkillMove[] = [];
  for (const folder of folders.slice(1)) {
    const folderDir = path.join(root, folder);
    const realFolder = fs.realpathSync(folderDir);
    for (const [key, hash] of Object.entries(previousHashes)) {
      if (!key.startsWith(`${folder}/`)) continue;
      const name = key.slice(folder.length + 1);
      if (bundledSet.has(name) || !safeExistingDir(folderDir, realFolder, name)) continue;
      const dir = retiredSkillsDir(root, realRoot);
      const backupPath = dir ? uniqueBackupPath(dir, `${backupTag(folder)}-${name}`, dateStamp) : null;
      try {
        if (!backupPath) throw new Error("no retired-skills folder");
        moveSkill(path.join(folderDir, name), backupPath);
        retiredOtherMoves.push({ name: key, backupPath });
      } catch {
        hashes[key] = hash; // try again on the next update
      }
    }
  }

  // A folder not written this run (Grok Build not found this time, or a link out) keeps its records for the next run.
  for (const [key, hash] of Object.entries(previousHashes)) {
    if (!(key in hashes) && !folders.some((f) => key.startsWith(`${f}/`))) hashes[key] = hash;
  }

  setManagedSkills([...written, ...notMoved], root);
  setSkillHashes(hashes, root);
  return {
    written,
    pruned,
    retiredMoves,
    skippedLinks,
    notMoved,
    folders,
    skippedFolders,
    backups,
    leftAlone,
    retiredOtherMoves,
  };
}

export function writeSkills(
  root: string,
  srcOverride?: string,
  channel: Channel = getChannel(),
): string[] {
  return writeSkillsWithReport(root, srcOverride, channel).written;
}
