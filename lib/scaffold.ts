import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { skillsDir, referencesDir, docsDir, templatesDir } from "./assets.js";
import { getChannel, stampChannel, type Channel } from "./channel.js";
import { getManagedSkills, setManagedSkills } from "./state.js";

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

function isSafeSkillName(name: string): boolean {
  return (
    name.length > 0 &&
    name !== "." &&
    name !== ".." &&
    !name.includes("/") &&
    !name.includes("\\") &&
    !name.includes("\0")
  );
}

function isInsideDir(parentReal: string, childReal: string): boolean {
  return childReal.startsWith(parentReal + path.sep);
}

function assertPathWithinRoot(root: string, targetPath: string, label: string): { realRoot: string; realTarget: string } {
  const realRoot = fs.realpathSync(root);
  const realTarget = fs.realpathSync(targetPath);
  if (!isInsideDir(realRoot, realTarget)) {
    throw new Error(`Refusing to modify ${label} outside the workspace root (${realTarget})`);
  }
  return { realRoot, realTarget };
}

/**
 * `.exodus/retired-skills/`, made if missing, or null when it (or `.exodus`) is
 * a link or not a plain folder: retired skills are only ever moved to a real
 * folder inside the workspace, and nothing is created anywhere else.
 */
function retiredSkillsDir(root: string, realRoot: string): string | null {
  const exodusDir = path.join(root, ".exodus");
  const retiredDir = path.join(exodusDir, "retired-skills");
  for (const dir of [exodusDir, retiredDir]) {
    let stat: fs.Stats | null = null;
    try {
      stat = fs.lstatSync(dir);
    } catch {
      stat = null;
    }
    if (!stat) {
      fs.mkdirSync(dir);
      continue;
    }
    if (stat.isSymbolicLink() || !stat.isDirectory()) return null;
  }
  return isInsideDir(realRoot, fs.realpathSync(retiredDir)) ? retiredDir : null;
}

function uniqueBackupPath(retiredDir: string, skillName: string, dateStamp: string): string {
  const base = path.join(retiredDir, `${skillName}-${dateStamp}`);
  if (!fs.existsSync(base)) return base;
  for (let i = 2; ; i++) {
    const candidate = `${base}-${i}`;
    if (!fs.existsSync(candidate)) return candidate;
  }
}

function safeExistingDir(dest: string, realDest: string, name: string): boolean {
  if (!isSafeSkillName(name)) return false;
  const target = path.join(dest, name);
  if (path.dirname(target) !== dest) return false;
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(target);
  } catch {
    return false;
  }
  if (stat.isSymbolicLink() || !stat.isDirectory()) return false;
  try {
    return isInsideDir(realDest, fs.realpathSync(target));
  } catch {
    return false;
  }
}

// Comment-only .env — never ships a secret. The dashboard's "Copy .env block"
// fills the real values in below the marker line.
export const ENV_SCAFFOLD = `# Exodus config — paste your dashboard .env block below this line.
# Get it from your Exodus dashboard -> Settings -> Claude Code -> "Copy .env block".
# ONE key covers every brand you own; switch brands with brand subfolders or
# \`npx @aicopycoders/exodus brand use <slug>\`, never by editing this file.
`;

export function writeEnvScaffold(
  root: string,
  channel: Channel = getChannel(),
): { created: boolean } {
  const envPath = path.join(root, ".env");
  if (fs.existsSync(envPath)) return { created: false };
  fs.writeFileSync(envPath, stampChannel(ENV_SCAFFOLD, channel), { mode: 0o600 });
  if (process.platform !== "win32") {
    try {
      fs.chmodSync(envPath, 0o600);
    } catch {
      // Ignore chmod errors on filesystems that do not support POSIX modes.
    }
  }
  return { created: true };
}

