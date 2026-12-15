import { requireLocalPath } from "../../lib/read-bytes.js";
import { formatApiError } from "../../lib/format.js";
import { workflowToYaml, parseWorkflowText } from "../../lib/workflowText.js";
import { missingRouteLine } from "../../lib/route-support.js";
import { getChannel } from "../../lib/channel.js";
import { EXPORT_PATH, IMPORT_PATH, VERSIONS_PATH, VERSIONS_CAP } from "./deps.js";
import { asErrorResult, resolveIdErrorResult, isRecord, dateOnly, resolveWorkflowId } from "./shared.js";
export function formatWorkflowVersions(versions) {
    if (versions.length === 0) {
        return "no saved versions yet — versions start recording on the workflow's next save";
    }
    const lines = versions.map((v) => {
        const by = v.savedByName ? ` · by ${v.savedByName}` : "";
        return `v${v.version} · ${v.name} · saved ${dateOnly(v.savedAt)}${by}`;
    });
    if (versions.length === VERSIONS_CAP) {
        lines.push("");
        lines.push(`(showing the ${VERSIONS_CAP} most recent versions — older versions may exist beyond this cap)`);
    }
    return lines.join("\n");
}
export function formatImportSummary(result, mode = {}) {
    const lines = [];
    const heading = mode.validate
        ? "Workflow validation passed:"
        : mode.dryRun
            ? "Workflow import preview:"
            : result.created
                ? "Workflow imported."
                : mode.update
                    ? "Workflow updated."
                    : "Workflow import preview:";
    lines.push(heading);
    lines.push(`name:        ${result.name}`);
    if (result.workflowId)
        lines.push(`workflowId:  ${result.workflowId}`);
    lines.push(`nodes:       ${result.nodeCount}`);
    lines.push(`edges:       ${result.edgeCount}`);
    if (result.triggers && result.triggers.length > 0) {
        lines.push("");
        const enabledCount = result.triggers.filter((t) => t.enabled).length;
        lines.push(`Triggers (${result.triggers.length}):`);
        for (const t of result.triggers) {
            const detail = t.type === "event" ? `event (${t.event})` : `cron (${t.cron})`;
            if (t.enabled) {
                const fires = t.type === "event"
                    ? t.event === "winner-promoted"
                        ? "fires on every promote"
                        : `fires on ${t.event}`
                    : `fires on schedule ${t.cron}`;
                lines.push(`  ⚠ ${detail} — ENABLED, ${fires}`);
            }
            else {
                lines.push(`  ${detail} — disabled`);
            }
        }
        if (enabledCount > 0) {
            lines.push(`  ⚠ ${enabledCount} enabled trigger${enabledCount === 1 ? "" : "s"} armed — a background run may start on the owner's keys. Disable with: exodus workflow triggers <id> disable <n>`);
        }
    }
    if (result.unresolved.length > 0) {
        lines.push("");
        lines.push(`Unresolved references (${result.unresolved.length}):`);
        for (const ref of result.unresolved) {
            lines.push(`  ${ref.nodeId.padEnd(20)} ${ref.ref.padEnd(7)} ${ref.value} — ${ref.message}`);
        }
    }
    if (result.warnings.length > 0) {
        lines.push("");
        lines.push(`Warnings (${result.warnings.length}):`);
        for (const warning of result.warnings)
            lines.push(`  ${warning}`);
    }
    return lines.join("\n");
}
function graphIssueLines(issue) {
    const node = issue.nodeId ? ` [node ${issue.nodeId}]` : "";
    const port = issue.portId ? ` [port ${issue.portId}]` : "";
    const edge = !issue.nodeId && issue.edgeId ? ` [edge ${issue.edgeId}]` : "";
    const out = [`${issue.code}${node}${edge}${port}: ${issue.message}`];
    if (issue.remedy)
        out.push(`  fix: ${issue.remedy}`);
    return out;
}
function formatImportError(res) {
    const data = isRecord(res.data) ? res.data : {};
    const err = isRecord(data.error) ? data.error : {};
    const code = typeof err.code === "string" ? err.code : undefined;
    const message = typeof err.message === "string" ? err.message : "Import failed";
    if (code === "INVALID_GRAPH") {
        const issues = Array.isArray(data.issues) ? data.issues : [];
        const lines = [`Import rejected — invalid graph: ${message}`];
        if (issues.length > 0) {
            lines.push("");
            lines.push(`Issues (${issues.length}):`);
            for (const issue of issues)
                lines.push(...graphIssueLines(issue));
        }
        return lines.join("\n");
    }
    if (code === "CONFLICT") {
        const lines = [`Import conflict — ${message}`];
        if (typeof data.currentUpdatedAt === "string") {
            lines.push(`current updatedAt: ${data.currentUpdatedAt}`);
        }
        const remedy = typeof data.remedy === "string"
            ? data.remedy
            : "Re-export the workflow, reapply your edits, and import again with the fresh updatedAt.";
        lines.push(`fix: ${remedy}`);
        return lines.join("\n");
    }
    return formatApiError(res);
}
export async function exportFlow(workflowRef, opts, deps) {
    let workflowId;
    try {
        if (opts.out)
            requireLocalPath(opts.out);
        workflowId = await resolveWorkflowId(workflowRef, deps);
    }
    catch (e) {
        return resolveIdErrorResult(e, opts.json ?? false);
    }
    const versionParam = opts.version !== undefined ? `&version=${encodeURIComponent(String(opts.version))}` : "";
    const res = await deps.get(`${EXPORT_PATH}?id=${encodeURIComponent(workflowId)}${versionParam}`);
    if (!res.ok)
        return asErrorResult(res, false);
    const doc = opts.json
        ? JSON.stringify(res.data, null, 2)
        : workflowToYaml(res.data);
    if (opts.out) {
        const text = doc.endsWith("\n") ? doc : `${doc}\n`;
        deps.writeFile(opts.out, text);
        return { code: 0, lines: [`Wrote workflow contract to ${opts.out}.`] };
    }
    return { code: 0, lines: [doc.endsWith("\n") ? doc.slice(0, -1) : doc] };
}
export function parseVersionFlag(flags) {
    const raw = flags["version"];
    if (raw === undefined)
        return undefined;
    if (typeof raw !== "string")
        throw new Error("--version requires a positive integer");
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1) {
        throw new Error(`--version must be a positive integer (got "${raw}")`);
    }
    return n;
}
export async function versionsFlow(workflowRef, opts, deps, channel = getChannel()) {
    let workflowId;
    try {
        workflowId = await resolveWorkflowId(workflowRef, deps);
    }
    catch (e) {
        return resolveIdErrorResult(e, opts.json ?? false);
    }
    const res = await deps.get(`${VERSIONS_PATH}?id=${encodeURIComponent(workflowId)}`);
    const unsupported = missingRouteLine(res, "workflow versions", channel);
    if (unsupported)
        return { code: 1, lines: [unsupported] };
    if (!res.ok)
        return asErrorResult(res, opts.json);
    if (opts.json)
        return { code: 0, lines: [JSON.stringify(res.data)] };
    const body = res.data;
    const versions = Array.isArray(body)
        ? body
        : (body.versions ?? []);
    return { code: 0, lines: [formatWorkflowVersions(versions)] };
}
function buildImportBody(file, opts, deps) {
    let text;
    try {
        text = (deps.readWorkflowFile ?? deps.readFile)(requireLocalPath(file));
    }
    catch {
        return { error: { code: 1, lines: [`Error: file not found: ${file}`] } };
    }
    let parsed;
    try {
        parsed = parseWorkflowText(text);
    }
    catch (e) {
        const raw = e instanceof Error ? e.message : String(e);
        const detail = raw.replace(/^workflow file is not valid YAML or JSON:?\s*/, "");
        const suffix = detail ? `: ${detail}` : "";
        return { error: { code: 1, lines: [`Error: ${file} is not valid YAML or JSON${suffix}`] } };
    }
    if (!isRecord(parsed)) {
        return {
            error: {
                code: 1,
                lines: [`Error: ${file} is not a workflow contract (expected a JSON object).`],
            },
        };
    }
    const body = { ...parsed };
    delete body.dryRun;
    delete body.targetWorkflowId;
    delete body.expectedUpdatedAt;
    if (opts.dryRun)
        body.dryRun = true;
    if (opts.update) {
        const updatedAt = typeof parsed.updatedAt === "string" ? parsed.updatedAt : undefined;
        if (!updatedAt) {
            return {
                error: {
                    code: 1,
                    lines: [
                        `Error: ${file} has no "updatedAt" anchor, so drift can't be detected. ` +
                            `Re-export the workflow first (exodus workflow export <id> --out ${file}) and retry --update.`,
                    ],
                },
            };
        }
        body.targetWorkflowId = opts.update;
        body.expectedUpdatedAt = updatedAt;
    }
    return { body };
}
async function runImport(file, opts, deps) {
    const built = buildImportBody(file, { dryRun: opts.dryRun, update: opts.update }, deps);
    if ("error" in built)
        return built.error;
    const res = await deps.post(IMPORT_PATH, built.body);
    if (!res.ok) {
        return {
            code: 1,
            lines: opts.json
                ? [JSON.stringify({ ok: false, status: res.status, data: res.data })]
                : [formatImportError(res)],
        };
    }
    const data = res.data;
    return {
        code: 0,
        lines: opts.json
            ? [JSON.stringify(data)]
            : [
                formatImportSummary(data, {
                    dryRun: opts.dryRun,
                    update: !!opts.update,
                    validate: opts.validate,
                }),
            ],
    };
}
export async function importFlow(file, opts, deps) {
    return runImport(file, opts, deps);
}
export async function validateFlow(file, opts, deps) {
    return runImport(file, { dryRun: true, json: opts.json, update: opts.update, validate: true }, deps);
}
