import { isLocalPath } from "../../lib/read-bytes.js";
import { formatApiError } from "../../lib/format.js";
import { DESCRIBE_PATH } from "./deps.js";
import { isRecord } from "./shared.js";
import { expandInputValue, normalizeMultiValue } from "./runFlags.js";
import { sizeLabel, acceptedLabel, looksLikePath, planAssetUpload, pushAssetFile, looksLikeFileArgument } from "./assetUpload.js";
function formatInputProblems(problems) {
    if (problems.length === 1)
        return problems[0];
    return [
        `${problems.length} of the --input values can't be used:`,
        ...problems.map((line) => `  ${line}`),
    ].join("\n");
}
function withReusableAssetIds(message, done) {
    if (done.length === 0)
        return message;
    const flags = done.map((d) => `--input ${d.field}=${d.assetId}`).join(" ");
    return (`${message}\n` +
        `These files did upload — pass their ids to skip re-uploading them: ${flags}`);
}
export const NO_DELIVERIES_WARNING = "Warning: this workflow has no Output node — the run will finish with no named " +
    "deliveries (nothing for --out to save, and nothing to send to a webhook).";
export function noDeliveriesWarning(described) {
    if (!isRecord(described))
        return undefined;
    const deliveries = described["deliveries"];
    if (Array.isArray(deliveries)) {
        return deliveries.length === 0 ? NO_DELIVERIES_WARNING : undefined;
    }
    return undefined;
}
export function serverWarningsToPrint(serverWarnings, alreadyPrinted) {
    if (!Array.isArray(serverWarnings))
        return [];
    const key = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const printedKeys = new Set(alreadyPrinted.map(key));
    const saidNoDeliveries = alreadyPrinted.includes(NO_DELIVERIES_WARNING);
    const out = [];
    for (const raw of serverWarnings) {
        if (typeof raw !== "string")
            continue;
        const text = raw.trim();
        if (text === "")
            continue;
        const k = key(text);
        if (printedKeys.has(k))
            continue;
        if (saidNoDeliveries && (k.includes("no output node") || k.includes("no named deliver"))) {
            continue;
        }
        printedKeys.add(k);
        out.push(text);
    }
    return out;
}
export async function prepareRunInputs(workflowId, raw, deps, note) {
    const described = await deps.get(`${DESCRIBE_PATH}?id=${encodeURIComponent(workflowId)}`);
    if (!described.ok) {
        const fileish = Object.keys(raw).filter((key) => looksLikeFileArgument(raw[key], deps));
        if (fileish.length > 0) {
            const reason = formatApiError(described).split("\n")[0];
            throw new Error(`--input ${fileish.join(", ")}: couldn't confirm this workflow's inputs ` +
                `(describe failed: ${reason}) — retry, or pass an already-uploaded asset id ` +
                `instead of a file path.`);
        }
        const text = {};
        for (const [key, value] of Object.entries(raw)) {
            text[key] = expandInputValue(key, value, deps.readFile);
        }
        return { inputs: text, warnings: [] };
    }
    const warnings = [];
    const noDeliveries = noDeliveriesWarning(described.data);
    if (noDeliveries)
        warnings.push(noDeliveries);
    const descriptors = described.data.inputs ?? [];
    const assetFields = new Map();
    const multiFields = new Set();
    for (const descriptor of descriptors) {
        if (descriptor?.source === "asset")
            assetFields.set(descriptor.fieldName, descriptor);
        if (descriptor?.type === "multi-select")
            multiFields.add(descriptor.fieldName);
    }
    const missing = [...assetFields.values()].filter((d) => d.required && (raw[d.fieldName] ?? "").trim() === "");
    if (missing.length > 0) {
        const names = missing.map((d) => d.fieldName).join(", ");
        const first = missing[0];
        throw new Error(`Missing required file input(s): ${names}. Pass each one as a local file ` +
            `or a URL — e.g. --input ${first.fieldName}=./path/to/file or ` +
            `--input ${first.fieldName}=https://…` +
            (first.assetType ? ` (${acceptedLabel(first.assetType)})` : ""));
    }
    const prepared = {};
    const planned = [];
    const problems = [];
    for (const [key, value] of Object.entries(raw)) {
        const descriptor = assetFields.get(key);
        if (!descriptor) {
            try {
                const expanded = expandInputValue(key, value, deps.readFile);
                prepared[key] = multiFields.has(key)
                    ? normalizeMultiValue(expanded)
                    : expanded;
            }
            catch (e) {
                problems.push(e instanceof Error ? e.message : String(e));
            }
            continue;
        }
        if (/^https?:\/\//i.test(value)) {
            prepared[key] = value;
            continue;
        }
        const hinted = value.startsWith("@");
        const candidate = hinted ? value.slice(1) : value;
        const local = isLocalPath(candidate);
        const stat = local ? deps.statFile?.(candidate) : null;
        if (!stat) {
            if (hinted || !local || looksLikePath(candidate)) {
                problems.push(`--input ${key}: file not found: ${candidate}`);
                continue;
            }
            prepared[key] = value;
            continue;
        }
        try {
            planned.push(planAssetUpload(key, candidate, stat.size, descriptor.assetType, deps));
        }
        catch (e) {
            problems.push(e instanceof Error ? e.message : String(e));
        }
    }
    if (problems.length > 0)
        throw new Error(formatInputProblems(problems));
    const done = [];
    for (const plan of planned) {
        let uploaded;
        try {
            uploaded = await pushAssetFile(plan, deps);
        }
        catch (e) {
            const message = e instanceof Error ? e.message : String(e);
            throw new Error(withReusableAssetIds(message, done));
        }
        note(`  uploaded ${plan.name} → ${plan.field} (${uploaded.mediaType}, ${sizeLabel(plan.size)})`);
        prepared[plan.field] = uploaded.assetId;
        done.push({ field: plan.field, assetId: uploaded.assetId });
    }
    return { inputs: prepared, warnings };
}