// Beta installs re-tag every `npx @aicopycoders/exodus` in what they scaffold —
// an untagged command in the workspace docs/skills would re-resolve to `latest`
// and silently swap a beta workspace onto the prod CLI (issue #514).
function stampTree(dir: string, channel: Channel): void {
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

export function ensureGitignore(root: string): void {
  const giPath = path.join(root, ".gitignore");
  const lines = fs.existsSync(giPath)
    ? fs.readFileSync(giPath, "utf8").split("\n")
    : ["node_modules/", "output/*", "!output/.gitkeep"];
  if (!lines.some((l) => l.trim() === ".env")) lines.push(".env");
  fs.writeFileSync(giPath, lines.join("\n").replace(/\n+$/, "") + "\n");
}

export interface WriteSkillsOptions {
  /** Allow legacy retired-skill pruning when `managedSkills` is absent (true only for pre-existing Exodus workspaces). */
  allowLegacyPrune?: boolean;
  /** Override date used in `.exodus/retired-skills/<name>-<date>/` backup folder names. */
  now?: Date;
  /** Internal test seams for simulating mid-write or mid-prune I/O failures. */
  copySkill?: (srcPath: string, targetPath: string) => void;
  moveSkill?: (fromPath: string, toPath: string) => void;
}

export interface RetiredSkillMove {
  name: string;
  backupPath: string;
}

export interface WriteSkillsResult {
  written: string[];
  pruned: string[];
  retiredMoves: RetiredSkillMove[];
  /** Bundled skill names the member has replaced with a link of their own: left as they are, not refreshed. */
  skippedLinks: string[];
  /** Retired skills that could not be moved this run: left in place and kept in managedSkills to retry next run. */
  notMoved: string[];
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

  const claudeDir = path.join(root, ".claude");
  const dest = path.join(claudeDir, "skills");
  // Check existing symlinks (including dangling ones) BEFORE mkdirSync so a
  // symlinked `.claude` or `.claude/skills` pointing outside the workspace is
  // refused up front.
  const realRoot = fs.realpathSync(root);
  for (const checkPath of [claudeDir, dest]) {
    let st: fs.Stats | null = null;
    try {
      st = fs.lstatSync(checkPath);
    } catch {
      st = null;
    }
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

  const written: string[] = [];
  const skippedLinks: string[] = [];
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (!entry.isDirectory() || !isSafeSkillName(entry.name)) continue;
    const target = path.join(dest, entry.name);
    if (path.dirname(target) !== dest) continue;
    // Never follow a member-placed symlink at the target skill path.
    let existingStat: fs.Stats | null = null;
    try {
      existingStat = fs.lstatSync(target);
    } catch {
      existingStat = null;
    }
    if (existingStat?.isSymbolicLink()) {
      skippedLinks.push(entry.name);
      continue;
    }
    fs.rmSync(target, { recursive: true, force: true }); // refresh = overwrite
    copySkill(path.join(src, entry.name), target);
    stampTree(target, channel);
    written.push(entry.name);
  }
  written.sort();
  skippedLinks.sort();

  // Never prune or overwrite managedSkills if the bundle produced 0 skills.
  if (written.length === 0) {
    return { written: [], pruned: [], retiredMoves: [], skippedLinks, notMoved: [] };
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
  if (retiredDir) {
    const dateStamp = (options.now ?? new Date()).toISOString().slice(0, 10);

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

  setManagedSkills([...written, ...notMoved], root);
  return { written, pruned, retiredMoves, skippedLinks, notMoved };
}

export function writeSkills(
  root: string,
  srcOverride?: string,
  channel: Channel = getChannel(),
): string[] {
  return writeSkillsWithReport(root, srcOverride, channel).written;
}

export function writeReferences(
  root: string,
  srcOverride?: string,
  channel: Channel = getChannel(),
): void {
  let src: string;
  try {
    src = referencesDir(srcOverride);
  } catch {
    return; // references are optional
  }
  if (!fs.existsSync(src)) return;
  const dest = path.join(root, "references");
  fs.rmSync(dest, { recursive: true, force: true });
  fs.cpSync(src, dest, { recursive: true });
  stampTree(dest, channel);
}

export interface WriteDocsResult {
  written: string[];
  /** Relative path under root where a customized CLAUDE.md was backed up, if any (D-F4). */
  claudeMdBackup: string | null;
}

function isBundledClaudeMd(existing: string, bundledRaw: string): boolean {
  return (
    existing === bundledRaw ||
    existing === stampChannel(bundledRaw, "latest") ||
    existing === stampChannel(bundledRaw, "beta")
  );
}

/**
 * The CLAUDE.md the CLI last wrote here, by hash (COP-894 landing). The bundled CLAUDE.md changes between versions, so
 * "differs from this version's copy" alone would back up a file the member never touched on every update. A file
 * matching what we last wrote is ours to replace; only one that differs from both was changed by the member.
 */
const CLAUDE_MD_WRITTEN = path.join(".exodus", "claude-md-written.sha256");
const sha256Of = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

function lastWrittenClaudeMd(root: string): string | null {
  try {
    return fs.readFileSync(path.join(root, CLAUDE_MD_WRITTEN), "utf8").trim() || null;
  } catch {
    return null;
  }
}

function recordWrittenClaudeMd(root: string, written: string): void {
  fs.mkdirSync(path.join(root, ".exodus"), { recursive: true });
  fs.writeFileSync(path.join(root, CLAUDE_MD_WRITTEN), `${sha256Of(written)}\n`);
}

// Workspace orientation docs (CLAUDE.md, PIPELINES.md) — the in-folder operating
// context Claude/operators read while working. Overwrite on refresh, like skills,
// after backing up any member-customized CLAUDE.md under .exodus/backups/.
export function writeDocsWithReport(
  root: string,
  srcOverride?: string,
  channel: Channel = getChannel(),
  now: Date = new Date(),
): WriteDocsResult {
  let src: string;
  try {
    src = docsDir(srcOverride);
  } catch {
    return { written: [], claudeMdBackup: null }; // no bundled docs — nothing to write
  }
  if (!fs.existsSync(src)) return { written: [], claudeMdBackup: null };
  const names: string[] = [];
  let claudeMdBackup: string | null = null;
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
    const content = fs.readFileSync(path.join(src, entry.name), "utf8");
    const destPath = path.join(root, entry.name);
    if (entry.name === "CLAUDE.md" && fs.existsSync(destPath)) {
      const existing = fs.readFileSync(destPath, "utf8");
      if (!isBundledClaudeMd(existing, content) && sha256Of(existing) !== lastWrittenClaudeMd(root)) {
        const stamp = now.toISOString().replace(/[:.]/g, "-");
        const backupDir = path.join(root, ".exodus", "backups");
        fs.mkdirSync(backupDir, { recursive: true });
        const backupName = `CLAUDE.md.${stamp}`;
        fs.writeFileSync(path.join(backupDir, backupName), existing, "utf8");
        claudeMdBackup = path.posix.join(".exodus", "backups", backupName);
      }
    }
    const written = stampChannel(content, channel);
    fs.writeFileSync(destPath, written);
    if (entry.name === "CLAUDE.md") recordWrittenClaudeMd(root, written);
    names.push(entry.name);
  }
  return { written: names.sort(), claudeMdBackup };
}

export function writeDocs(
  root: string,
  srcOverride?: string,
  channel: Channel = getChannel(),
): string[] {
  return writeDocsWithReport(root, srcOverride, channel).written;
}

// The member's own taste file, seeded from the bundled template. Written once
// and never refreshed — unlike the docs above, everything in it is hand-written
// by the member, so a refresh would erase the work.
export function writeStandards(
  root: string,
  srcOverride?: string,
  channel: Channel = getChannel(),
): { created: boolean } {
  const dest = path.join(root, "STANDARDS.md");
  if (fs.existsSync(dest)) return { created: false };
  let src: string;
  try {
    src = templatesDir(srcOverride);
  } catch {
    return { created: false }; // no bundled templates
  }
  const template = path.join(src, "STANDARDS.md");
  if (!fs.existsSync(template)) return { created: false };
  fs.writeFileSync(dest, stampChannel(fs.readFileSync(template, "utf8"), channel));
  return { created: true };
}

export function ensureBaseDirs(root: string): void {
  const out = path.join(root, "output");
  fs.mkdirSync(out, { recursive: true });
  const keep = path.join(out, ".gitkeep");
  if (!fs.existsSync(keep)) fs.writeFileSync(keep, "");
  fs.mkdirSync(path.join(root, "state"), { recursive: true });
  fs.mkdirSync(path.join(root, "inputs"), { recursive: true });
  const exodusDir = path.join(root, ".exodus");
  fs.mkdirSync(exodusDir, { recursive: true });
  const statePath = path.join(exodusDir, "state.json");
  if (!fs.existsSync(statePath)) {
    // A new workspace starts with an empty managedSkills list, so a set-up that
    // stops before its skills are written is never read as a pre-tracking
    // workspace (which would run LEGACY_RETIRED_SKILLS on the member's folders).
    fs.writeFileSync(statePath, JSON.stringify({ layoutVersion: 2, managedSkills: [] }, null, 2) + "\n");
  }
}
