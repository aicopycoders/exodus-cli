import { LIST_PATH, DESCRIBE_PATH } from "./deps.js";
import { asErrorResult, resolveIdErrorResult, dateOnly, table, resolveWorkflowId } from "./shared.js";
export function formatWorkflowList(workflows) {
    if (workflows.length === 0)
        return "No workflows found for the active brand.";
    return table(["name", "nodes", "edges", "updated", "id"], workflows.map((w) => [
        w.isCrossBrand && w.homeBrandName ? `${w.name} · from ${w.homeBrandName}` : w.name,
        String(w.nodeCount),
        String(w.edgeCount),
        dateOnly(w.updatedAt),
        w._id,
    ]));
}
function inputValueHint(input) {
    const open = input.allowOther ? ", or your own answer" : "";
    if (input.type === "select") {
        const options = input.options ?? [];
        return options.length > 0 ? `one of: ${options.join(", ")}${open}` : undefined;
    }
    if (input.type === "multi-select") {
        const options = input.options ?? [];
        return options.length > 0
            ? `one or more of: ${options.join(", ")} (comma-separated)${open}`
            : undefined;
    }
    if (input.type === "toggle")
        return "true or false";
    return undefined;
}
export function deliveryTypeWord(type) {
    switch (type) {
        case "text":
            return "text";
        case "structured":
            return "structured data";
        case "asset":
            return "file";
        case "collection":
            return "set of files";
        default:
            return type;
    }
}
export function deliveryContractLines(deliveries) {
    if (deliveries === undefined)
        return [];
    if (deliveries.length === 0)
        return ["Delivers: nothing — no Output node."];
    const lines = [`Delivers (${deliveries.length}):`];
    const ordered = deliveries
        .map((delivery, index) => ({ delivery, index }))
        .sort((a, b) => (a.delivery.order ?? a.index) - (b.delivery.order ?? b.index) || a.index - b.index)
        .map((entry) => entry.delivery);
    for (const delivery of ordered) {
        lines.push(`  ${delivery.label} (${delivery.key}) — ${deliveryTypeWord(delivery.type)}`);
        if (delivery.description)
            lines.push(`      ${delivery.description}`);
    }
    return lines;
}
export function formatDescribe(res) {
    const lines = [];
    lines.push(`Workflow — ${res.name}`);
    lines.push(`workflowId:  ${res.workflowId}`);
    if (res.description)
        lines.push(`description:  ${res.description}`);
    lines.push(`updated:     ${dateOnly(res.updatedAt)}`);
    if (res.warnings && res.warnings.length > 0) {
        lines.push("");
        lines.push(`✗ ${res.warnings.length === 1 ? "Warning" : "Warnings"}:`);
        for (const warning of res.warnings)
            lines.push(`  ✗ ${warning}`);
    }
    lines.push("");
    lines.push(`Inputs (${res.inputs.length}):`);
    if (res.inputs.length === 0) {
        lines.push("  (none — this workflow takes no run inputs)");
    }
    else {
        for (const input of res.inputs) {
            const req = input.required ? "required" : "optional";
            const type = input.type && input.type !== "text" ? ` (${input.type})` : "";
            const bundle = input.bundleSize !== undefined ? `, bundle=${input.bundleSize}` : "";
            const family = input.source === "asset" && input.assetType ? ` (${input.assetType})` : "";
            const label = input.label ? ` (${input.label})` : "";
            lines.push(`  ${input.fieldName}${label} — ${input.source}${family}${type}, ${req}${bundle}`);
            const hint = inputValueHint(input);
            if (hint)
                lines.push(`      ${hint}`);
            if (input.description)
                lines.push(`      ${input.description}`);
        }
    }
    lines.push("");
    lines.push(`Prerequisites (${res.prerequisites.length}):`);
    if (res.prerequisites.length === 0) {
        lines.push("  (none — no stored primers required)");
    }
    else {
        for (const prereq of res.prerequisites) {
            const mark = prereq.stored ? "✓ stored" : "✗ MISSING";
            lines.push(`  ${mark}  ${prereq.primerKind} primer  (nodes: ${prereq.nodeIds.join(", ")})`);
        }
        const missing = res.prerequisites.filter((p) => !p.stored);
        if (missing.length > 0) {
            lines.push("");
            lines.push(`  ✗ ${missing.length} primer(s) not stored for this brand — add ${missing
                .map((p) => `"${p.primerKind}"`)
                .join(", ")} before running, or those nodes fail.`);
        }
    }
    lines.push("");
    lines.push(`Outputs (${res.outputs.length}):`);
    if (res.outputs.length === 0) {
        lines.push("  (none wired into an Output node)");
    }
    else {
        for (const output of res.outputs) {
            const slug = output.botSlug ? ` (${output.botSlug})` : "";
            lines.push(`  ${output.label} [${output.type}]${slug}`);
        }
    }
    const delivers = deliveryContractLines(res.deliveries);
    if (delivers.length > 0) {
        lines.push("");
        lines.push(...delivers);
    }
    return lines.join("\n");
}
export async function listFlow(json, deps) {
    const res = await deps.get(LIST_PATH);
    if (!res.ok)
        return asErrorResult(res, json);
    const data = res.data;
    return {
        code: 0,
        lines: json ? [JSON.stringify(data)] : [formatWorkflowList(data.workflows ?? [])],
    };
}
export async function describeFlow(workflowRef, opts, deps) {
    let workflowId;
    try {
        workflowId = await resolveWorkflowId(workflowRef, deps);
    }
    catch (e) {
        return resolveIdErrorResult(e, opts.json ?? false);
    }
    const res = await deps.get(`${DESCRIBE_PATH}?id=${encodeURIComponent(workflowId)}`);
    if (!res.ok)
        return asErrorResult(res, opts.json);
    if (opts.json)
        return { code: 0, lines: [JSON.stringify(res.data)] };
    return { code: 0, lines: [formatDescribe(res.data)] };
}
