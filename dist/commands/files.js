import { libraryFiles } from "./files-library.js";
import fs from "node:fs";
import path from "node:path";
import { apiGet, apiPost, getApiUrl } from "../lib/client.js";
import { workflowFileMatches } from "../lib/file-sniff.js";
import { checkFolders, isLocalPath, readBytes } from "../lib/read-bytes.js";
import { ASSET_UPLOAD_POLICY } from "./workflow/assetUpload.js";
import { libraryImages, libraryUsage } from "./files-images.js";
const base = "/api/v2/member/files";
const usage = [
    "exodus files remove <id,id,...> [--yes --revision <hash>] [--json]   Permanently delete up to 200 Library images after preview",
    "exodus files send <id> --to drive|canva [--yes --revision <hash>] [--json]   Preview a Library image, then confirm",
    "exodus files list [--json]",
    "exodus files search <text> [--json]   Search filenames in the selected brand",
    "exodus files show <id> [--json]",
    "exodus files add --file <path> [--json]   Upload a local workflow input",
    "exodus files get <id> [--out <dir>] [--json]   Save a checked copy without replacing a file",
    ...libraryUsage,
];
export const helpText = ["exodus files — Manage workflow files and Library images", ...usage,
    "For remove and send, use results.images from exodus runs show <image-run-id> --json.",
    "Use the assetId as the value of a workflow file input."].join("\n");
