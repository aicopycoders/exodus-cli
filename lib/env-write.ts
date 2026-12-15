import { pkgRef } from "./channel.js";
import fs from "node:fs";
import path from "node:path";
import { parseEnvFile } from "./client.js";
import { pendingDir } from "./device-login.js";
import { upsertEnvVars } from "./keys-sync.js";

/**
 * The `.env` side of `exodus setup`. The key is written to the file and read from it; it is never printed, logged or
 * returned in anything a command prints (only its last 4 characters are).
 */

export const KEY_NAMES = ["EXODUS_API_KEY", "VAD_API_KEY"] as const;
export type KeyName = (typeof KEY_NAMES)[number];

export interface FolderKey {
  /** The line it came from: the CLI reads EXODUS_API_KEY first, then the old VAD_API_KEY name. */
  name: KeyName;
  key: string;
  apiUrl: string | null;
  /** True when the address is a line of the same `.env` as the key; false when it comes from the environment. */
  apiUrlInFile: boolean;
}

export function envPathOf(root: string): string {
  return path.join(root, ".env");
}

/**
 * The key this folder's `.env` holds, read exactly as client.ts reads it (the last line of a name wins), or null when
 * there is none. Its server: the `.env` line, else the shell's EXODUS_API_URL or CONVEX_SITE_URL.
 */
export function readFolderKey(root: string, env: NodeJS.ProcessEnv = process.env): FolderKey | null {
  const vars = folderVars(root);
  const name = KEY_NAMES.find((n) => vars[n] !== undefined);
  if (!name || !vars[name]) return null;
  const apiUrlInFile = (vars.EXODUS_API_URL ?? vars.CONVEX_SITE_URL) !== undefined;
  return { name, key: vars[name], apiUrl: apiUrlOf(vars, env), apiUrlInFile };
}

/** The server this folder talks to, with or without a key in `.env` yet. */
export function readFolderApiUrl(root: string, env: NodeJS.ProcessEnv = process.env): string | null {
  return apiUrlOf(folderVars(root), env);
}

function folderVars(root: string): Record<string, string> {
  try {
    return parseEnvFile(fs.readFileSync(envPathOf(root), "utf8"));
  } catch {
    return {};
  }
}

function apiUrlOf(vars: Record<string, string>, env: NodeJS.ProcessEnv): string | null {
  const apiUrl = vars.EXODUS_API_URL ?? vars.CONVEX_SITE_URL ?? env.EXODUS_API_URL ?? env.CONVEX_SITE_URL ?? "";
  return apiUrl ? apiUrl.replace(/\/+$/, "") : null;
}

/** "…abcd": the only part of a key a command ever shows. */
export function lastFour(key: string): string {
  return `…${key.slice(-4)}`;
}

function lineName(line: string): string | null {
  const t = line.trim();
  if (!t || t.startsWith("#")) return null;
  const eq = t.indexOf("=");
  return eq > 0 ? t.slice(0, eq).trim() : null;
}

/** Removes every `NAME=` line of `drop`, and every line after the first of `dedupe`. Comments stay. */
function pruneEnvLines(file: string, drop: readonly string[], dedupe: readonly string[]): void {
  let content: string;
  try {
    content = fs.readFileSync(file, "utf8");
  } catch {
    return;
  }
  const lines = content.split(/\r?\n/);
  const seen = new Set<string>();
  const kept = lines.filter((l) => {
    const name = lineName(l);
    if (name === null) return true;
    if (drop.includes(name)) return false;
    if (!dedupe.includes(name)) return true;
    if (seen.has(name)) return false;
    seen.add(name);
    return true;
  });
  if (kept.length !== lines.length) fs.writeFileSync(file, kept.join("\n"));
}

/** Mode 600 on POSIX: only the member can read the file that holds the key. */
export function tightenEnv(file: string): void {
  if (process.platform === "win32") return;
  try {
    fs.chmodSync(file, 0o600);
  } catch {
    // A filesystem without POSIX modes; doctor reports the mode.
  }
}

/**
 * Writes the new key and its server into `.env`, keeping every other line. A dead key on the old `VAD_API_KEY` line
 * is removed, never commented out with its value (it would stay a secret on disk nobody uses).
 */
export function writeKey(root: string, key: string, apiUrl: string, dead: FolderKey | null): void {
  const file = envPathOf(root);
  upsertEnvVars(file, { EXODUS_API_KEY: key, EXODUS_API_URL: apiUrl });
  // upsert sets the first line of each name; the client reads the last, so a later copy must not outlive it.
  pruneEnvLines(file, dead && dead.name !== "EXODUS_API_KEY" ? [dead.name] : [], ["EXODUS_API_KEY", "EXODUS_API_URL"]);
  tightenEnv(file);
}

/** Another Exodus key line next to the one in use (threat 17): its name and last 4, to tell the member. */
export function otherKeyLine(root: string): { name: KeyName; lastFour: string } | null {
  const vars = folderVars(root);
  const used = vars.EXODUS_API_KEY;
  const old = vars.VAD_API_KEY;
  if (!used || !old || old === used) return null;
  return { name: "VAD_API_KEY", lastFour: lastFour(old) };
}

/** Adds one line to `.gitignore` when it is not there yet. */
export function ensureGitignoreLine(root: string, line: string): void {
  const file = path.join(root, ".gitignore");
  if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) return; // never written through a link
  const content = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  if (content.split(/\r?\n/).some((l) => l.trim() === line)) return;
  const body = content.replace(/\n+$/, "");
  fs.writeFileSync(file, `${body ? `${body}\n` : ""}${line}\n`);
}

/** Why a key cannot be saved in this folder, or null. Checked before a sign-in starts, so no key is made for nothing. */
export function folderProblem(root: string): string | null {
  if (fs.lstatSync(path.join(root, ".env"), { throwIfNoEntry: false })?.isSymbolicLink()) {
    return `.env here is a link to another file, so setup does not write a key into it. Make .env a plain file in this folder, then run npx ${pkgRef()} setup again.`;
  }
  const exodus = fs.lstatSync(path.join(root, ".exodus"), { throwIfNoEntry: false });
  if (exodus && (!exodus.isDirectory() || !pendingDir(root))) {
    return `.exodus here is a link or not a folder, so setup cannot keep the sign-in. Make it a plain folder, then run npx ${pkgRef()} setup again.`;
  }
  return null;
}

export function sameHost(a: string, b: string): boolean {
  try {
    return new URL(a).host === new URL(b).host;
  } catch {
    return false;
  }
}
