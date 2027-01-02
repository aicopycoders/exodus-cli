import fs from "node:fs";
import path from "node:path";
import { referencesDir, docsDir, templatesDir } from "./assets.js";
import { getChannel, stampChannel, type Channel } from "./channel.js";
import { ensureGitignoreLine } from "./env-write.js";
import { stampTree } from "./scaffold-skills.js";
import { backupsDir, lstatOrNull, uniqueBackupPath } from "./scaffold-paths.js";
import { SHIPPED_CLAUDE_MD_SHA256, SHIPPED_PIPELINES_MD_SHA256 } from "./shipped-hashes.js";
import { sha256Text } from "./skill-hash.js";

// The skill writer lives in scaffold-skills.ts; these names stay importable from here.
export {
  LEGACY_RETIRED_SKILLS,
  writeSkills,
  writeSkillsWithReport,
  type RetiredSkillMove,
  type WriteSkillsOptions,
  type WriteSkillsResult,
} from "./scaffold-skills.js";

// Comment-only .env — never ships a secret. The dashboard's "Copy .env block"
// fills the real values in below the marker line.
export const ENV_SCAFFOLD = `# Exodus config — paste your dashboard .env block below this line.
# If setup asks for a key, use Settings -> Developers -> "Copy .env block".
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

/** What the CLI and the agent write under `.exodus/` for themselves: the command log, and a feedback summary before it is sent. */
const LOCAL_FILES = [".exodus/cli-log.json", ".exodus/tmp/"];

export function ensureGitignore(root: string): void {
  const giPath = path.join(root, ".gitignore");
  const lines = fs.existsSync(giPath)
    ? fs.readFileSync(giPath, "utf8").split("\n")
    : ["node_modules/", "output/*", "!output/.gitkeep"];
  if (!lines.some((l) => l.trim() === ".env")) lines.push(".env");
  fs.writeFileSync(giPath, lines.join("\n").replace(/\n+$/, "") + "\n");
  for (const line of LOCAL_FILES) ensureGitignoreLine(root, line);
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
  /** Relative path under root where an AGENTS.md Exodus did not write was backed up, if any. */
  agentsMdBackup: string | null;
  /** Guide files with the member's own lines that were left as they are: `.exodus/backups/` could not be made. */
  leftAlone: string[];
}

function isBundledDoc(existing: string, bundledRaw: string): boolean {
  return (
    existing === bundledRaw ||
    existing === stampChannel(bundledRaw, "latest") ||
    existing === stampChannel(bundledRaw, "beta")
  );
}

/**
 * The guide files the member may edit, each with the hash of the copy the CLI last wrote (COP-894 landing). The
 * bundled text changes between versions, so "differs from this version's copy" alone would back up a file the member
 * never touched on every update. A file matching what we last wrote, or any CLAUDE.md an older CLI shipped
 * (SHIPPED_CLAUDE_MD_SHA256: folders an old `latest` wrote have no hash file), is ours to replace; only one that
 * differs from all of them was changed by the member, and a copy goes to `.exodus/backups/` first.
 */
const GUIDE_FILES: Readonly<Record<string, { written: string; shipped: ReadonlySet<string> }>> = {
  "CLAUDE.md": { written: path.join(".exodus", "claude-md-written.sha256"), shipped: SHIPPED_CLAUDE_MD_SHA256 },
  "PIPELINES.md": { written: path.join(".exodus", "pipelines-md-written.sha256"), shipped: SHIPPED_PIPELINES_MD_SHA256 },
  "AGENTS.md": { written: path.join(".exodus", "agents-md-written.sha256"), shipped: new Set() },
};

function lastWritten(root: string, hashFile: string): string | null {
  try {
    return fs.readFileSync(path.join(root, hashFile), "utf8").trim() || null;
  } catch {
    return null;
  }
}

function recordWritten(root: string, hashFile: string, written: string): void {
  // Only into a real `.exodus` folder: never through a link out of the workspace.
  const dir = path.join(root, ".exodus");
  const stat = lstatOrNull(dir);
  if (!stat) fs.mkdirSync(dir);
  else if (stat.isSymbolicLink() || !stat.isDirectory()) return;
  const file = path.join(root, hashFile);
  fs.rmSync(file, { force: true }); // a link left at this name is replaced, never written through
  fs.writeFileSync(file, `${sha256Text(written)}\n`);
}

/** The text a file shows (through a link too), or null when it cannot be read (a broken link). */
function readShown(p: string): string | null {
  try {
    return fs.readFileSync(p, "utf8");
  } catch {
    return null;
  }
}

/** A link to another guide file in this folder (`AGENTS.md -> CLAUDE.md`): that file is backed up on its own. */
function linksToGuideHere(destPath: string, realRoot: string): boolean {
  try {
    const real = fs.realpathSync(destPath);
    return path.dirname(real) === realRoot && path.basename(real) in GUIDE_FILES;
  } catch {
    return false;
  }
}

// Workspace orientation docs (AGENTS.md, CLAUDE.md, PIPELINES.md) — the in-folder operating
// context every agent reads while working. Overwrite on refresh, like skills,
// after backing up member-customized guides under .exodus/backups/.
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
    return { written: [], claudeMdBackup: null, agentsMdBackup: null, leftAlone: [] }; // no bundled docs — nothing to write
  }
  if (!fs.existsSync(src)) return { written: [], claudeMdBackup: null, agentsMdBackup: null, leftAlone: [] };
  // Gemini imports the same guide as Codex. Never replace a custom entry point or a link.
  const realRoot = fs.realpathSync(root);
  const gemini = path.join(root, "GEMINI.md");
  if (fs.existsSync(path.join(src, "AGENTS.md")) && !lstatOrNull(gemini)) {
    fs.writeFileSync(gemini, "@AGENTS.md\n", { flag: "wx" });
  }
  const names: string[] = [];
  const leftAlone: string[] = [];
  const backups: Record<string, string | null> = {};
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
    const content = fs.readFileSync(path.join(src, entry.name), "utf8");
    const destPath = path.join(root, entry.name);
    const guide = GUIDE_FILES[entry.name];
    // lstat first: a guide file may be a link (`AGENTS.md -> CLAUDE.md`, or to a file outside this folder). Nothing is
    // ever written through a link: the text it shows is backed up when it is not ours, then the link is replaced.
    const stat = lstatOrNull(destPath);
    const isLink = stat?.isSymbolicLink() === true;
    const existing = guide && stat && !(isLink && linksToGuideHere(destPath, realRoot)) ? readShown(destPath) : null;
    if (guide && existing !== null) {
      const hash = sha256Text(existing);
      if (!isBundledDoc(existing, content) && hash !== lastWritten(root, guide.written) && !guide.shipped.has(hash)) {
        const backupDir = backupsDir(root, realRoot);
        if (!backupDir) {
          // No real `.exodus/backups/` here: keep the member's file as it is rather than lose their lines.
          leftAlone.push(entry.name);
          continue;
        }
        const stamp = now.toISOString().replace(/[:.]/g, "-");
        const backupName = path.basename(uniqueBackupPath(backupDir, entry.name, stamp, "."));
        fs.writeFileSync(path.join(backupDir, backupName), existing, "utf8");
        backups[entry.name] = path.posix.join(".exodus", "backups", backupName);
      }
    }
    if (isLink) fs.rmSync(destPath);
    const written = stampChannel(content, channel);
    fs.writeFileSync(destPath, written);
    if (guide) recordWritten(root, guide.written, written);
    names.push(entry.name);
  }
  return {
    written: names.sort(),
    claudeMdBackup: backups["CLAUDE.md"] ?? null,
    agentsMdBackup: backups["AGENTS.md"] ?? null,
    leftAlone,
  };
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
