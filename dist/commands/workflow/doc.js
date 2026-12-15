import { apiPostDashboard } from "../../lib/client.js";
import { workflowDocLink } from "../../lib/workflow-doc-link.js";
import { memberText } from "../../lib/redact-links.js";
const hash = /^[a-f0-9]{64}$/;
const usage = "Use workflow doc <runId> to preview, then repeat with --yes --revision <hash>.";
const destination = "Google Drive / Creative Suite Library";
export async function workflowDoc(args, json) {
    function fail(error) {
        if (json)
            console.log(JSON.stringify({ ok: false, error }));
        else
            console.error(error);
        process.exitCode = 1;
    }
    const parts = args.filter(arg => arg !== "--json").flatMap(arg => arg.startsWith("--revision=") ? ["--revision", arg.slice(11)] : [arg]);
    const index = parts.indexOf("--revision");
    const revision = index >= 0 ? parts.splice(index, 2)[1] : undefined;
    const yes = parts.indexOf("--yes");
    if (yes >= 0)
        parts.splice(yes, 1);
    const [runId] = parts;
    if (parts.length !== 1 || !runId || !/^[a-zA-Z0-9_][\w-]{0,127}$/.test(runId) ||
        (yes >= 0) !== (index >= 0) ||
        (index >= 0 && (!revision || !hash.test(revision))))
        return fail(usage);
    try {
        const res = await apiPostDashboard("/api/v2/member/workflow/doc", { runId, revision }, { timeoutMs: 305000 });
        if (res.status === 0 && !revision)
            return fail("Could not reach Exodus. Check your connection and run exodus doctor.");
        if (res.status === 404)
            return fail("This server does not support workflow doc yet.");
        if (res.status === 401)
            return fail("Use your personal Exodus key.");
        if (res.status === 403)
            return fail("Check the run ID and choose a brand you manage.");
        if (res.status === 400)
            return fail(usage);
        if (res.status === 409)
            return fail("Check the run for an existing Doc or get a fresh preview without --yes and --revision.");
        if (res.status === 412)
            return fail("Connect Google Drive in the dashboard at /settings/connections?section=google-drive");
        if (res.status === 413)
            return fail("This run has too much copy for one export.");
        if (res.status === 422)
            return fail("This run has no copy to export.");
        const { brand, title, url, saved, revision: next } = res.data;
        if (!res.ok || res.data.runId !== runId)
            throw Error();
        const displayRun = memberText(runId);
        if (!revision && res.data.existing === true && workflowDocLink(url)) {
            if (json)
                return console.log(JSON.stringify({ ok: true, applied: false, runId: displayRun, existing: true, url }));
            return console.log("Open Google Doc", url);
        }
        if (typeof brand !== "string" || !brand || typeof title !== "string" || !title ||
            (revision ? !workflowDocLink(url) || typeof saved !== "boolean" :
                typeof next !== "string" || !hash.test(next)))
            throw Error();
        const info = { brand: memberText(brand), title: memberText(title), runId: displayRun, destination };
        if (json)
            return console.log(JSON.stringify({ ok: true, ...info, applied: !!revision,
                ...(revision ? { url, saved } : { revision: next }) }));
        console.log("Run", info.runId, "•", JSON.stringify(info.brand), "•", JSON.stringify(info.title), "→", info.destination);
        if (!revision)
            return console.log("Review, then repeat within 10 minutes with --yes --revision " + next);
        console.log(url);
        if (!saved)
            console.error("The Doc exists, but its link could not be saved on the run.");
    }
    catch {
        fail("Could not verify the export. Check Google Drive before trying again.");
    }
}
