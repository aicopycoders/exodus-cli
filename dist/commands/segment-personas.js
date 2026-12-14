import { readBytes } from "../lib/read-bytes.js";
import fs from "node:fs";
import { apiGet, apiPost } from "../lib/client.js";
import { redactLinks, redactSecrets } from "../lib/crash-scrub.js";
import { promptYesNo } from "../lib/prompts.js";
const base = "/api/v2/member/personas";
const usage = "Use segment personas list, add, edit, rename, hook, archive, restore or remove.";
const warning = "This permanently deletes the buyer and hook drafts. The map stays. Future workflows and swipes may lose their targeting.";
function read(file, action) {
    try {
        if (/^(?:[a-z][a-z0-9+.-]+:|\/\/)/i.test(file.trim()))
            throw Error();
        const stat = fs.lstatSync(file);
        if (!stat.isFile() || stat.nlink !== 1 || stat.size > 1024 * 1024)
            throw Error();
        const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
        try {
            const current = fs.fstatSync(fd);
            if (!current.isFile() || current.nlink !== 1 || current.dev !== stat.dev || current.ino !== stat.ino ||
                current.size !== stat.size)
                throw Error();
            const bytes = readBytes(fd, stat.size);
            if (fs.readSync(fd, Buffer.alloc(1), 0, 1, stat.size))
                throw Error();
            const data = JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(bytes));
            const allowed = action === "hook" ? ["level", "text"] : action === "rename" ? ["name"]
                : ["name", "type", "code", "description", "coordinates"];
            if (action !== "add")
                allowed.push("expectedUpdatedAt");
            if (!data || typeof data !== "object" || Array.isArray(data) || !Object.keys(data).length ||
                Object.keys(data).some(k => !allowed.includes(k)))
                throw Error();
            if (!Object.keys(data).some(k => k !== "expectedUpdatedAt") ||
                Object.keys(data).some(k => k !== "coordinates" && typeof data[k] !== "string") ||
                data.name?.trim() === "" || data.type?.trim() === "" ||
                (action === "hook" && (!data.level || data.text === undefined)))
                throw Error();
            return data;
        }
        finally {
            fs.closeSync(fd);
        }
    }
    catch {
        throw Error("Use a regular local JSON file up to 1 MiB with only the fields for this buyer command.");
    }
}
function checked(res) {
    if (res.status === 404)
        throw Error("This server does not support buyer changes yet. Use Brand → Buyers → Personas on the dashboard.");
    if (!res.ok) {
        if (!res.status || res.status >= 500)
            throw Error("Check the buyer list before retrying.");
        const error = res.data?.error;
        throw Error((typeof error === "string" ? error : error?.message) || "Check the buyer list before retrying.");
    }
    if (!res.data?.brand)
        throw Error("Could not verify the brand.");
    return res.data;
}
function buyer({ id, name, type, description, code, coordinates, hookDrafts, sortOrder, archived, updatedAt }) {
    return { id: redactLinks(id), name, type, description, code, coordinates, hookDrafts, sortOrder, archived,
        updatedAt: updatedAt && redactLinks(updatedAt) };
}
function terminal(text) {
    return text.replace(/\p{Cc}/gu, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
}
function failure(e) {
    const text = e instanceof Error ? e.message : "Buyer command failed.";
    return redactSecrets(text.replace(/\p{Cc}/gu, " ").replace(/https?:\/\/[^\s<>"]+/gi, "[link removed]"));
}
async function list() {
    const { brand, personas } = checked(await apiGet(base));
    if (!Array.isArray(personas))
        throw Error("Could not read the buyers.");
    return { brand, personas };
}
function preview(row, input) {
    if (input.level) {
        return JSON.stringify({ level: input.level, current: row.hookDrafts[input.level] ?? "", proposed: input.text });
    }
    const current = Object.fromEntries(Object.keys(input).map(k => [k, row[k]]));
    return JSON.stringify({ current, proposed: input });
}
export async function changePersona(args) {
    const json = args.includes("--json");
    const show = (data, text) => console.log(json ? JSON.stringify(data) : text);
    try {
        const words = args.filter(a => a !== "--json");
        const action = words.shift();
        if (action === "list" && !words.length) {
            const result = await list();
            const personas = result.personas.map(buyer);
            return show({ ok: true, brand: redactLinks(result.brand), personas }, personas.map(p => terminal(p.id + " " + p.name) + (p.archived ? " [archived]" : "")).join("\n") || "No buyers saved.");
        }
        if (!action || !["add", "edit", "rename", "archive", "restore", "remove", "hook"].includes(action))
            throw Error(usage);
        const id = action === "add" ? undefined : words.shift();
        if (action !== "add" && (!id || !/^[a-zA-Z0-9_-]+$/.test(id)))
            throw Error("Choose an id from segment personas list.");
        const file = ["add", "edit", "rename", "hook"].includes(action);
        const yes = action === "remove" && words.length === 1 && words[0] === "--yes";
        const interactive = !json && process.stdin.isTTY;
        if (file && (words.length !== 2 || words[0] !== "--file"))
            throw Error("Give one buyer with --file data.json.");
        if (!file && words.length && !yes)
            throw Error(usage);
        if (action === "remove" && !yes && !interactive)
            throw Error(warning + " Confirm permanent removal with --yes.");
        const input = file ? read(words[1], action) : {};
        const path = base + "/" + action;
        let result;
        if (id) {
            const { brand, personas } = await list();
            const row = personas.find(p => p.id === id);
            if (!row?.updatedAt)
                throw Error("Choose a current id from segment personas list.");
            const label = terminal(row.name + " (" + id + ") in " + redactLinks(brand));
            if (input.expectedUpdatedAt !== undefined && input.expectedUpdatedAt !== row.updatedAt) {
                throw Error("Buyer changed. Check segment personas list again before editing.");
            }
            if (file && !input.expectedUpdatedAt) {
                if (!interactive)
                    throw Error("Include expectedUpdatedAt from segment personas list --json in the changes file.");
                if (!await promptYesNo("Change " + label + "? " + preview(row, input)))
                    return show({}, "Buyer kept.");
            }
            if (action === "remove" && !yes && !await promptYesNo("Remove " + label + "? " + warning)) {
                return show({}, "Buyer kept.");
            }
            result = checked(await apiPost(path, { id, ...input, expectedUpdatedAt: row.updatedAt }, { activeBrandOverride: brand }));
            if (result.brand !== brand)
                throw Error("Check the selected brand before retrying.");
        }
        else {
            result = checked(await apiPost(path, input));
        }
        const { persona: p, duplicate, removed } = result;
        const brand = redactLinks(result.brand);
        if (action === "remove" && removed === id)
            return show({ ok: true, brand, removed, warning }, "Removed " + id + ". " + warning);
        if (!p?.id || (id && p.id !== id) || action === "remove")
            throw Error("Check the buyer list before retrying.");
        const saved = (duplicate ? "Already saved " : "Saved ") + terminal(p.name + " (" + redactLinks(p.id) + ")");
        return show({ ok: true, brand, persona: buyer(p), duplicate }, duplicate && p.archived
            ? saved + ". It is archived. Bring it back with exodus segment personas restore " + redactLinks(p.id) + "." : saved);
    }
    catch (e) {
        const error = failure(e);
        if (json)
            show({ ok: false, error }, error);
        else
            console.error(error);
        process.exitCode = 1;
    }
}
