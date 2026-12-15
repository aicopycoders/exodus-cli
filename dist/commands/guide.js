import { terminalText } from "./brand/info.js";
import { apiGet, apiPost } from "../lib/client.js";
import { guideEntry, guideRelease, guideText, guideTurn } from "../lib/guide-reply.js";
const searchNote = "The CLI matches words. The dashboard ranks results by meaning, so matches and order can differ.";
const base = "/api/v2/member/guide/";
const usage = [
    "exodus guide search <text> [--json]   Search approved Playbook questions and demos by word (up to 8 matches).",
    "exodus guide history [--json]         Read your latest 50 saved Q&A turns.",
    "exodus guide releases [--json]        Read release notes and find the current announcement ID.",
    "exodus guide dismiss <id> [--json]    Mark that announcement as seen for your account.",
];
export const helpText = ["exodus guide — Search the Playbook and read past answers and release notes",
    ...usage, "Free with your personal key. Quote search text containing spaces. No new answer is generated."].join("\n");
export function subcommandHelp() {
    return usage.find(line => line.split(" ")[2] === process.argv[3]) ?? null;
}
class GuideError extends Error {
}
function request(action, args) {
    const value = args[0];
    if (action === "search" && args.length === 1 && value.trim() && value.length <= 300 && !value.startsWith("--"))
        return apiGet(base + "search?q=" + encodeURIComponent(value));
    if (action === "dismiss" && args.length === 1 && /^\d+\.\d+(?:\.\d+)?$/.test(value) && value.length <= 64)
        return apiPost(base + "dismiss", { id: value });
    if ((action === "history" || action === "releases") && !args.length)
        return apiGet(base + action);
    throw new GuideError("Check exodus guide --help. Use 1 to 300 characters for search or the current release ID for dismiss.");
}
function publicReply(action, data) {
    const hasMore = typeof data.hasMore === "boolean" ? data.hasMore : undefined;
    if (action === "search")
        return { entries: data.entries?.map(entry => guideEntry(entry, guideText)), hasMore };
    if (action === "history")
        return { history: data.history?.map(turn => guideTurn(turn, guideText)), hasMore };
    const id = data.id && guideText(data.id);
    const seen = typeof data.seen === "boolean" ? data.seen : undefined;
    if (action === "dismiss")
        return { id, seen };
    return { id, seen, releases: data.releases?.map(note => guideRelease(note, guideText)),
        path: data.path === "/whats-new" ? data.path : undefined };
}
function lines(action, data, id) {
    if (action === "search" && Array.isArray(data.entries)) {
        if (!data.entries.length)
            return ["No Playbook entries matched these words."];
        return [...data.entries.map(entry => [entry.heading, entry.body, ...entry.steps, entry.path].join("\n")),
            ...(data.hasMore ? ["More matches available. Try more specific words."] : [])];
    }
    if (action === "history" && Array.isArray(data.history)) {
        if (!data.history.length)
            return ["No saved questions yet."];
        return [...data.history.map(turn => [turn.id, turn.question, turn.answer ?? (turn.status === "failed" ? "This question failed. Ask it again on the dashboard." : "No answer saved.")].join("\n")),
            ...(data.hasMore ? ["Showing the latest 50 questions."] : [])];
    }
    if (action === "releases" && data.id && typeof data.seen === "boolean" && Array.isArray(data.releases))
        return ["Current announcement " + data.id + (data.seen ? " (seen)" : " (unseen)"),
            ...data.releases.map(release => release.markdown)];
    if (action === "dismiss" && data.id === id && data.seen === true)
        return ["Marked release " + id + " as seen."];
    throw new GuideError("The server returned an incomplete guide reply.");
}
export async function run(flags = {}) {
    const args = process.argv.slice(3);
    const json = flags.json === true || args.includes("--json");
    if (args.includes("--json"))
        args.splice(args.indexOf("--json"), 1);
    const action = args.shift() ?? "";
    try {
        const { ok, data, status } = await request(action, args);
        if (!ok || !data) {
            throw new GuideError(status === 404 ? "This server does not support guide yet. Use the dashboard."
                : status === 401 ? "Use your personal Exodus key."
                    : status === 403 ? "Choose a brand you manage with exodus brand use."
                        : status === 400 && action === "dismiss" ? "Check the current ID with exodus guide releases."
                            : "Could not complete the guide request. Check your connection and account.");
        }
        const reply = publicReply(action, data);
        const output = lines(action, reply, args[0]);
        const note = action === "search" ? searchNote : undefined;
        if (note)
            output.push(note);
        console.log(json ? JSON.stringify({ ok: true, ...reply, note }) : terminalText(output.join("\n\n")));
    }
    catch (e) {
        process.exitCode = 1;
        const error = e instanceof GuideError ? e.message : "Could not complete the guide request.";
        if (json)
            console.log(JSON.stringify({ ok: false, error }));
        else
            console.error(error);
    }
}
