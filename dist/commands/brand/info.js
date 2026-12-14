import { readBytes } from "../../lib/read-bytes.js";
import fs from "node:fs";
import path from "node:path";
import { apiGet, apiPost, getDashboardUrl } from "../../lib/client.js";
import { redactLinks, redactSecrets } from "../../lib/crash-scrub.js";
import { promptYesNo } from "../../lib/prompts.js";
export const INFO_HELP = `
  exodus brand info show [--json]
  exodus brand info set [--name NAME] [--founder NAME] [--json]
  exodus brand images type <id> --kind founder|product|reference [--json]
  exodus brand images remove <id> [--yes] [--json]
  exodus brand knowledge list [--json]
  exodus brand knowledge show <id> [--json]
  exodus brand knowledge add --file notes.md [--json]
  exodus brand knowledge edit <id> --file notes.md [--revision REVISION] [--json]
    For scripts, read the note with show --json and pass its revision.
  exodus brand knowledge remove <id> [--yes] [--json]`;
const base = "/api/v2/member/";
const warning = "Films that used this picture can lose it. Products and a logo that use it keep the file.";
export function terminalText(value) {
    return value.replace(/\p{Cc}/gu, c => c === "\n" || c === "\t" ? c : "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
}
function readNote(file) {
    if (/^(?:[a-z][a-z0-9+.-]+:|\/\/)/i.test(file.trim()))
        throw Error("Choose a file on this computer.");
    try {
        const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
        try {
            const stat = fs.fstatSync(fd);
            if (!stat.isFile() || stat.size > 480000)
                throw Error();
            const bytes = readBytes(fd, stat.size);
            if (fs.readSync(fd, Buffer.alloc(1), 0, 1, stat.size))
                throw Error();
            const content = new TextDecoder("utf8", { fatal: true }).decode(bytes).trim();
            if (content && content.length <= 120000 && !content.includes("\0"))
                return content;
        }
        finally {
            fs.closeSync(fd);
        }
    }
    catch { }
    throw Error("Choose a regular UTF-8 file with 1 to 120000 characters. Links are not supported.");
}
export async function runInfo(args) {
    const json = args.includes("--json");
    const [group, action, ...rest] = args.filter(a => a !== "--json");
    const notes = group === "knowledge";
    const show = (data, text) => console.log(json ? JSON.stringify(data) : terminalText(text));
    function checked(res) {
        if (res.status === 404) {
            const tab = notes ? "writing-guide" : "look";
            const dashboard = getDashboardUrl().split(/[?#]/, 1)[0].replace(/\/$/, "");
            throw Error(`This server doesn't support this command yet. Use ${dashboard}/brand/${tab}`);
        }
        if (!res.ok) {
            if (!res.status || res.status >= 500)
                throw Error("Check the brand before retrying.");
            const error = res.data?.error;
            throw Error((typeof error === "string" ? error : error?.message) || "Request failed. Check the brand before retrying.");
        }
        if (!res.data?.brand)
            throw Error("Could not verify the result. Check the brand before retrying.");
        return res.data;
    }
    const get = async (route) => checked(await apiGet(base + route));
    const post = async (body) => checked(await apiPost(base + group + "/" + action, body));
    const usage = () => Error(INFO_HELP.trim());
    function value(flag, allowEmpty = false) {
        if (rest.shift() !== flag || rest[0] === undefined || (!allowEmpty && !rest[0].trim()) || rest[0].startsWith("--"))
            throw usage();
        return rest.shift();
    }
    try {
        if (group === "info") {
            const body = {};
            if (action === "set" && rest.length) {
                while (rest.length) {
                    const flag = rest[0];
                    if (flag !== "--name" && flag !== "--founder")
                        throw usage();
                    const name = value(flag, true).trim();
                    if (name.length > 200)
                        throw Error("Use up to 200 characters per name.");
                    body[flag.slice(2)] = name;
                }
            }
            else if (action !== "show" || rest.length)
                throw usage();
            const data = action === "show" ? await get("info") : await post(body);
            const { name, founder } = data;
            const brand = redactLinks(data.brand);
            const colors = data.colors.map(redactLinks);
            const images = data.images.map(({ id, kind }) => ({ id: redactLinks(id), kind: redactLinks(kind) }));
            return show({ ok: true, name, brand, founder, colors, images }, [`${name || "No brand name"} (${brand}) · Founder: ${founder || "none"}`,
                "Colors: " + (colors.join(", ") || "none"), ...images.map(p => p.kind + " " + p.id)].join("\n"));
        }
        if (notes && action === "list" && !rest.length) {
            const data = await get("knowledge");
            const notes = data.notes.map(({ name, id }) => ({ name, id: redactLinks(id) }));
            return show({ ok: true, brand: redactLinks(data.brand), notes }, notes.map(n => n.name + " (" + n.id + ")").join("\n") || "No notes.");
        }
        const id = action === "add" ? "" : rest.shift();
        if (id === undefined || (action !== "add" && !/^[a-zA-Z0-9_][a-zA-Z0-9_-]*$/.test(id)))
            throw usage();
        const route = notes ? "knowledge/show?id=" + id : "info";
        if (action === "remove") {
            const yes = rest[0] === "--yes";
            if (rest.length !== Number(yes))
                throw usage();
            const data = await get(route);
            const picture = notes ? undefined : data.images.find(p => p.id === id);
            if (!notes && !picture)
                throw Error("Picture missing. Run brand info show again for the current picture ID.");
            if (notes && (data.id !== id || !data.revision))
                throw Error("Check the selected item and brand.");
            const label = `${picture ? redactLinks(picture.kind) : data.name} (${id}) from ${redactLinks(data.brand)}`;
            const detail = picture ? " " + warning : "";
            if (!yes) {
                if (json || !process.stdin.isTTY)
                    throw Error(`To remove ${label}, confirm with --yes.${detail}`);
                if (!await promptYesNo(terminalText(`Remove ${label}?${detail}`)))
                    return show({}, "Kept.");
            }
            const removed = checked(await apiPost(base + group + "/remove", picture ? { id, kind: picture.kind } : { id, revision: data.revision }, { activeBrandOverride: data.brand }));
            if (removed.id !== id || removed.brand !== data.brand)
                throw Error("Check the selected item and brand.");
            return show({ ok: true, brand: redactLinks(removed.brand), id, ...(picture ? { kind: redactLinks(removed.kind), warning } : { name: removed.name }) }, "Removed " + label + "." + detail);
        }
        if (group === "images" && action === "type") {
            const kind = value("--kind");
            if (rest.length || !["product", "founder", "reference"].includes(kind))
                throw usage();
            const data = await post({ id, kind });
            const message = "Existing references keep the same file.";
            const saved = { id: redactLinks(data.id), kind: redactLinks(data.kind) };
            return show({ ok: true, brand: redactLinks(data.brand), ...saved, message }, `${saved.kind} ${saved.id}. ${message}`);
        }
        if (!notes)
            throw usage();
        let data;
        if (action === "show" && !rest.length)
            data = await get(route);
        else if (action === "add" || action === "edit") {
            const file = value("--file");
            const revision = action === "edit" && rest.length ? value("--revision") : undefined;
            if (rest.length)
                throw usage();
            const content = readNote(file);
            if (action === "add") {
                const name = path.parse(file).name.trim();
                if (!name || name.length > 200)
                    throw Error("Use a filename with 1 to 200 characters before the extension.");
                data = await post({ name, content });
            }
            else {
                const current = await get(route);
                if (current.id !== id || !current.revision)
                    throw Error("Check the selected note and brand.");
                if (revision && current.revision !== revision)
                    throw Error("Note changed. Run brand knowledge show again.");
                if (!revision) {
                    if (json || !process.stdin.isTTY)
                        throw Error(`Read brand knowledge show ${id} --json first. Pass its revision with --revision.`);
                    const label = `Replace ${current.name} (${id}) in ${redactLinks(current.brand)}?`;
                    const preview = `Current text\n${current.content}\n\nNew text\n${content}\n\n${label}`;
                    if (!await promptYesNo(terminalText(preview)))
                        return show({}, "Kept.");
                }
                data = checked(await apiPost(base + "knowledge/edit", { id, content, revision: current.revision }, { activeBrandOverride: current.brand }));
            }
        }
        else
            throw usage();
        if (id && data.id !== id)
            throw Error("Check the selected note and brand.");
        const { name, content } = data;
        const brand = redactLinks(data.brand);
        const noteId = redactLinks(data.id);
        const revision = data.revision && redactLinks(data.revision);
        if (json)
            return show({ ok: true, brand, id: noteId, name, content, revision }, "");
        const body = process.stdout.isTTY ? terminalText(content) : content;
        console.log(`${terminalText(name)} (${terminalText(noteId)})\n${body}`);
    }
    catch (e) {
        const error = e instanceof Error ? terminalText(redactSecrets(e.message)) : "Brand request failed.";
        if (json)
            show({ ok: false, error }, error);
        else
            console.error(error);
        process.exitCode = 1;
    }
}
