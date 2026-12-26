import { isLocalPath } from './read-bytes.js';
import { constants } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { link, lstat, open, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
const windows = process.platform === 'win32';
const READ = windows ? 'r' : constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
export function localFileName(name) {
    if (!name.trim())
        throw new Error('Choose a local file.');
    if (!isLocalPath(name))
        throw new Error('Choose a file on this computer, not a network path.');
    return name;
}
async function regularFile(name, limit, rules) {
    const info = await lstat(localFileName(name), { bigint: true }).catch(() => {
        throw new Error(`File not found: ${path.basename(name)}`);
    });
    if (info.isSymbolicLink())
        throw new Error('Choose the file itself, not a symbolic link.');
    if (!info.isFile())
        throw new Error('Choose a regular file.');
    if (info.size === 0n && !rules.allowEmpty)
        throw new Error('The chosen file is empty.');
    if (info.size > BigInt(limit))
        throw new Error(rules.tooBig ?? `The chosen file is over ${Math.floor(limit / 1024)} KiB.`);
    return info;
}
const same = (a, b) => a.isFile() && a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mtimeNs === b.mtimeNs;
export async function readLocalBytes(name, limit, rules = {}) {
    const before = await regularFile(name, limit, rules);
    const handle = await open(name, READ);
    try {
        const changed = () => new Error('The file changed while it was being read. Try again.');
        if (!same(await handle.stat({ bigint: true }), before))
            throw changed();
        const bytes = Buffer.alloc(Number(before.size));
        for (let offset = 0; offset < bytes.length;) {
            const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
            if (!bytesRead)
                throw changed();
            offset += bytesRead;
        }
        if (!same(await handle.stat({ bigint: true }), before) || !same(await lstat(name, { bigint: true }), before))
            throw changed();
        return bytes;
    }
    finally {
        await handle.close();
    }
}
export async function readLocalText(name, limit) {
    try {
        return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await readLocalBytes(name, limit));
    }
    catch (error) {
        if (error instanceof TypeError)
            throw new Error('The chosen file is not UTF-8 text.');
        throw error;
    }
}
export async function readLocalJson(name, limit) {
    const text = await readLocalText(name, limit);
    try {
        return JSON.parse(text);
    }
    catch {
        throw new Error(`Could not read JSON from ${path.basename(name)}.`);
    }
}
async function stage(name, data, mode) {
    const temp = path.join(path.dirname(name), `.${path.basename(name)}.pending-${randomUUID()}`);
    const handle = await open(temp, 'wx', mode);
    try {
        await handle.writeFile(data);
        await handle.sync();
    }
    catch (error) {
        await handle.close();
        await unlink(temp).catch(() => undefined);
        throw error;
    }
    await handle.close();
    return temp;
}
export async function replaceLocalText(name, text) {
    const existing = await lstat(localFileName(name));
    if (existing.isSymbolicLink())
        throw new Error('Choose the file itself, not a symbolic link.');
    if (!existing.isFile())
        throw new Error('Choose a regular file to write.');
    const temp = await stage(name, text, existing.mode & 0o777);
    try {
        await rename(temp, name);
    }
    catch (error) {
        await unlink(temp).catch(() => undefined);
        throw error;
    }
}
export async function publishLocalFile(temp, name) {
    try {
        await link(temp, name);
    }
    catch (error) {
        if (error.code === 'EEXIST')
            throw new Error(`${path.basename(name)} already exists. Choose a new file for --out; nothing was replaced.`);
        throw error;
    }
}
export async function createLocalFile(name, data) {
    localFileName(name);
    const temp = await stage(name, data, 0o644);
    try {
        await publishLocalFile(temp, name);
    }
    finally {
        await unlink(temp);
    }
}
