import { apiPostDashboard } from "../lib/client.js";
import { memberText } from "../lib/redact-links.js";
const changed = "The selection changed or the preview expired. Preview again without --yes and --revision.";
const usage = "Use files remove <id,id,...> or files send <id> --to drive|canva. Preview first, then repeat with --yes --revision <hash>.";
const hash = /^[a-f0-9]{64}$/;
export async function libraryFiles(given, json) {
    const expanded = given.flatMap(arg => arg.startsWith("--revision=") ? ["--revision", arg.slice(11)] : [arg]);
    const args = expanded.filter(arg => arg !== "--json");
    function fail(error) {
        if (json)
            console.log(JSON.stringify({ ok: false, error }));
        else
            console.error(error);
        process.exitCode = 1;
    }
    if (expanded.some((arg, i) => arg === "--json" && ["--revision", "--to"].includes(expanded[i - 1])))
        return fail(usage);
    const yes = args.includes("--yes");
    const parts = args.filter(arg => arg !== "--yes");
    const index = parts.indexOf("--revision");
    if (yes !== (index !== -1) || args.length !== parts.length + Number(yes))
        return fail(usage);
    const revision = yes ? parts.splice(index, 2)[1] : undefined;
    if (yes && (!revision || !hash.test(revision) || args[args.indexOf("--revision") + 1] !== revision))
        return fail(usage);
    const [verb, value, flag, to] = parts;
    const ids = value?.split(",") ?? [];
    if (!ids.length || new Set(ids).size !== ids.length ||
        ids.some(id => memberText(id) !== id || !/^[a-zA-Z0-9_][\w-]{0,127}$/.test(id)) ||
        (verb === "remove" ? parts.length !== 2 || ids.length > 200 :
            parts.length !== 4 || ids.length !== 1 || flag !== "--to" || !["drive", "canva"].includes(to)))
        return fail(usage);
    const action = verb === "remove" ? "remove" : to;
    const destination = action === "drive" ? "Google Drive / Creative Suite Library" : action === "canva" ? "Canva" : undefined;
    try {
        const res = await apiPostDashboard("/api/v2/member/files/library", { ids, action, revision }, { timeoutMs: 305000 });
        if (res.status === 404)
            return fail("This server does not support Library actions yet.");
        if (res.status === 401)
            return fail("Use your personal Exodus key.");
        if (res.status === 403)
            return fail("Choose a brand you manage and check that the dashboard offers this action.");
        if (res.status === 409)
            return fail(changed);
        if (res.status === 412)
            return fail("Reconnect " + (action === "drive" ? "Google Drive" : "Canva") +
                " in the dashboard at /settings/connections?section=" + (action === "drive" ? "google-drive" : "canva"));
        if (res.status === 400)
            return fail("Check the selected brand and Library image IDs. Workflow uploads use separate IDs.");
        const { brand, files: rows, applied, revision: next } = res.data;
        if (!res.ok || !brand || memberText(brand) !== brand || !Array.isArray(rows) || rows.length !== ids.length ||
            rows.some((row, i) => row.id !== ids[i] || !Number.isFinite(row.createdAt)) ||
            (yes ? applied !== true : applied || typeof next !== "string" || !hash.test(next)))
            throw Error();
        const files = rows.map(({ id, name, createdAt }) => ({ id, name: memberText(name), createdAt }));
        const message = (destination ? (yes ? "Sent to " : "Send to ") + destination :
            yes ? "Removed permanently" : "Remove permanently") + " (" + ids.length + ")";
        if (json)
            return console.log(JSON.stringify({ ok: true, brand, action: verb, destination,
                files, count: ids.length, applied: yes, revision: yes ? undefined : next }));
        console.log(message, "•", JSON.stringify(brand));
        for (const row of files)
            console.log(row.id, JSON.stringify(row.name));
        if (!yes)
            console.log("Review the selection, then repeat within 10 minutes with --yes --revision " + next);
    }
    catch {
        fail("Could not verify the Library request. Check the Library or destination before trying again.");
    }
}
