import { apiPost } from "../lib/client.js";
import { workflowField } from "../lib/redact-links.js";
import { memberError } from "../lib/crash-scrub.js";
import { terminalText } from "./brand/info.js";
import { readConfig } from "./workflow/presets.js";
export const helpText = `exodus presets — Manage saved image rigs and check image prompt status
  exodus presets plans|rigs list [--json]
  exodus presets plans|rigs show <id> [--json]
  exodus presets plans|rigs save --file plan.json [--yes --revision <hash>] [--json]
  exodus presets prompts status <id> [--json]
Plans and rigs share the same library. Save a JSON object with name and config.
To update, edit the preset object from show --json, keeping id, name, version and updatedAt.
Saved rigs keep their name, and advanced model settings are not saved.
Review the preview before repeating a change with --yes --revision <hash>.
These commands start no generation.`;
const uncertain = "Could not confirm the response. Check the library before retrying.";
const hash = /^[a-f0-9]{64}$/;
export async function libraryFlow(args) {
    const json = args.includes("--json");
    const result = (code, data, text) => ({
        code, lines: [json ? JSON.stringify({ ok: !code, ...data }) : text ?? terminalText(JSON.stringify(data, null, 2))],
    });
    const fail = (error) => result(1, { error }, error);
    const [kind, action, ...rest] = args.filter(a => a !== "--json");
    if (kind === "prompts" ? action !== "status" :
        !["plans", "rigs"].includes(kind) || !["list", "show", "save"].includes(action))
        return fail(helpText);
    const write = action === "save";
    const needsId = ["show", "status"].includes(action);
    const id = needsId ? rest.shift() : undefined;
    if (needsId && (!id || !/^[\w-]+$/.test(id) || id.startsWith("--")))
        return fail(helpText);
    let file, revision, yes = false;
    while (rest.length) {
        const flag = rest.shift();
        if (flag === "--yes" && write && !yes) {
            yes = true;
            continue;
        }
        const value = rest.shift();
        if (!value || value.startsWith("--"))
            return fail(helpText);
        if (flag === "--file" && action === "save" && !file)
            file = value;
        else if (flag === "--revision" && write && !revision && hash.test(value))
            revision = value;
        else
            return fail(helpText);
    }
    if (yes !== !!revision)
        return fail("Preview first, then repeat with --yes --revision <hash>.");
    let data = id ? { id } : {};
    if (action === "save") {
        if (!file)
            return fail(helpText);
        try {
            data = readConfig(file);
        }
        catch {
            return fail("Use a regular local UTF-8 JSON file up to 1 MiB.");
        }
        if (Object.keys(data).some(k => !["id", "name", "config", "version", "updatedAt"].includes(k)) ||
            typeof data.name !== "string" || !data.config || typeof data.config !== "object" || Array.isArray(data.config) ||
            (data.id !== undefined && (!data.updatedAt || !data.version)))
            return fail("Use name and config. To update, keep id, version and updatedAt from show --json.");
    }
    try {
        const res = await apiPost("/api/v2/member/presets/" + kind + "/" + action, yes ? { ...data, apply: true, revision } : data);
        if (res.status === 401)
            return fail("Use your personal Exodus key.");
        if (res.status === 403)
            return fail("Choose a brand you manage.");
        if (res.status === 404)
            return fail("This server lacks these preset commands. Use the dashboard.");
        if (res.status === 409)
            return fail(typeof res.data?.error === "object" && res.data.error?.code === "DUPLICATE"
                ? "A saved rig already has this name. Update it from show --json or choose another name."
                : "Review the latest saved rig with show and preview again.");
        if (res.status === 400) {
            const error = res.data?.error;
            if (write && typeof error === "object" && error?.code === "INVALID_RIG" && typeof error.message === "string" && error.message.trim())
                return fail(terminalText(memberError(error.message.slice(0, 500))));
            return fail("Check the id, name, configuration and saved version.");
        }
        if (!res.ok || !res.data?.brand)
            return fail(uncertain);
        const reply = JSON.parse(JSON.stringify(res.data, workflowField));
        const { brand, preset, presets, current, proposed, status, model, prompt } = reply;
        if (action === "list" && Array.isArray(presets))
            return result(0, { brand, presets });
        if (action === "show" && preset && preset.id === id)
            return result(0, { brand, preset });
        if (action === "status" && reply.id === id && status && ["running", "done", "failed"].includes(status))
            return result(0, { brand, id, status, model,
                ...(status === "done" && typeof prompt === "string" && { prompt }),
                ...(status === "failed" && { error: "Prompt generation failed." }) });
        if (!write)
            return fail(uncertain);
        if (!yes) {
            if (!reply.revision || !hash.test(reply.revision) ||
                (data.id ? current?.id !== data.id : current !== null) ||
                !proposed)
                return fail(uncertain);
            const next = "Review and repeat with --yes --revision " + reply.revision;
            return result(0, { brand, current, proposed, revision: reply.revision, applied: false, next });
        }
        if (preset?.id && (!data.id || preset.id === data.id))
            return result(0, { brand, preset, applied: true });
        return fail(uncertain);
    }
    catch {
        return fail(uncertain);
    }
}
export async function run() {
    const result = await libraryFlow(process.argv.slice(3));
    console.log(result.lines[0]);
    if (result.code)
        process.exitCode = result.code;
}