export function subcommandHelp() {
    if (process.argv[3] === "library")
        return libraryUsage.join("\n");
    return usage.find(line => line.split(" ")[2] === process.argv[3]) ?? null;
}
class FileError extends Error {
}
function checked(res, brand) {
    if (res.status === 0)
        throw new FileError("Could not reach the Exodus server. Check EXODUS_API_URL and your connection.");
    if (res.status === 404)
        throw new FileError("This server does not support saved files yet.");
    if (res.status === 401)
        throw new FileError("Use your personal Exodus key.");
    if (res.status === 403)
        throw new FileError("Choose a brand you manage with exodus brand use <slug>.");
    if (!res.ok || !res.data?.brand || (brand && res.data.brand !== brand)) {
        throw new FileError("Check the selected brand and exodus files list before retrying.");
    }
    return res.data;
}
function present({ assetId, filename, mediaType, mimeType, byteSize, uploadedAt }) {
    if (!assetId || typeof filename !== "string" || !Number.isSafeInteger(byteSize) || byteSize < 0)
        throw Error();
    return { assetId, filename, mediaType, mimeType, byteSize, uploadedAt };
}
async function list(term) {
    const route = term === undefined ? base : base + "/search?q=" + encodeURIComponent(term);
    let page = checked(await apiGet(route));
    const { brand } = page;
    const files = [];
    const seen = new Set();
    for (;;) {
        if (!Array.isArray(page.files))
            throw Error();
        files.push(...page.files.map(present));
        if (page.cursor === null)
            return { brand, files };
        if (!page.cursor || seen.has(page.cursor))
            throw Error();
        seen.add(page.cursor);
        const next = route + (term === undefined ? "?" : "&") + "cursor=" + encodeURIComponent(page.cursor);
        page = checked(await apiGet(next, { activeBrandOverride: brand }), brand);
    }
}
function local(file) {
    const filename = /^[a-z]:[\\/]/i.test(file) ? path.win32.basename(file) : path.basename(file);
    const ext = path.extname(filename).toLowerCase();
    const policy = Object.values(ASSET_UPLOAD_POLICY).find(p => p.mimeByExtension[ext]);
    if (!policy || !isLocalPath(file) || filename.length > 200 ||
        filename.trim() !== filename || /[\\\p{Cc}]/u.test(filename))
        throw Error();
    const mime = policy.mimeByExtension[ext];
    checkFolders(path.dirname(file));
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.nlink !== 1 || !stat.size || stat.size > policy.maxBytes)
        throw Error();
    const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
        const current = fs.fstatSync(fd);
        if (!current.isFile() || current.nlink !== 1 || current.ino !== stat.ino ||
            current.dev !== stat.dev || current.size !== stat.size)
            throw Error();
        const bytes = readBytes(fd, stat.size);
        if (fs.readSync(fd, Buffer.alloc(1), 0, 1, stat.size))
            throw Error();
        if (!workflowFileMatches(bytes, mime, true))
            throw Error();
        return { filename, mime, bytes };
    }
    finally {
        fs.closeSync(fd);
    }
}
function transferUrl(url, upload = false) {
    const deployment = /^([a-z0-9-]+)\.convex\.(site|cloud)$/.exec(new URL(getApiUrl()).host)?.[1];
    if (!url || !deployment)
        throw Error();
    const link = new URL(url);
    const validPath = upload ? link.pathname === "/api/storage/upload" : /^\/api\/storage\/[\w-]+$/.test(link.pathname);
    if (!validPath || link.origin !== "https://" + deployment + ".convex.cloud" || link.username || link.password) {
        throw Error();
    }
    return url;
}
async function add(source) {
    let input;
    try {
        input = local(source);
    }
    catch {
        throw new FileError("Choose a nonempty regular local workflow file within its size limit.");
    }
    const { filename, mime, bytes } = input;
    const { brand, receiptId, uploadUrl } = checked(await apiPost(base + "/upload-url", {}));
    if (!receiptId)
        throw Error();
    const response = await fetch(transferUrl(uploadUrl, true), { method: "POST", redirect: "error",
        headers: { "Content-Type": mime }, body: bytes, signal: AbortSignal.timeout(600000) });
    if (!response.ok)
        throw Error();
    const { storageId } = await response.json();
    if (!storageId)
        throw Error();
    const { file } = checked(await apiPost(base + "/add", { filename, receiptId, storageId }, { activeBrandOverride: brand }), brand);
    if (!file || file.filename !== filename || file.byteSize !== bytes.length)
        throw Error();
    return { brand, file: present(file) };
}
async function save(file, dir, url) {
    const { assetId, byteSize } = file;
    if (!/^[\w-]+$/.test(assetId) || byteSize > ASSET_UPLOAD_POLICY.video.maxBytes)
        throw Error();
    const ext = path.extname(file.filename).toLowerCase();
    const suffix = Object.values(ASSET_UPLOAD_POLICY).some(p => p.mimeByExtension[ext]) ? ext : ".bin";
    const target = path.resolve(dir, assetId + suffix);
    checkFolders(dir);
    if (fs.lstatSync(target, { throwIfNoEntry: false }))
        throw new FileError("A file with this name already exists. No file saved.");
    const response = await fetch(transferUrl(url), { redirect: "error", signal: AbortSignal.timeout(600000) });
    if (response.status !== 200 || !response.body) {
        await response.body?.cancel();
        throw Error();
    }
    const bytes = Buffer.alloc(byteSize);
    const reader = response.body.getReader();
    let offset = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done)
            break;
        if (offset + value.length > byteSize) {
            await reader.cancel();
            throw new FileError("Download exceeded the saved size. No file saved.");
        }
        bytes.set(value, offset);
        offset += value.length;
    }
    if (offset !== byteSize)
        throw new FileError("Download was incomplete. No file saved.");
    fs.mkdirSync(path.dirname(target), { recursive: true });
    checkFolders(dir);
    const fd = fs.openSync(target, "wx", 0o600);
    let written = false;
    try {
        fs.writeFileSync(fd, bytes);
        written = fs.fstatSync(fd).size === byteSize;
    }
    finally {
        fs.closeSync(fd);
        if (!written)
            fs.unlinkSync(target);
    }
    if (!written)
        throw Error();
    return target;
}
async function execute() {
    const args = process.argv.slice(3).filter(a => a !== "--json");
    const [action, value, option, dir] = args;
    if (action === "list" && args.length === 1)
        return list();
    if (action === "search" && args.length === 2 && value.trim() && value.length <= 200)
        return list(value);
    if (action === "add" && args.length === 3 && value === "--file" && option && !option.startsWith("--")) {
        return add(option);
    }
    if (!value?.trim() || value.startsWith("--") || !["show", "get"].includes(action) ||
        !(args.length === 2 || (action === "get" && args.length === 4 && option === "--out" &&
            dir?.trim() && !dir.startsWith("--") && isLocalPath(dir)))) {
        throw new FileError("Check the arguments with exodus files --help.");
    }
    const { brand, file, url } = checked(await apiGet(base + "/" + action + "?id=" + encodeURIComponent(value)));
    if (!file || file.assetId !== value)
        throw Error();
    const result = { brand, file: present(file) };
    if (action === "show")
        return result;
    return { ...result, path: await save(result.file, dir ?? ".", url) };
}
export async function run(flags, occurrences) {
    const library = process.argv.slice(3);
    if (["remove", "send"].includes(library.find(arg => arg !== "--json") ?? ""))
        return libraryFiles(library, !!flags.json);
    try {
        if (process.argv[3] === "library")
            return await libraryImages(process.argv.slice(4), !!flags.json, { local, checkFolders });
        if (occurrences.some(({ flag }) => !["json", "out", "file"].includes(flag))) {
            throw new FileError("Check the flags with exodus files --help.");
        }
        const result = await execute();
        if (flags.json)
            return console.log(JSON.stringify({ ok: true, ...result }));
        const rows = "files" in result ? result.files : [result.file];
        if (!rows.length)
            console.log("No matching files.");
        for (const row of rows)
            console.log(row.assetId, JSON.stringify(row.filename), row.mimeType, row.byteSize, "bytes");
        if ("path" in result)
            console.log("Saved", JSON.stringify(result.path));
    }
    catch (cause) {
        const error = cause instanceof FileError ? cause.message :
            "Could not finish the file request. Check exodus files list and use an empty output folder for downloads.";
        if (flags.json)
            console.log(JSON.stringify({ ok: false, error }));
        else
            console.error(error);
        process.exitCode = 1;
    }
}
