// Writes exodus/lib/shipped-hashes.ts: the SHA-256 of every workspace CLAUDE.md and PIPELINES.md in git history (as
// is and as the beta channel stamps it), and of every bundled skill folder in the stable `latest` releases below. `exodus update`
// uses them to tell a file an old CLI wrote (replaced quietly) from one the member changed (copied to
// .exodus/backups/ first). Run from the repo root with full git history:
//   npx tsx exodus/scripts/shipped-hashes.ts
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { stampChannel } from "../lib/channel.js";
import { hashSkillDir, sha256Text } from "../lib/skill-hash.js";

/** Each stable `latest` the members ran, and the release commit its package was built from (exodus/package.json). */
const RELEASES: ReadonlyArray<{ version: string; commit: string }> = [
  { version: "2026.8.1100", commit: "779a86e8dc" },
  { version: "2026.8.1200", commit: "04e1f6596c" },
  { version: "2026.8.1400", commit: "a7067f5451" },
  { version: "2026.8.1600", commit: "58a04d3935" },
  { version: "2026.9.200", commit: "fc139a9d69" },
  { version: "2026.9.1400", commit: "12ef7296a8" },
  { version: "2026.9.2000", commit: "e4f1d0ce8d" },
  { version: "2026.10.1200", commit: "f2b3ad482d" },
  { version: "2026.10.1700", commit: "1fbda24d77" },
  { version: "2026.10.2100", commit: "48d96c0cdd" },
  { version: "2026.11.1100", commit: "52d61d3f76" },
  { version: "2026.11.3000", commit: "9087944913" },
];

const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "..");
const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: repoRoot, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });

function guideHashes(name: string): string[] {
  const out = new Set<string>();
  for (const commit of git("log", "--full-history", "--format=%H", "--", `workspace/${name}`).split("\n").filter(Boolean)) {
    let text: string;
    try {
      text = git("show", `${commit}:workspace/${name}`);
    } catch {
      continue; // the commit removed the file
    }
    out.add(sha256Text(text));
    out.add(sha256Text(stampChannel(text, "beta")));
  }
  return [...out].sort();
}

/** The skills folder as bundle-assets.mjs copies it: no `exodus-video/scripts`, no Python caches. */
function dropUnbundled(skillsDir: string): void {
  fs.rmSync(path.join(skillsDir, "exodus-video", "scripts"), { recursive: true, force: true });
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory() && entry.name === "__pycache__") fs.rmSync(p, { recursive: true, force: true });
      else if (entry.isDirectory()) walk(p);
      else if (entry.name.endsWith(".pyc")) fs.rmSync(p, { force: true });
    }
  };
  walk(skillsDir);
}

function skillHashes(): string[] {
  const out = new Set<string>();
  for (const { commit } of RELEASES) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "exodus-shipped-"));
    try {
      const tar = execFileSync("git", ["archive", commit, "workspace/.claude/skills"], {
        cwd: repoRoot,
        maxBuffer: 256 * 1024 * 1024,
      });
      execFileSync("tar", ["-x", "-C", tmp], { input: tar });
      const skills = path.join(tmp, "workspace", ".claude", "skills");
      dropUnbundled(skills);
      for (const entry of fs.readdirSync(skills, { withFileTypes: true })) {
        if (entry.isDirectory()) out.add(hashSkillDir(path.join(skills, entry.name)));
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
  return [...out].sort();
}

const list = (hashes: string[]) => hashes.map((h) => `  "${h}",`).join("\n");
const releases = RELEASES.map((r) => `  { version: "${r.version}", commit: "${r.commit}" },`).join("\n");
const body = `// Made by exodus/scripts/shipped-hashes.ts from git. Do not edit by hand: run the script again.

/** The stable \`latest\` releases whose bundled skills are listed below. */
export const SHIPPED_RELEASES: ReadonlyArray<{ version: string; commit: string }> = [
${releases}
];

/** SHA-256 of every workspace CLAUDE.md in git history, as is and as the beta channel stamps it. */
export const SHIPPED_CLAUDE_MD_SHA256: ReadonlySet<string> = new Set([
${list(guideHashes("CLAUDE.md"))}
]);

/** SHA-256 of every workspace PIPELINES.md in git history, as is and as the beta channel stamps it. */
export const SHIPPED_PIPELINES_MD_SHA256: ReadonlySet<string> = new Set([
${list(guideHashes("PIPELINES.md"))}
]);

/** hashSkillDir of every bundled skill folder in SHIPPED_RELEASES. */
export const SHIPPED_SKILL_SHA256: ReadonlySet<string> = new Set([
${list(skillHashes())}
]);
`;
fs.writeFileSync(path.join(repoRoot, "exodus", "lib", "shipped-hashes.ts"), body);
console.log("wrote exodus/lib/shipped-hashes.ts");
