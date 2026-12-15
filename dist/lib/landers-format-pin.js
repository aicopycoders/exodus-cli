import { requireLocalPath } from './read-bytes.js';
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { link, lstat, mkdir, open, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { findParentRoot } from './layout.js';
const missing = (error) => error.code === 'ENOENT';
const exists = (error) => error.code === 'EEXIST';
export async function pinFormatRequest(uuid, digest) {
    const refusal = 'This UUID is already pinned. Repeat the original format request with its unchanged version, template and direction.';
    await persistPin('format-variation', uuid, digest, value => value === digest, refusal);
}
const downloadUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export async function pinDownloadRequest(scope, replace) {
    const refusal = 'The saved download receipt is invalid. No new export was requested.';
    if (replace && (!downloadUuid.test(replace.next) || replace.next === replace.previous))
        throw Error(refusal);
    return persistPin('downloads', scope, replace?.next ?? randomUUID(), value => downloadUuid.test(value), refusal, replace?.previous);
}
async function persistPin(kind, name, proposed, valid, refusal, replacing) {
    const root = findParentRoot(requireLocalPath(process.cwd())), state = join(root, '.exodus'), dir = join(state, kind);
    const unsafe = `Use your own private Exodus workspace to retain the original ${kind === 'downloads' ? 'download' : 'format request'}.`;
    const uid = process.getuid?.();
    const ownedDirectory = async (path) => {
        const info = await lstat(path);
        if (!info.isDirectory() || info.uid !== uid || (info.mode & 0o022))
            throw Error(unsafe);
        return info;
    };
    await ownedDirectory(root);
    try {
        await ownedDirectory(state);
    }
    catch (error) {
        if (!missing(error))
            throw error;
        if (kind === 'format-variation') {
            const marker = await lstat(join(root, '.env')).catch(() => null);
            if (!marker?.isFile() || marker.uid !== uid)
                throw Error(unsafe);
        }
        await mkdir(state, { mode: 0o700 }).catch(error => { if (!exists(error))
            throw error; });
        await ownedDirectory(state);
    }
    await mkdir(dir, { mode: 0o700 }).catch(error => { if (!exists(error))
        throw error; });
    if ((await ownedDirectory(dir)).mode & 0o077)
        throw Error(unsafe);
    const file = join(dir, name);
    async function readPin() {
        const held = await open(file, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW).catch(error => {
            if (!missing(error))
                throw error;
            return null;
        });
        if (!held)
            return null;
        try {
            const info = await held.stat();
            if (!info.isFile() || info.uid !== uid || (info.mode & 0o777) !== 0o600 || info.size !== proposed.length)
                throw Error(refusal);
            const value = await held.readFile('utf8');
            if (!valid(value))
                throw Error(refusal);
            return value;
        }
        finally {
            await held.close();
        }
    }
    const previous = await readPin();
    if (previous !== null && previous !== replacing)
        return previous;
    if (replacing && previous === null)
        throw Error(refusal);
    const tmp = join(dir, `.pending-${randomUUID()}`), handle = await open(tmp, 'wx', 0o600);
    let renamed = false;
    try {
        try {
            await handle.writeFile(proposed);
            await handle.sync();
        }
        finally {
            await handle.close();
        }
        if (replacing) {
            await rename(tmp, file);
            renamed = true;
        }
        else {
            try {
                await link(tmp, file);
            }
            catch (error) {
                if (!exists(error))
                    throw error;
                const winner = await readPin();
                if (winner === null)
                    throw Error(refusal);
                return winner;
            }
        }
        const directory = await open(dir, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
        try {
            await directory.sync();
        }
        finally {
            await directory.close();
        }
        return proposed;
    }
    finally {
        if (!renamed)
            await unlink(tmp);
    }
}
