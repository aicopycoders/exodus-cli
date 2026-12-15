import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { DashboardSetupError, apiGetDashboard, apiPost, getDashboardAttachment } from "../lib/client.js";
import { memberText } from "../lib/redact-links.js";
export const libraryUsage = [
    "exodus files library list [query] | search <query> [--page N] [--limit 1-100] [--json]",
    "  --type native-ad|copy-derived-ad|edit-ad|workflow-ad|templates|memes|swipes|loopback|reddit|pinterest|upload",
    "  --aspect 1:1|9:16|other   --date 7d|30d|90d   --source user-upload|reddit-ugc|pinterest-ugc|native-ad|copy-derived-ad (search)",
    "exodus files library get <id,id,...> [--out dir] [--json]   Current folder by default. Up to 20 images, 100 MB total.",
    "exodus files library upload <file> [--json]   JPEG, PNG, GIF or WebP up to 15 MB",
];
const base = "/api/v2/member/library";
const MAX_BYTES = 101 * 1024 * 1024;
const valid = (id) => typeof id === "string" && /^[\w-]{1,128}$/.test(id) && memberText(id) === id;
class Refusal extends Error {
}
function check(status) {
    if (status === 404)
        throw new Refusal("This server does not support Library images yet.");
    if (status === 401)
        throw new Refusal("Use your personal Exodus key.");
    if (status === 403)
        throw new Refusal("Check the image ids, and choose a brand you manage with exodus brand use <slug>.");
    if (status === 413)
        throw new Refusal("Try a smaller group of images.");
    if (status === 502)
        throw new Refusal("An image could not be downloaded. Try it separately in the Library.");
    if (status !== 200)
        throw Error();
}
async function readCapped(response) {
    if (!response.body)
        return Buffer.alloc(0);
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done)
            break;
        total += value.byteLength;
        if (total > MAX_BYTES) {
            await reader.cancel().catch(() => undefined);
            throw Error();
        }
        chunks.push(value);
    }
    return Buffer.concat(chunks);
}
async function save(value, dir, { checkFolders }) {
    const ids = value.split(",");
    if (ids.length > 20 || ids.some(id => !valid(id)) || new Set(ids).size !== ids.length ||
        !dir.trim() || dir.startsWith("--") || /^[\\/]{2}/.test(dir) || dir.split(/[\\/]/).includes("..") ||
        (path.sep === "/" && dir.includes("\\")) || memberText(dir) !== dir)
        throw Error();
    checkFolders(dir);
    const response = await getDashboardAttachment(base + "?ids=" + ids.join(","), true).catch((error) => {
        throw error instanceof DashboardSetupError ? new Refusal(error.message) : error;
    });
    check(response.status);
    const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    const ext = type === "image/jpeg" ? "jpg" : type?.slice(6);
    if (ids.length > 1 ? type !== "application/zip" :
        !type?.startsWith("image/") || !ext || !["jpg", "png", "gif", "webp", "avif"].includes(ext))
        throw Error();
    const filename = ids.length > 1 ? "library-" + ids[0] + ".zip" : ids[0] + "." + ext;
    const target = path.resolve(dir, filename);
    const length = response.headers.get("content-length");
    if (length && Number(length) > MAX_BYTES)
        throw Error();
    const bytes = await readCapped(response);
    if (length && !response.headers.has("content-encoding") && Number(length) !== bytes.length)
        throw Error();
    if (!bytes.length)
        throw Error();
    checkFolders(dir);
    fs.mkdirSync(dir, { recursive: true });
    checkFolders(dir);
    let fd;
    try {
        fd = fs.openSync(target, "wx", 0o600);
    }
    catch (error) {
        if (error.code === "EEXIST")
            throw new Refusal("A file with this name already exists. No file saved.");
        throw error;
    }
    let written = false;
    try {
        fs.writeFileSync(fd, bytes);
        written = fs.fstatSync(fd).size === bytes.length;
    }
    finally {
        fs.closeSync(fd);
        if (!written)
            fs.unlinkSync(target);
    }
    if (!written)
        throw Error();
    return { ids, path: memberText(path.join(dir, filename)) };
}
async function execute(args, io) {
    const [action, ...rest] = args.filter(arg => arg !== "--json");
    if (action === "get" && (rest.length === 1 || (rest.length === 3 && rest[1] === "--out"))) {
        return save(rest[0], rest[2] ?? ".", io);
    }
    if (action === "upload" && rest.length === 1) {
        if (!/\.(?:jpe?g|png|gif|webp)$/i.test(rest[0]))
            throw Error();
        const { filename, mime, bytes } = io.local(rest[0]);
        if (!mime.startsWith("image/") || memberText(filename) !== filename)
            throw Error();
        const response = await apiPost(base + "/upload", encodeURIComponent(filename), { workflowPicture: new Blob([new Uint8Array(bytes)], { type: mime }) });
        check(response.status);
        const { brand, id } = response.data;
        if (!valid(id))
            throw Error();
        return { brand: memberText(brand), id };
    }
    if (action !== "list" && action !== "search")
        throw Error();
    const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: {
            type: { type: "string" }, aspect: { type: "string" }, date: { type: "string" },
            source: { type: "string" }, page: { type: "string" }, limit: { type: "string" },
        } });
    const [q = ""] = positionals;
    if (positionals.length > 1 || (positionals.length && !q.trim()) || (action === "search" && !q.trim()))
        throw Error();
    const params = new URLSearchParams(q ? { q } : {});
    for (const [key, value] of Object.entries(values)) {
        if (!value)
            throw Error();
        params.set(key, value);
    }
    const response = await apiGetDashboard(base + (params.size ? "?" + params : ""));
    check(response.status);
    const { brand, rows, next, window } = response.data;
    if (![400, 60].includes(window) || !(next === null || Number.isSafeInteger(next)))
        throw Error();
    return { brand: memberText(brand), window, next, rows: rows.map(({ id, title, source, createdAt }) => {
            if (!valid(id) || !Number.isFinite(createdAt))
                throw Error();
            return { id, title: memberText(title, true), source: memberText(source), createdAt };
        }) };
}
export async function libraryImages(args, json, io) {
    try {
        const result = await execute(args, io);
        if (json)
            return console.log(JSON.stringify({ ok: true, ...result }));
        if ("path" in result)
            return console.log("Saved", JSON.stringify(result.path));
        if ("id" in result)
            return console.log("Library image", result.id);
        console.log("Library", result.brand, "· dashboard limit", result.window);
        for (const row of result.rows)
            console.log(row.id, row.source, JSON.stringify(row.title));
        if (!result.rows.length)
            console.log("No images on this page.");
        if (result.next)
            console.log("Repeat with --page", result.next);
    }
    catch (cause) {
        const error = cause instanceof Refusal ? cause.message :
            "Check the selected brand, image details and exodus files library --help. Downloads need an unused filename.";
        if (json)
            console.log(JSON.stringify({ ok: false, error }));
        else
            console.error(error);
        process.exitCode = 1;
    }
}
