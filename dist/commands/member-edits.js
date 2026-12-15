import { apiPost } from "../lib/client.js";
import { workflowField, workflowText } from "../lib/redact-links.js";
import { memberError } from "../lib/crash-scrub.js";
import { terminalText } from "./brand/info.js";
import { dictionaryUsedLine } from "./brand/dictionary.js";
function display(action, data) {
    const line = (value) => terminalText(value).replace(/\n/g, "\\n").replace(/\t/g, "\\t");
    if (data.row && data.was) {
        console.log(line(`${data.was.word} → ${data.row.word} (said as ${data.row.saidAs}) in ${data.brand}`));
        return console.log(line(dictionaryUsedLine(data.usedFor, data.hardWord)));
    }
    if (data.id && data.name && !data.preview) {
        const verb = action === "workflow/archive" ? "Archived" : action === "workflow/rename" ? "Renamed" : "Restored";
        const version = data.version === undefined ? "" : " · Version " + data.version;
        return console.log(line(`${verb} ${data.name} (${data.id}) in ${data.brand}`) + "\nUpdated " + line(data.updatedAt ?? "") + version);
    }
    let shortened = false;
    const text = JSON.stringify(data, (_, value) => {
        if (typeof value !== "string" || value.length <= 1200)
            return value;
        shortened = true;
        return value.slice(0, 1200) + "…";
    }, 2);
    console.log(terminalText(text) + (shortened ? "\nLong text shortened. Use --json for full text." : ""));
    if (data.preview)
        console.log("Review both versions. Repeat with --apply and the preview code to restore.");
}
function request(action, args) {
    const values = new Map();
    let id;
    const usage = () => Error("Check the id, word and options in --help.");
    for (let i = 0; i < args.length; i++) {
        const key = args[i];
        if (key === "--json")
            continue;
        if (!key.startsWith("--")) {
            if (id !== undefined)
                throw usage();
            id = key;
            continue;
        }
        const value = args[++i];
        if (!value?.trim() || value.startsWith("--") || values.has(key))
            throw usage();
        values.set(key, value);
    }
    if (!id?.trim())
        throw usage();
    function take(key) {
        const value = values.get(key);
        values.delete(key);
        return value;
    }
    function body() {
        if (action === "dictionary/edit") {
            const newWord = take("--word"), saidAs = take("--say");
            if (!newWord || !saidAs)
                throw Error("Supply --word and --say.");
            return { word: id, newWord, saidAs };
        }
        if (action === "workflow/inspect")
            return { runId: id, nodeId: take("--node") };
        if (action === "workflow/rename") {
            const name = take("--name"), expectedUpdatedAt = take("--expected-updated-at");
            if (!name || !expectedUpdatedAt)
                throw Error("Supply --name and --expected-updated-at from workflow list --json.");
            return { id, name, expectedUpdatedAt };
        }
        if (action === "workflow/restore" && values.has("--version")) {
            const raw = take("--version");
            if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw)))
                throw Error("Choose a positive version number.");
            return { id, version: Number(raw), apply: take("--apply") };
        }
        return { id };
    }
    const result = body();
    if (values.size)
        throw usage();
    return result;
}
export async function runMemberEdit(action, args) {
    const json = args.includes("--json");
    try {
        let start = 0;
        const path = action.startsWith("dictionary/") ? action.split("/") : [action.slice("workflow/".length)];
        for (const word of path) {
            while (args[start] === "--json")
                start++;
            if (args[start++] !== word)
                throw Error("Check the command in --help.");
        }
        const body = request(action, args.slice(start));
        const res = await apiPost("/api/v2/member/" + action, body).catch(() => {
            throw Error("Could not read the reply. Check the dashboard before retrying.");
        });
        if (res.status === 404)
            throw Error("This server lacks this command. Use the dashboard.");
        if (res.status >= 500)
            throw Error("Server error. Check the dashboard before retrying.");
        const error = res.data?.error;
        if (!res.ok) {
            const message = typeof error === "string" ? error : error?.message;
            throw Error(message && !message.startsWith("Non-JSON") ? message : "Request failed. Check the dashboard.");
        }
        if (!res.data?.brand)
            throw Error("Check the selected brand before retrying.");
        const reply = JSON.stringify({ ok: true, ...res.data }, workflowField);
        if (json)
            return console.log(reply);
        display(action, JSON.parse(reply));
    }
    catch (e) {
        const error = terminalText(workflowText(memberError(e instanceof Error ? e.message : "Request failed.")));
        if (json)
            console.log(JSON.stringify({ ok: false, error }));
        else
            console.error(error);
        process.exitCode = 1;
    }
}
