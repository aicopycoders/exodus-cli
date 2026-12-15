import { isLocalPath } from "../../lib/read-bytes.js";
import { formatApiError } from "../../lib/format.js";
import { missingRouteLine } from "../../lib/route-support.js";
import { TEMPLATES_PATH, SCHEMA_PATH } from "./deps.js";
import { asErrorResult, isRecord, resolveIdErrorResult, table } from "./shared.js";
function firstLine(text) {
    const nl = text.indexOf("\n");
    return (nl === -1 ? text : text.slice(0, nl)).trim();
}
export function formatTemplatesList(templates) {
    if (templates.length === 0)
        return "No workflow templates available on this backend.";
    const lines = [
        table(["key", "label", "description"], templates.map((t) => [
            t.key,
            t.module ? `${t.label} [${t.module} module]` : t.label,
            firstLine(t.description ?? ""),
        ])),
    ];
    if (templates.some((t) => t.module)) {
        lines.push("");
        lines.push("Templates badged [<module> module] are owned by a module (e.g. video) — " +
            "their runs start from the show surfaces, not `workflow run`. Export one to " +
            "study or adapt its graph.");
    }
    lines.push("");
    lines.push("Export one to start authoring: exodus workflow templates export <key> --out my.yaml");
    return lines.join("\n");
}
const SCHEMA_LABEL_KEYS = ["kind", "face", "type", "name", "id", "code", "key", "label"];
function schemaEntryLabel(entry) {
    for (const key of SCHEMA_LABEL_KEYS) {
        const v = entry[key];
        if (typeof v === "string" && v)
            return { key, value: v };
    }
    return undefined;
}
function schemaValueLines(value, indent) {
    if (value === null || value === undefined)
        return [`${indent}(none)`];
    if (Array.isArray(value)) {
        if (value.length === 0)
            return [`${indent}(none)`];
        const lines = [];
        for (const el of value) {
            if (isRecord(el)) {
                const label = schemaEntryLabel(el);
                if (label) {
                    const parked = el["parked"] === true;
                    lines.push(`${indent}- ${label.value}${parked ? " (parked)" : ""}`);
                    const rest = { ...el };
                    delete rest[label.key];
                    if (parked)
                        delete rest["parked"];
                    lines.push(...schemaValueLines(rest, `${indent}    `));
                }
                else {
                    lines.push(`${indent}-`);
                    lines.push(...schemaValueLines(el, `${indent}    `));
                }
            }
            else {
                lines.push(`${indent}- ${String(el)}`);
            }
        }
        return lines;
    }
    if (isRecord(value)) {
        const entries = Object.entries(value);
        if (entries.length === 0)
            return [`${indent}(none)`];
        const lines = [];
        for (const [k, v] of entries) {
            if (isRecord(v) || Array.isArray(v)) {
                lines.push(`${indent}${k}:`);
                lines.push(...schemaValueLines(v, `${indent}    `));
            }
            else {
                lines.push(`${indent}${k}: ${String(v)}`);
            }
        }
        return lines;
    }
    return [`${indent}${String(value)}`];
}
const SCHEMA_SECTIONS = [
    { title: "Graph contract version", keys: ["graphVersion"] },
    { title: "Port types", keys: ["portTypes"] },
    { title: "Node kinds", keys: ["nodeKinds"] },
    { title: "Transform faces", keys: ["transformFaces"] },
    { title: "Collector policy", keys: ["collectorPolicy"] },
    { title: "Deposits", keys: ["deposits"] },
    { title: "Slots", keys: ["slots"] },
    { title: "Triggers", keys: ["triggers"] },
    { title: "Edge / graph rules", keys: ["edgeRules", "graphRules"] },
    {
        title: "Bots",
        keys: ["botsPointer", "botsPointerNote", "bots-pointer-note", "botsNote", "bots"],
    },
];
function schemaSectionValue(payload, keys) {
    for (const key of keys) {
        if (payload[key] !== undefined)
            return { key, value: payload[key] };
    }
    return undefined;
}
export function formatSchema(payload) {
    const lines = [];
    const version = payload["version"];
    lines.push(`Workflow schema${version !== undefined ? ` (version ${version})` : ""}`);
    for (const section of SCHEMA_SECTIONS) {
        const found = schemaSectionValue(payload, section.keys);
        if (!found)
            continue;
        lines.push("");
        lines.push(`${section.title}:`);
        lines.push(...schemaValueLines(found.value, "  "));
    }
    return lines.join("\n");
}
function schemaEntryIds(value) {
    if (!Array.isArray(value))
        return [];
    const ids = [];
    for (const el of value) {
        if (isRecord(el)) {
            const label = schemaEntryLabel(el);
            if (label)
                ids.push(label.value);
        }
        else if (typeof el === "string") {
            ids.push(el);
        }
    }
    return ids;
}
function formatSchemaFilter(payload, sectionKeys, axis, wanted) {
    const found = schemaSectionValue(payload, sectionKeys);
    const list = found && Array.isArray(found.value) ? found.value : [];
    const match = list.find((el) => {
        if (!isRecord(el))
            return typeof el === "string" && el === wanted;
        const label = schemaEntryLabel(el);
        return label?.value === wanted;
    });
    if (match === undefined) {
        const valid = schemaEntryIds(found?.value).join(", ") || "(none)";
        return { code: 1, lines: [`Unknown ${axis} "${wanted}". Valid ${axis}s: ${valid}`] };
    }
    const title = axis === "kind" ? "Node kind" : "Transform face";
    const lines = [`${title}: ${wanted}`];
    if (isRecord(match)) {
        const label = schemaEntryLabel(match);
        const rest = { ...match };
        if (label)
            delete rest[label.key];
        lines.push(...schemaValueLines(rest, "  "));
    }
    return { code: 0, lines };
}
export async function templatesListFlow(json, deps) {
    const res = await deps.get(TEMPLATES_PATH);
    if (!res.ok) {
        const missing = missingRouteLine(res, "workflow templates");
        if (missing)
            return { code: 1, lines: [missing] };
        return asErrorResult(res, json);
    }
    const data = res.data;
    if (json)
        return { code: 0, lines: [JSON.stringify(data)] };
    return { code: 0, lines: [formatTemplatesList(data.templates ?? [])] };
}
export async function templatesExportFlow(key, opts, deps) {
    if (opts.out && !isLocalPath(opts.out)) {
        return resolveIdErrorResult(Error("Choose an output file on this computer."), !!opts.json);
    }
    const query = opts.json
        ? `?key=${encodeURIComponent(key)}&format=json`
        : `?key=${encodeURIComponent(key)}`;
    const res = await deps.getText(`${TEMPLATES_PATH}${query}`);
    if (!res.ok) {
        let parsedBody = res.data;
        try {
            parsedBody = JSON.parse(res.data);
        }
        catch {
        }
        const missing = missingRouteLine({ ...res, data: parsedBody }, "workflow templates export");
        if (missing)
            return { code: 1, lines: [missing] };
        return { code: 1, lines: [formatTextError(res)] };
    }
    const doc = res.data;
    if (opts.out) {
        const text = doc.endsWith("\n") ? doc : `${doc}\n`;
        deps.writeFile(opts.out, text);
        return { code: 0, lines: [`Wrote template "${key}" to ${opts.out}.`] };
    }
    return { code: 0, lines: [doc.endsWith("\n") ? doc.slice(0, -1) : doc] };
}
function formatTextError(res) {
    const body = res.data;
    let parsed;
    try {
        parsed = JSON.parse(body);
    }
    catch {
        const snippet = body.replace(/\s+/g, " ").trim().slice(0, 300);
        return formatApiError({ ok: false, status: res.status, data: snippet || "(empty response)" });
    }
    return formatApiError({ ok: false, status: res.status, data: parsed });
}
export async function schemaFlow(opts, deps) {
    const res = await deps.get(SCHEMA_PATH);
    if (!res.ok) {
        const missing = missingRouteLine(res, "workflow schema");
        if (missing)
            return { code: 1, lines: [missing] };
        return asErrorResult(res, opts.json);
    }
    if (opts.json)
        return { code: 0, lines: [JSON.stringify(res.data)] };
    const payload = isRecord(res.data) ? res.data : {};
    if (opts.kind !== undefined) {
        return formatSchemaFilter(payload, ["nodeKinds"], "kind", opts.kind);
    }
    if (opts.face !== undefined) {
        return formatSchemaFilter(payload, ["transformFaces"], "face", opts.face);
    }
    return { code: 0, lines: [formatSchema(payload)] };
}
