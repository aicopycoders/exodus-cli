import fs from "node:fs";
import { apiPost } from "../lib/client.js";
import { memberError } from "../lib/crash-scrub.js";
import { terminalText } from "./brand/info.js";
import { hasPrivateText } from "../lib/redact-links.js";
import { readBytes } from "../lib/read-bytes.js";
const fields = [
    "ok", "brand", "action", "request", "entries", "personas", "evicted", "code", "applied", "updatedAt",
    "mapId", "expectedUpdatedAt", "kind", "name", "slug", "outcomeSlug", "subSlug", "groupName", "layer", "lens",
    "custom", "subs", "values", "id", "archived", "index", "deletedAt", "outcome", "sub", "group", "value", "change",
];
const limit = 64 * 1024;
const usage = "Use segment map add|remove|restore|lens --file change.json [--apply <preview code>].";
function localBytes(file) {
    if (/^(?:[a-z][a-z0-9+.-]+:|[\\/]{2})/i.test(file.trim()))
        throw Error();
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > limit)
        throw Error();
    const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
        const current = fs.fstatSync(fd);
        if (!current.isFile() || current.nlink !== 1 || current.dev !== stat.dev ||
            current.ino !== stat.ino || current.size !== stat.size)
            throw Error();
        const bytes = readBytes(fd, stat.size);
        if (fs.readSync(fd, Buffer.alloc(1), 0, 1, stat.size))
            throw Error();
        return bytes;
    }
    finally {
        fs.closeSync(fd);
    }
}
async function read(file) {
    let bytes;
    if (file !== undefined)
        bytes = localBytes(file);
    else {
        if (process.stdin.isTTY)
            throw Error();
        const chunks = [];
        let total = 0;
        for await (const chunk of process.stdin) {
            total += chunk.length;
            if (total > limit)
                throw Error();
            chunks.push(chunk);
        }
        bytes = Buffer.concat(chunks);
    }
    const input = JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(bytes));
    if (!input || typeof input !== "object" || Array.isArray(input) || "apply" in input ||
        !input.mapId || !input.expectedUpdatedAt || !input.kind)
        throw Error();
    return input;
}
export async function changeMap(args) {
    const json = args.includes("--json");
    const fail = (error) => {
        process.exitCode = 1;
        if (json)
            console.log(JSON.stringify({ ok: false, error }));
        else
            console.error(error);
    };
    const [action, ...words] = args.filter(a => a !== "--json");
    if (!action || !["add", "remove", "restore", "lens"].includes(action))
        return fail(usage);
    let file, apply;
    while (words.length) {
        const flag = words.shift(), value = words.shift();
        if (!value || value.startsWith("--"))
            return fail(usage);
        if (flag === "--file" && !file)
            file = value;
        else if (flag === "--apply" && !apply && /^[a-f0-9]{64}$/.test(value))
            apply = value;
        else
            return fail(usage);
    }
    const input = await read(file).catch(() => null);
    if (!input)
        return fail("Use a local JSON file or pipe up to 64 KiB with kind, mapId and expectedUpdatedAt from segment show --json.");
    const res = await apiPost("/api/v2/member/segment-map/" + action, apply ? { ...input, apply } : input)
        .catch(() => null);
    if (res?.status === 404)
        return fail("This server lacks buyer map edits. Use the dashboard.");
    if (res?.status === 401)
        return fail("Use your personal Exodus key.");
    if (res?.status === 403)
        return fail("Choose a brand you manage.");
    if (res?.status === 422)
        return fail("This entry contains private details. Review it in the dashboard.");
    if (res?.status === 400) {
        const reason = res.data?.error?.message;
        return fail(typeof reason === "string" && reason.trim() ? terminalText(memberError(reason.slice(0, 500)))
            : "Check the entry, mapId and expectedUpdatedAt against segment show --json and preview again.");
    }
    const data = res?.data;
    if (!res?.ok || typeof data?.brand !== "string" || !data.brand || data.applied !== !!apply || !Array.isArray(data.entries) ||
        !Array.isArray(data.personas) || (!apply && !/^[a-f0-9]{64}$/.test(data.code ?? ""))) {
        return fail("Check segment show --json before retrying.");
    }
    if (hasPrivateText(data))
        return fail("Review this change in the dashboard. The reply contains private details.");
    if (json)
        return console.log(JSON.stringify({ ...data, ok: true }, fields));
    console.log((apply ? "Saved" : "Preview") + " for " + JSON.stringify(data.brand));
    console.log(JSON.stringify({ change: data.request, entries: data.entries, personas: data.personas,
        evicted: data.evicted, updatedAt: data.updatedAt }, fields, 2));
    if (!apply)
        console.log("To save, repeat the same command with --apply " + data.code);
}
