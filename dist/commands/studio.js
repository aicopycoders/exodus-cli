import { apiGet, apiPost } from "../lib/client.js";
import { replyRunning, stopTitle, studioField, studioText } from "../lib/studio-output.js";
const base = "/api/v2/member/studio";
const usage = [
    "exodus studio list [--search Q]",
    "exodus studio show <id>",
    "exodus studio stop <id> [--yes --revision R]",
    "exodus studio rename <id> --name N [--yes --revision R]",
    "exodus studio delete <id> [--yes --revision R]",
];
const review = "Rename and delete preview first. Use --yes and the revision of the copy you reviewed to apply the change.";
const deletion = "Wait for replies and jobs to finish. A reply the server cannot see keeps running after deletion.";
const openTab = "Close this chat in Studio first, or an open tab can save its old copy back.";
export const helpText = ["exodus studio — Find and manage your saved Studio threads",
    ...usage, review, deletion, "All commands accept --json."].join("\n");
export function subcommandHelp() {
    const line = usage.find(u => u.split(" ")[2] === process.argv[3]);
    if (process.argv[3] === "stop")
        return line + " [--json]\nPreview the running reply. Repeat with --yes and the preview revision to stop it.";
    return line ? line + " [--json]\n" + review + (process.argv[3] === "delete" ? "\n" + deletion : "") : null;
}
class StudioError extends Error {
}
function invalid() {
    if (process.argv[3] === "stop")
        throw new StudioError("Preview with exodus studio stop <id>, then repeat with --yes --revision <hash>.");
    throw new StudioError("Check exodus studio --help. " + review);
}
function checked({ ok, status, data }) {
    if (ok && data?.brand)
        return data;
    throw new StudioError(status === 401 ? "Use your personal Exodus key."
        : status === 403 ? "Choose a brand you manage."
            : status === 404 && data?.error?.code === "NOT_FOUND" ? "Studio thread not found."
                : status === 404 && process.argv[3] === "stop" ? "This server does not support Studio stop yet. Use the dashboard."
                    : status === 404 ? "This server does not support Studio commands yet. Use the dashboard."
                        : status === 409 && data?.error?.code === "REPLY_RUNNING" ? replyRunning
                            : status === 409 ? "This thread changed. Review it again."
                                : "Could not finish the request. Check Studio before retrying.");
}
async function list(search) {
    const params = new URLSearchParams(search ? { search } : {});
    const threads = [];
    let brand;
    const seen = new Set();
    for (;;) {
        const path = base + (params.size ? "?" + params : "");
        const page = checked(await apiGet(path, brand ? { activeBrandOverride: brand } : undefined));
        if (!Array.isArray(page.threads) || (brand && page.brand !== brand))
            invalid();
        brand = page.brand;
        threads.push(...page.threads);
        if (page.cursor === null)
            break;
        if (!page.cursor || seen.has(page.cursor))
            invalid();
        seen.add(page.cursor);
        params.set("cursor", page.cursor);
    }
    return { brand, threads: threads.sort((a, b) => b.updatedAt - a.updatedAt) };
}
async function execute(args) {
    const action = args.shift();
    if (!action || !["list", "show", "rename", "delete", "stop"].includes(action))
        invalid();
    const id = action === "list" ? undefined : args.shift();
    const allowed = action === "list" ? ["--search"] : action === "rename" ? ["--name", "--yes", "--revision"]
        : action === "delete" || action === "stop" ? ["--yes", "--revision"] : [];
    const options = new Map();
    while (args.length) {
        const [key, inline] = args.shift().split(/=(.*)/s, 2);
        if (options.has(key) || !["--json", ...allowed].includes(key))
            invalid();
        const flag = key === "--json" || key === "--yes";
        if (flag && inline !== undefined)
            invalid();
        const value = flag ? "true" : inline ?? args.shift();
        if (!value?.trim() || value.startsWith("--"))
            invalid();
        options.set(key, value);
    }
    if (action === "list")
        return list(options.get("--search"));
    if (!id || !/^[\w.-]+$/.test(id) || studioText(id) !== id)
        invalid();
    const name = options.get("--name")?.trim(), revision = options.get("--revision");
    if (action === "rename" && (!name || studioText(name) !== name))
        invalid();
    if (options.has("--yes") !== !!revision)
        invalid();
    if (revision && !/^[a-f0-9]{64}$/.test(revision))
        invalid();
    if (action === "stop") {
        if (id.startsWith("--"))
            invalid();
        const result = checked(await apiPost(base + "/stop", revision ? { id, yes: true, revision } : { id }));
        const { brand, status, title } = result;
        if (result.id !== id)
            invalid();
        if (status === "idle")
            return { brand, id, status, message: "No reply is running in this chat." };
        if (revision && status === "stopped")
            return { brand, id, status, message: "Stopped the reply in " + id + "." };
        if (!revision && status === "running" && typeof title === "string" && result.revision && /^[a-f0-9]{64}$/.test(result.revision))
            return { brand, id, status, title: stopTitle(title), preview: true, revision: result.revision,
                warning: "To stop this reply, repeat with --yes --revision " + result.revision };
        throw new StudioError("Check Studio before retrying. The server returned an incomplete reply.");
    }
    if (revision) {
        const result = checked(await apiPost(base + "/" + action, action === "delete" ? { id, yes: true, revision } : { id, name, yes: true, revision }));
        if (action === "delete" && result.deleted === id)
            return { brand: result.brand, deleted: id };
        if (action === "rename" && result.thread?.id === id && result.thread.title === name)
            return { brand: result.brand, thread: result.thread };
        throw new StudioError("Check Studio before retrying. The server returned an incomplete reply.");
    }
    const { brand, thread } = checked(await apiGet(base + "/show?id=" + encodeURIComponent(id)));
    if (thread?.id !== id || !/^[a-f0-9]{64}$/.test(thread.revision))
        invalid();
    if (action === "show")
        return { brand, thread };
    const warning = action === "delete"
        ? "This permanently deletes the chat, its saved messages, board, context and sidebar entry. " + deletion + " " + openTab + " Repeat with --yes --revision " + thread.revision
        : openTab + " Repeat with --yes --revision " + thread.revision + " to rename this thread.";
    return { brand, thread, preview: true, name, warning };
}
export async function run(flags = {}) {
    const json = flags.json === true || process.argv.includes("--json");
    try {
        const reply = await execute(process.argv.slice(3));
        if (json)
            return console.log(JSON.stringify({ ok: true, ...reply }, studioField));
        const { threads, deleted, thread, warning, name } = reply;
        if (reply.message)
            return console.log(reply.message);
        if (reply.status === "running")
            return console.log(reply.id, JSON.stringify(reply.title, studioField), warning);
        if (threads)
            return console.log(threads.map(row => [studioText(row.id), JSON.stringify(row.title, studioField), "--revision", studioText(row.revision)].join("  ")).join("\n") || "No matching Studio threads.");
        if (deleted)
            return console.log("Deleted " + deleted);
        console.log(JSON.stringify(thread, studioField, 2));
        if (name)
            console.log("New name " + JSON.stringify(name));
        if (warning)
            console.log(warning);
    }
    catch (e) {
        process.exitCode = 1;
        const error = e instanceof StudioError ? e.message : "Check Studio before retrying.";
        if (json)
            console.log(JSON.stringify({ ok: false, error }));
        else
            console.error(error);
    }
}
