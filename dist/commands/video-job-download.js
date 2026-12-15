import { isLocalPath } from "../lib/read-bytes.js";
import { randomUUID } from "node:crypto";
import { unlinkSync } from "node:fs";
import { constants } from "node:fs";
import { copyFile, link, lstat, open, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { getApiUrl } from "../lib/client.js";
import { memberText } from "../lib/crash-scrub.js";
import { memberError, memberFailure, validId } from "./video-member.js";
const suffix = {
    "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "audio/mpeg": "mp3", "audio/mp3": "mp3",
    "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav", "audio/mp4": "m4a", "audio/aac": "aac", "audio/ogg": "ogg", "audio/webm": "webm",
};
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++)
        n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n;
});
const short = (n) => Buffer.from([n, n >>> 8]);
const long = (n) => Buffer.from([n, n >>> 8, n >>> 16, n >>> 24]);
function storageFile(url) {
    const api = new URL(getApiUrl());
    const deployment = /^([a-z0-9-]+)\.convex\.(site|cloud)$/.exec(api.host)?.[1];
    const file = new URL(url);
    return deployment && file.origin === "https://" + deployment + ".convex.cloud" &&
        !file.username && !file.password && /^\/api\/storage\/[\w-]+$/.test(file.pathname);
}
async function transfer(file, files, editor) {
    let total = 0;
    const directory = [];
    async function write(chunk) {
        total += chunk.length;
        if (editor && total >= 0xffffffff)
            throw new Error("Zip too large");
        await file.writeFile(chunk);
    }
    async function add(name, url) {
        if (!url)
            return;
        if (!storageFile(url))
            throw new Error("Invalid link");
        const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(600_000) });
        const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
        const length = Number(response.headers.get("content-length"));
        const expected = name.endsWith(".mp4") ? "video/" : "audio/";
        if (response.status !== 200 || !response.body || !Number.isSafeInteger(length) || length <= 0 ||
            (type && type !== "application/octet-stream" && (!type.startsWith(expected) || !Object.hasOwn(suffix, type)))) {
            await response.body?.cancel();
            throw new Error("Invalid media");
        }
        if (editor && total + length >= 0xffffffff)
            throw new Error("Zip too large");
        const start = total;
        const label = Buffer.from(type && suffix[type] ? name.replace(/\.\w+$/, "." + suffix[type]) : name);
        const fields = [short(20), short(8), short(0), short(0), short(33)];
        if (editor)
            await write(Buffer.concat([long(0x04034b50), ...fields, Buffer.alloc(12), short(label.length), short(0), label]));
        let crc = -1, size = 0;
        const reader = response.body.getReader();
        try {
            for (;;) {
                const { done, value } = await reader.read();
                if (done)
                    break;
                size += value.length;
                if (size > length)
                    throw new Error("Unexpected file size");
                if (editor)
                    for (const byte of value)
                        crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
                await write(value);
            }
        }
        finally {
            await reader.cancel();
        }
        if (size !== length)
            throw new Error("Incomplete file");
        if (editor) {
            const descriptor = [long(~crc), long(size), long(size)];
            await write(Buffer.concat([long(0x08074b50), ...descriptor]));
            directory.push(Buffer.concat([long(0x02014b50), short(20), ...fields, ...descriptor, short(label.length), Buffer.alloc(12), long(start), label]));
        }
    }
    await add("film.mp4", files.film);
    if (editor) {
        for (const [prefix, clips] of [["shot", files.shots], ["broll", files.broll ?? []]]) {
            for (const clip of clips) {
                if (!Number.isSafeInteger(clip.number) || clip.number < 1 || !clip.url)
                    throw new Error("Invalid clip");
                await add(prefix + "-" + String(clip.number).padStart(2, "0") + ".mp4", clip.url);
            }
        }
        await add("voice.mp3", files.voice);
        await add("music.mp3", files.music);
        const count = directory.length, offset = total;
        if (!count || count >= 0xffff)
            throw new Error("Invalid file count");
        await write(Buffer.concat(directory));
        await write(Buffer.concat([long(0x06054b50), long(0), short(count), short(count), long(total - offset), long(offset), short(0)]));
    }
    if (!total || (await file.stat()).size !== total)
        throw new Error("Incomplete file");
    return total;
}
async function publish(temp, path) {
    try {
        await link(temp, path);
    }
    catch (e) {
        if (!["EPERM", "ENOTSUP", "EOPNOTSUPP", "ENOSYS"].includes(e.code ?? ""))
            throw e;
        await copyFile(temp, path, constants.COPYFILE_EXCL);
    }
}
export async function download(args, deps) {
    const fail = (error) => memberFailure(args, error);
    const usage = "Use exodus video job download <id> --out <path> [--editor] [--force].";
    let options;
    try {
        options = parseArgs({ args: [...args], allowPositionals: true, options: {
                json: { type: "boolean" }, force: { type: "boolean" }, editor: { type: "boolean" }, out: { type: "string", multiple: true },
            } });
    }
    catch {
        return fail(usage);
    }
    const { out, force, editor, json } = options.values;
    const [id] = options.positionals, path = out?.[0];
    if (!validId(id) || options.positionals.length !== 1 || out?.length !== 1 || !path?.trim() ||
        !isLocalPath(path) || /:\/\/|\p{Cc}/u.test(path) || path.split(/[\\/]/).includes("..") || memberText(path) !== path)
        return fail(usage);
    const temp = join(dirname(path), ".exodus-" + randomUUID());
    const cleanup = () => { try {
        unlinkSync(temp);
    }
    catch { } };
    try {
        const existing = await lstat(path).catch(e => { if (e.code !== "ENOENT")
            throw e; });
        if (existing && !existing.isFile())
            return fail("Choose a regular file for --out.");
        if (existing && !force)
            return fail("That file exists. Choose another path or use --force.");
        const res = await deps.get("/api/v2/member/video/editor-files?jobId=" + id);
        if (!res.ok)
            return fail(memberError(res, "video job download"));
        const files = res.data.files;
        if (!editor && !files.film)
            return fail("This film is not ready yet.");
        const file = await open(temp, "wx", 0o600);
        const stop = () => { cleanup(); process.exit(143); };
        process.once("exit", cleanup);
        process.once("SIGTERM", stop);
        try {
            const bytes = await transfer(file, files, !!editor).finally(() => file.close());
            if (force)
                await rename(temp, path);
            else
                await publish(temp, path);
            return { code: 0, lines: [json ? JSON.stringify({ ok: true, path, bytes }) : `Saved ${path} (${bytes} bytes).`] };
        }
        finally {
            process.off("exit", cleanup);
            process.off("SIGTERM", stop);
            cleanup();
        }
    }
    catch {
        return fail("Could not save the complete download. Check the path and try again.");
    }
}
