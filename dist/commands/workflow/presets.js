import fs from "node:fs";
import { apiPost } from "../../lib/client.js";
import { memberError } from "../../lib/crash-scrub.js";
import { readBytes } from "../../lib/read-bytes.js";
import { presetText } from "../../lib/preset-text.js";
import { terminalText } from "../brand/info.js";
const usage = "Use workflow presets list|show|save|edit [id] --kind fill|brief|schema [--file config.json] [--yes] or workflow presets remove <id> --kind fill|schema [--yes --updated-at <updatedAt>].";
const uncertain = "Could not confirm the request. Check the preset list before retrying.";
class PresetError extends Error {
}
export function readConfig(file) {
    try {
        if (/^(?:[a-z][a-z0-9+.-]+:|[/\\]{2})/i.test(file.trim()))
            throw Error();
        const stat = fs.lstatSync(file);
        if (!stat.isFile() || stat.nlink !== 1 || stat.size > 1024 * 1024)
            throw Error();
        const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
        try {
            const current = fs.fstatSync(fd);
            if (!current.isFile() || current.nlink !== 1 || current.ino !== stat.ino || current.dev !== stat.dev ||
                current.size !== stat.size)
                throw Error();
            const bytes = readBytes(fd, stat.size);
            if (fs.readSync(fd, Buffer.alloc(1), 0, 1, stat.size))
                throw Error();
            const data = JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(bytes));
            if (!data || typeof data !== "object" || Array.isArray(data))
                throw Error();
            return data;
        }
        finally {
            fs.closeSync(fd);
        }
    }
    catch {
        throw new PresetError("Use a regular local UTF-8 JSON file up to 1 MiB.");
    }
}
async function request(action, input, brand) {
    const res = await apiPost("/api/v2/member/workflow/presets/" + action, input, brand ? { activeBrandOverride: brand } : undefined);
    if (!res.ok) {
        switch (res.status) {
            case 404: throw new PresetError("This server lacks preset commands. Use the workflow dashboard.");
            case 401: throw new PresetError("Use your personal Exodus key.");
            case 403: throw new PresetError("Choose a brand you manage.");
            case 409: throw new PresetError(res.data?.error?.code === "DUPLICATE"
                ? "That name is taken. Edit the existing preset or choose another name."
                : "This preset changed. Review it with show and use its latest updatedAt.");
            case 400: {
                const reason = res.data?.error?.message;
                throw new PresetError(res.data?.error?.code === "MASKED"
                    ? "Edit this preset in the dashboard to keep hidden details."
                    : typeof reason === "string" && reason.trim() ? terminalText(memberError(reason.slice(0, 500)))
                        : "Check the preset id, name, workflow, fields and timestamp.");
            }
            default: throw new PresetError(uncertain);
        }
    }
    if (!res.data?.brand || (brand && res.data.brand !== brand))
        throw new PresetError(uncertain);
    const fillValues = new WeakSet();
    if (input.kind === "fill") {
        const { preset, presets, current, proposed } = res.data;
        for (const row of [preset, current, proposed, ...(Array.isArray(presets) ? presets : [])]) {
            const values = row?.values;
            if (values && typeof values === "object" && !Array.isArray(values))
                fillValues.add(values);
        }
    }
    const visible = JSON.parse(JSON.stringify(res.data, function (key, value) {
        if (presetText(key) !== key || (!fillValues.has(this) && /storageIds?$/i.test(key)))
            return undefined;
        return typeof value === "string" ? presetText(value) : value;
    }));
    return visible;
}
export async function presetsFlow(args) {
    const json = args.includes("--json");
    const result = (code, data, text) => ({
        code, lines: [json ? JSON.stringify({ ok: !code, ...data }) : text],
    });
    try {
        const [action, ...rest] = args.filter(a => a !== "--json");
        if (!["list", "show", "save", "edit", "remove"].includes(action))
            throw new PresetError(usage);
        const needsId = ["show", "edit", "remove"].includes(action);
        const id = needsId && !rest[0]?.startsWith("--") ? rest.shift() : undefined;
        let kind, file, reviewed, yes = false;
        while (rest.length) {
            const flag = rest.shift();
            if (flag === "--yes" && !yes) {
                yes = true;
                continue;
            }
            const value = rest.shift();
            if (!value || value.startsWith("--"))
                throw new PresetError(usage);
            if (flag === "--kind" && !kind)
                kind = value;
            else if (flag === "--file" && !file)
                file = value;
            else if (flag === "--updated-at" && !reviewed && action === "remove")
                reviewed = value;
            else
                throw new PresetError(usage);
        }
        if (action === "remove" && kind === "brief")
            throw new PresetError("Briefs cannot be removed from the CLI. The dashboard keeps them.");
        if (needsId && (!id || !/^[\w-]+$/.test(id)))
            throw new PresetError(usage);
        const write = action === "save" || action === "edit";
        if (!kind || !["fill", "brief", "schema"].includes(kind) || write !== !!file ||
            (yes && !write && action !== "remove"))
            throw new PresetError(usage);
        const config = file ? readConfig(file) : undefined;
        if (action === "remove" && yes && !reviewed)
            throw new PresetError("Preview the removal first, then repeat with --yes --updated-at copied from the preview.");
        const expectedUpdatedAt = action === "remove" ? reviewed : config?.expectedUpdatedAt;
        if (action === "edit") {
            if (typeof expectedUpdatedAt !== "string" || !expectedUpdatedAt)
                throw new PresetError("Copy updatedAt from show into expectedUpdatedAt in the edit file.");
            delete config.expectedUpdatedAt;
        }
        else if (action !== "remove" && expectedUpdatedAt !== undefined)
            throw new PresetError(usage);
        const input = { kind, id, config, expectedUpdatedAt };
        const { brand, presets, preset, current, proposed } = await request(action, input);
        const heading = "Brand " + JSON.stringify(brand);
        const pretty = (value) => JSON.stringify(value, null, 2);
        if (action === "list" && Array.isArray(presets)) {
            const rows = presets.map(p => terminalText([p.id, JSON.stringify(p.name), p.workflowId, p.updatedAt].filter(Boolean).join("  ")));
            return result(0, { brand, presets }, heading + "\n" + (rows.join("\n") || "No presets saved."));
        }
        if (action === "show" && preset && preset.id === id)
            return result(0, { brand, preset }, heading + "\n" + pretty(preset));
        if ((!write && action !== "remove") || (id ? current?.id !== id || !current.updatedAt : current !== null) ||
            (write ? !proposed : proposed !== null))
            throw new PresetError(uncertain);
        if (expectedUpdatedAt !== undefined && expectedUpdatedAt !== current?.updatedAt)
            throw new PresetError("This preset changed. Review it with show and use its latest updatedAt.");
        const preview = { brand, current, proposed };
        const next = action === "remove"
            ? `Removal is permanent. Review this preset, then repeat with --yes --updated-at ${current.updatedAt}.`
            : "Review these changes, then repeat with --yes.";
        const lines = [heading];
        if (current)
            lines.push(action === "remove" ? "Permanently remove" : "Current", pretty(current));
        if (proposed)
            lines.push("Proposed", pretty(proposed));
        if (!yes)
            return result(0, { ...preview, applied: false, next }, [...lines, next].join("\n"));
        if (!json)
            console.error(lines.join("\n"));
        const saved = await request(action, { ...input, apply: true }, brand);
        if (action === "remove" && saved.removed === id)
            return result(0, { ...preview, applied: true, removed: id }, "Removed " + id);
        if (write && saved.preset?.id && (!id || saved.preset.id === id))
            return result(0, { brand, applied: true, preset: saved.preset }, "Saved\n" + pretty(saved.preset));
        throw new PresetError(uncertain);
    }
    catch (error) {
        const message = error instanceof PresetError ? error.message : uncertain;
        return result(1, { error: message }, message);
    }
}
