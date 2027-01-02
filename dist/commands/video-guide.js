import { memberText } from "../lib/redact-links.js";
import { sanitizeForTerminal } from "../lib/meta-ads.js";
import { jobApiError } from "./video-job.js";
import { noAnswer } from "./video-member.js";
function readGuide(data) {
    if (!data || typeof data !== "object")
        return;
    if ("pages" in data) {
        if (Array.isArray(data.pages) && data.pages.length && data.pages.every(page => typeof page === "string" && page.trim())) {
            return { pages: data.pages };
        }
        return;
    }
    if (!("version" in data) || typeof data.version !== "string")
        return;
    if (!("text" in data) || typeof data.text !== "string" || !data.text.trim())
        return;
    const run = "run" in data ? data.run : undefined;
    if (run !== undefined && typeof run !== "string")
        return;
    return { version: data.version, run, text: data.text };
}
export async function runGuideCommand(args, deps) {
    const json = args.includes("--json");
    const [command, ...pages] = args.filter(arg => arg !== "--json");
    function fail(error) {
        if (json)
            console.log(JSON.stringify({ ok: false, error }));
        else
            console.error(error);
        process.exitCode = 1;
    }
    if (command !== "guide" || pages.length > 1 || pages[0]?.startsWith("-")) {
        return fail("Usage: exodus video guide [page] [--json]");
    }
    const query = pages.length ? "?page=" + encodeURIComponent(pages[0]) : "";
    const result = await deps.get("/api/v2/video/guide" + query).catch(noAnswer);
    if (result.status === 502 || (!result.ok && !result.data)) {
        return fail("Exodus could not load the video guide. Try again in a moment.");
    }
    if (!result.ok)
        return fail(memberText(sanitizeForTerminal(jobApiError(result, "exodus video guide"))));
    const guide = readGuide(result.data);
    if (!guide)
        return fail("Exodus returned an unreadable video guide. Try again in a moment.");
    if (json)
        process.stdout.write(JSON.stringify(guide) + "\n");
    else if (guide.pages)
        process.stdout.write(guide.pages.join("\n") + "\n");
    else
        process.stdout.write(guide.text);
}
