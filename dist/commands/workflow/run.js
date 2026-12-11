import { RUN_PATH } from "./deps.js";
import { asErrorResult, resolveIdErrorResult, resolveWorkflowId } from "./shared.js";
import { formatRulesLine, voiceTreatmentLine } from "./pause.js";
import { waitForRun } from "./wait.js";
import { serverWarningsToPrint, prepareRunInputs } from "./prepareInputs.js";
function launchVoicesLine(attached) {
    if (!Array.isArray(attached))
        return undefined;
    const said = [];
    for (const raw of attached) {
        if (!raw || typeof raw !== "object")
            continue;
        const { speaker, voiceId, label } = raw;
        if (typeof speaker !== "string" || typeof voiceId !== "string")
            continue;
        said.push(`${speaker} → ${typeof label === "string" && label !== "" ? label : voiceId}`);
    }
    return said.length > 0 ? `Voices: ${said.join(", ")}` : undefined;
}
export async function runFlow(workflowRef, opts, deps) {
    let workflowId;
    try {
        workflowId = await resolveWorkflowId(workflowRef, deps);
    }
    catch (e) {
        return resolveIdErrorResult(e, opts.json ?? false);
    }
    const preface = [];
    let prepared;
    try {
        prepared = await prepareRunInputs(workflowId, opts.inputs, deps, (line) => {
            if (opts.json)
                return;
            if (opts.onProgressLine)
                opts.onProgressLine(line);
            else
                preface.push(line);
        });
    }
    catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        return {
            code: 1,
            lines: opts.json
                ?
                    [JSON.stringify({ ok: false, status: 400, data: { error: { code: "BAD_REQUEST", message } } })]
                : [...preface, message],
        };
    }
    const inputs = prepared.inputs;
    const warned = [];
    for (const warning of prepared.warnings) {
        warned.push(warning);
        opts.onWarningLine?.(warning);
    }
    const body = {
        workflowId,
        ...(Object.keys(inputs).length > 0 ? { inputs } : {}),
        ...(opts.fill && opts.fill.trim() !== "" ? { fill: opts.fill.trim() } : {}),
        ...(opts.autoApprove === true ? { autoApprove: true } : {}),
        ...(opts.imageRigOverrides ? { imageRigOverrides: opts.imageRigOverrides } : {}),
        ...(opts.voices ? { voices: opts.voices } : {}),
        ...(opts.voiceTreatment ? { voiceTreatment: opts.voiceTreatment } : {}),
        launchedVia: "cli",
    };
    const start = await deps.post(RUN_PATH, body);
    if (!start.ok)
        return asErrorResult(start, opts.json);
    const data = start.data;
    for (const warning of serverWarningsToPrint(data?.warnings, warned)) {
        warned.push(warning);
        opts.onWarningLine?.(warning);
    }
    const base = { ...data, workflowId };
    if (opts.json && !opts.wait)
        return { code: 0, lines: [JSON.stringify(base)] };
    const voicesLine = launchVoicesLine(data?.launchVoices);
    const provenance = { format: data?.format ?? null, voice: data?.voice ?? null };
    const rulesLine = formatRulesLine(provenance);
    const treatmentLine = voiceTreatmentLine(provenance);
    const advisories = Array.isArray(data?.advisories)
        ? data.advisories.filter((line) => typeof line === "string")
        : [];
    const lines = opts.json
        ? []
        : [
            ...preface,
            "Workflow run started.",
            `runId:        ${data.runId}`,
            `triggerRunId: ${data.triggerRunId}`,
            ...(rulesLine ? [rulesLine] : []),
            ...advisories,
            ...(voicesLine ? [voicesLine] : []),
            ...(treatmentLine ? [treatmentLine] : []),
            `Poll: exodus workflow status --id ${data.runId}`,
        ];
    if (!opts.wait) {
        if (opts.out !== undefined && !opts.json) {
            lines.push(`Nothing saved to ${opts.out} yet — the run is still going. Add --wait, or save later: exodus workflow status --id ${data.runId} --out ${opts.out}`);
        }
        return { code: 0, lines };
    }
    if (!opts.json && opts.onProgressLine) {
        for (const line of lines)
            opts.onProgressLine(line);
        lines.length = 0;
    }
    const waited = await waitForRun(data.runId, { json: opts.json, onProgressLine: opts.onProgressLine, jsonBase: base, out: opts.out }, deps);
    if (opts.json)
        return waited;
    return { code: waited.code, lines: [...lines, ...waited.lines] };
}
