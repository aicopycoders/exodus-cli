import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** SHA-256 of a text, as hex. The hash `.exodus/*-written.sha256` and the shipped CLAUDE.md list use. */
export function sha256Text(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function sha256Bytes(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Files the computer makes on its own (Finder, Python): opening a skill must not make it look changed. */
const NOT_CONTENT = /^(\.DS_Store|Thumbs\.db|__pycache__|.*\.pyc)$/;

/**
 * Every plain file and link under `dir`, with paths relative to it and `/` between parts. A link counts by where it
 * points (never followed): a link the member added makes the skill theirs, so it is backed up before a refresh.
 */
function entriesUnder(dir: string, prefix = ""): Array<{ rel: string; link: boolean }> {
  const out: Array<{ rel: string; link: boolean }> = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (NOT_CONTENT.test(entry.name)) continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...entriesUnder(path.join(dir, entry.name), rel));
    else if (entry.isFile()) out.push({ rel, link: false });
    else if (entry.isSymbolicLink()) out.push({ rel, link: true });
  }
  return out;
}

/**
 * One hash for a skill folder: its file paths and each file's bytes, so a changed, added or removed file changes it.
 * `transform` rewrites a file's text before hashing, the way `stampTree` rewrites it on the beta channel; a file whose
 * text it leaves equal is hashed as its raw bytes, as `stampTree` leaves it on disk.
 */
export function hashSkillDir(dir: string, transform?: (text: string) => string): string {
  const all = createHash("sha256");
  for (const { rel, link } of entriesUnder(dir).sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0))) {
    const full = path.join(dir, ...rel.split("/"));
    if (link) {
      all.update(`${rel}\0link:${fs.readlinkSync(full)}\n`);
      continue;
    }
    let bytes = fs.readFileSync(full);
    if (transform) {
      const text = bytes.toString("utf8");
      const changed = transform(text);
      if (changed !== text) bytes = Buffer.from(changed, "utf8");
    }
    all.update(`${rel}\0${sha256Bytes(bytes)}\n`);
  }
  return all.digest("hex");
}
