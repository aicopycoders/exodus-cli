import { apiGet, apiPost } from "../lib/client.js";
const base = "/api/v2/member/runs";
const usage = [
    "exodus runs list [--type image|template|scraper|genesis|workflow|job] [--cursor c]",
    "exodus runs show <id> [--type kind]",
    "exodus runs rename <id> --name text --revision <revision from list or show> [--type kind]",
    "exodus runs cancel <id> [--type kind] [--yes --confirm <id from the preview>]",
];
export const helpText = ["exodus runs — Find, inspect, rename or stop runs in Your ads", ...usage,
    "Use --json with any command. Cancel previews first. Stopping a video job deletes its work, including any film."].join("\n");
export function subcommandHelp() {
    return usage.find(line => line.split(" ")[2] === process.argv[3])?.concat(" [--json]") ?? null;
}
const invalid = "Check exodus runs --help. Rename needs --revision. To stop, use --yes and --confirm together.";
class RunError extends Error {
}
function parse(args) {
    const action = args.shift();
    if (!action || !["list", "show", "rename", "cancel"].includes(action))
        throw new RunError(invalid);
    const id = action === "list" ? undefined : args.shift();
    if (action !== "list" && (!id || !/^[a-zA-Z0-9][\w-]*$/.test(id)))
        throw new RunError(invalid);
    const options = new Map();
    const extra = action === "list" ? ["--cursor"] : action === "rename" ? ["--name", "--revision"]
        : action === "cancel" ? ["--yes", "--confirm"] : [];
    while (args.length) {
        const [key, inline] = args.shift().split(/=(.*)/s, 2);
        if (inline !== undefined)
            args.unshift(inline);
        if (options.has(key) || !["--type", "--json", ...extra].includes(key))
            throw new RunError(invalid);
        const value = key === "--yes" || key === "--json" ? "true" : args.shift();
        if (!value?.trim() || value.startsWith("--"))
            throw new RunError(invalid);
        options.set(key, value);
    }
    const type = options.get("--type"), cursor = options.get("--cursor");
    const name = options.get("--name"), revision = options.get("--revision");
    const confirmId = options.get("--confirm");
    if (action === "rename" && (!name || name.trim().length > 120 || !revision || !/^[a-f0-9]{64}$/.test(revision)))
        throw new RunError(invalid);
    if (options.has("--yes") !== !!confirmId)
        throw new RunError(invalid);
    const target = { ...(id && { id }), ...(type && { type }) };
    if (action === "rename")
        return apiPost(base + "/rename", { ...target, name, revision });
    if (action === "cancel")
        return apiPost(base + "/cancel", { ...target, ...(confirmId && { yes: true, confirmId }) });
    const params = new URLSearchParams({ ...target, ...(cursor && { cursor }) }).toString();
    return apiGet(base + (id ? "/show" : "") + (params ? "?" + params : ""));
}
export async function run(flags = {}) {
    const json = flags.json === true || process.argv.includes("--json");
    try {
        const res = await parse(process.argv.slice(3));
        if (!res.ok || !res.data?.brand) {
            const code = typeof res.data?.error === "object" ? res.data.error.code : undefined;
            const error = res.status === 0 && typeof res.data?.error === "string" ? res.data.error
                : res.status === 404 ? "This server does not support runs yet. Open Your ads on the dashboard."
                    : res.status === 401 ? "Use your personal Exodus key." : res.status === 403 ? "Choose a brand you manage."
                        : res.status === 409 ? "This run changed or finished. Check it again."
                            : res.status >= 500 ? "Could not finish the run request. Check the run before retrying."
                                : code === "PARENT_WAITING" ? "Stop the waiting parent workflow instead."
                                    : code === "UNSUPPORTED" ? "This kind of run has no stop action."
                                        : "Check the run, brand and options before retrying.";
            throw new RunError(error);
        }
        const { brand, run, runs, cursor, total, results, history, pair, warning, confirmId, cancelled, id } = res.data;
        const reply = { ok: true, brand, run, runs, cursor, total, results, history, pair, warning, confirmId, cancelled, id };
        if (json)
            return console.log(JSON.stringify(reply));
        const lines = (runs ?? (run ? [run] : [])).map(r => [r.id, r.type, ...[r.family, r.half].filter(Boolean), r.status, JSON.stringify(r.name), r.path, ...(r.revision ? ["--revision", r.revision] : [])].join("  "));
        if (cursor)
            lines.push("Continue this list with --cursor " + cursor);
        if (total !== undefined)
            lines.push(total === 0 ? "No runs." : "Total runs: " + total);
        if (results)
            lines.push(JSON.stringify({ results, history, pair }, null, 2));
        if (warning && confirmId)
            lines.push(warning, "To confirm, repeat with --yes --confirm " + confirmId);
        if (cancelled)
            lines.push("Cancelled " + id);
        if (!lines.length)
            throw new RunError("The server returned an incomplete run reply.");
        console.log(lines.join("\n"));
    }
    catch (e) {
        process.exitCode = 1;
        const error = e instanceof RunError ? e.message : "Check the run before retrying.";
        if (json)
            console.log(JSON.stringify({ ok: false, error }));
        else
            console.error(error);
    }
}
