import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import { localFileName } from './landers-local-file.js';
export async function readPrivateReceipt(path, maxBytes, refusal) {
    try {
        const original = await lstat(localFileName(path), { bigint: true });
        const windows = process.platform === 'win32';
        if (!original.isFile() || original.nlink !== 1n || original.size === 0n || original.size > maxBytes)
            throw Error(refusal);
        if (windows ? original.ino === 0n : Number(original.uid) !== process.getuid?.() || (original.mode & 63n) !== 0n)
            throw Error(refusal);
        const unchanged = (s) => s.dev === original.dev && s.ino === original.ino && s.size === original.size &&
            s.ctimeNs === original.ctimeNs && s.mtimeNs === original.mtimeNs && s.nlink === 1n &&
            s.isFile() && (windows || (s.mode === original.mode && s.uid === original.uid));
        const handle = await open(path, windows ? 'r' : constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
        try {
            if (!unchanged(await handle.stat({ bigint: true })))
                throw Error(refusal);
            const bytes = Buffer.allocUnsafe(Number(original.size));
            for (let offset = 0; offset < bytes.length;) {
                const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
                if (!bytesRead)
                    throw Error(refusal);
                offset += bytesRead;
            }
            if (!unchanged(await handle.stat({ bigint: true })) || !unchanged(await lstat(path, { bigint: true })))
                throw Error(refusal);
            return JSON.parse(bytes.toString('utf8'));
        }
        finally {
            await handle.close();
        }
    }
    catch {
        throw Error(refusal);
    }
}
