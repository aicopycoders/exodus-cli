import fs from "node:fs";
import path from "node:path";

// Path checks for the skill writer (scaffold-skills.ts): nothing is written through a link out of the workspace.

export function isSafeSkillName(name: string): boolean {
  return (
    name.length > 0 &&
    name !== "." &&
    name !== ".." &&
    !name.includes("/") &&
    !name.includes("\\") &&
    !name.includes("\0")
  );
}

export function isInsideDir(parentReal: string, childReal: string): boolean {
  return childReal.startsWith(parentReal + path.sep);
}

export function assertPathWithinRoot(root: string, targetPath: string, label: string): { realRoot: string; realTarget: string } {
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
export function retiredSkillsDir(root: string, realRoot: string): string | null {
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

export function uniqueBackupPath(retiredDir: string, skillName: string, dateStamp: string, sep = "-"): string {
  const base = path.join(retiredDir, `${skillName}${sep}${dateStamp}`);
  if (!fs.existsSync(base)) return base;
  for (let i = 2; ; i++) {
    const candidate = `${base}-${i}`;
    if (!fs.existsSync(candidate)) return candidate;
  }
}

export function safeExistingDir(dest: string, realDest: string, name: string): boolean {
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

/** False when the folder cannot be made (a read-only parent): the caller skips it instead of stopping the update. */
function tryMkdir(dir: string): boolean {
  try {
    fs.mkdirSync(dir);
    return true;
  } catch {
    return false;
  }
}

export function lstatOrNull(p: string): fs.Stats | null {
  try {
    return fs.lstatSync(p);
  } catch {
    return null;
  }
}

/**
 * An extra skill folder such as `.agents/skills`, made if missing, or null when a part of it is not a folder or is a
 * link that leaves the workspace (another tool may link `.agents` to the member's home folder: never written through).
 */
export function sharedFolder(root: string, realRoot: string, folder: string): string | null {
  let dir = root;
  for (const part of folder.split("/")) {
    dir = path.join(dir, part);
    const stat = lstatOrNull(dir);
    if (!stat) {
      if (!tryMkdir(dir)) return null;
      continue;
    }
    if (stat.isSymbolicLink()) {
      try {
        if (!isInsideDir(realRoot, fs.realpathSync(dir)) || !fs.statSync(dir).isDirectory()) return null;
      } catch {
        return null;
      }
      continue;
    }
    if (!stat.isDirectory()) return null;
  }
  return dir;
}

/**
 * `root/<parts...>`, each part made if missing, or null when a part is a link or not a folder: files Exodus keeps for
 * itself (`.exodus/...`) are never written through a link out of the workspace.
 */
export function realDir(root: string, realRoot: string, parts: readonly string[]): string | null {
  let dir = root;
  for (const part of parts) {
    dir = path.join(dir, part);
    const stat = lstatOrNull(dir);
    if (!stat) {
      if (!tryMkdir(dir)) return null;
      continue;
    }
    if (stat.isSymbolicLink() || !stat.isDirectory()) return null;
  }
  return isInsideDir(realRoot, fs.realpathSync(dir)) ? dir : null;
}

/** `.exodus/backups/<sub>/` (or `.exodus/backups/` with no sub), made if missing, or null as realDir says. */
export function backupsDir(root: string, realRoot: string, sub?: string): string | null {
  return realDir(root, realRoot, [".exodus", "backups", ...(sub ? [sub] : [])]);
}
