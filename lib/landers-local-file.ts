import { isLocalPath } from './read-bytes.js';
import { constants, type BigIntStats } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { link, lstat, open, rename, unlink } from 'node:fs/promises';
import path from 'node:path';

const windows = process.platform === 'win32';
// Node has no O_NOFOLLOW on Windows; there the lstat before and after the read stands in for it.
const READ = windows ? 'r' : constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

/** Refuses a name that reaches another machine: `\\server\share`, `//server/share`, and the `\\?\` and `\\.\` forms. */
export function localFileName(name: string): string {
  if (!name.trim()) throw new Error('Choose a local file.');
  if (!isLocalPath(name)) throw new Error('Choose a file on this computer, not a network path.');
  return name;
}

/** `allowEmpty` keeps an empty file; `tooBig` replaces the size refusal's words. */
type ReadRules = { allowEmpty?: boolean; tooBig?: string };

async function regularFile(name: string, limit: number, rules: ReadRules) {
  const info = await lstat(localFileName(name), { bigint: true }).catch(() => {
    throw new Error(`File not found: ${path.basename(name)}`);
  });
  if (info.isSymbolicLink()) throw new Error('Choose the file itself, not a symbolic link.');
  if (!info.isFile()) throw new Error('Choose a regular file.');
  if (info.size === 0n && !rules.allowEmpty) throw new Error('The chosen file is empty.');
  if (info.size > BigInt(limit)) throw new Error(rules.tooBig ?? `The chosen file is over ${Math.floor(limit / 1024)} KiB.`);
  return info;
}

const same = (a: BigIntStats, b: BigIntStats) =>
  a.isFile() && a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mtimeNs === b.mtimeNs;

/**
 * Reads a member's local regular file once, up to `limit` bytes. A symbolic link, a network path, an empty file or
 * one that changes while it is read is refused.
 */
export async function readLocalBytes(name: string, limit: number, rules: ReadRules = {}): Promise<Buffer> {
  const before = await regularFile(name, limit, rules);
  const handle = await open(name, READ);
  try {
    const changed = () => new Error('The file changed while it was being read. Try again.');
    if (!same(await handle.stat({ bigint: true }), before)) throw changed();
    const bytes = Buffer.alloc(Number(before.size));
    for (let offset = 0; offset < bytes.length;) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) throw changed();
      offset += bytesRead;
    }
    if (!same(await handle.stat({ bigint: true }), before) || !same(await lstat(name, { bigint: true }), before)) throw changed();
    return bytes;
  } finally { await handle.close(); }
}

export async function readLocalText(name: string, limit: number): Promise<string> {
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await readLocalBytes(name, limit)); }
  catch (error) {
    if (error instanceof TypeError) throw new Error('The chosen file is not UTF-8 text.');
    throw error;
  }
}

export async function readLocalJson(name: string, limit: number): Promise<unknown> {
  const text = await readLocalText(name, limit);
  try { return JSON.parse(text); } catch { throw new Error(`Could not read JSON from ${path.basename(name)}.`); }
}

/** Stages a complete file beside its destination so it can be published in one step. */
async function stage(name: string, data: string | Uint8Array, mode: number) {
  const temp = path.join(path.dirname(name), `.${path.basename(name)}.pending-${randomUUID()}`);
  const handle = await open(temp, 'wx', mode);
  try { await handle.writeFile(data); await handle.sync(); }
  catch (error) { await handle.close(); await unlink(temp).catch(() => undefined); throw error; }
  await handle.close();
  return temp;
}

/**
 * Replaces a member's existing regular file with `text` in one step: the new bytes go to a temporary file that is
 * renamed over the name, so a symbolic link put there is replaced rather than followed. A link or network path is refused.
 */
export async function replaceLocalText(name: string, text: string): Promise<void> {
  const existing = await lstat(localFileName(name));
  if (existing.isSymbolicLink()) throw new Error('Choose the file itself, not a symbolic link.');
  if (!existing.isFile()) throw new Error('Choose a regular file to write.');
  const temp = await stage(name, text, existing.mode & 0o777);
  try { await rename(temp, name); } catch (error) { await unlink(temp).catch(() => undefined); throw error; }
}

/** Hard-link the complete staged file into place without replacing even a dangling symlink. */
export async function publishLocalFile(temp: string, name: string): Promise<void> {
  try { await link(temp, name); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error(`${path.basename(name)} already exists. Choose a new file for --out; nothing was replaced.`);
    throw error;
  }
}

export async function createLocalFile(name: string, data: string | Uint8Array): Promise<void> {
  localFileName(name);
  const temp = await stage(name, data, 0o644);
  try { await publishLocalFile(temp, name); }
  finally { await unlink(temp); }
}
