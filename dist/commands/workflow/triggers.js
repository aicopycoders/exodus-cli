import { EXPORT_PATH, TRIGGERS_SET_ENABLED_PATH, TRIGGERS_FIRE_PATH } from "./deps.js";
import { resolveIdErrorResult, resolveWorkflowId, triggerErrorResult } from "./shared.js";
import { waitForRun } from "./wait.js";
export function triggerExpect(t) {
    return t.type === "event"
        ? { type: "event", event: t.event }
        : { type: "cron", cron: t.cron };
}
function triggerDetail(t) {
    return t.type === "event" ? t.event : t.cron;
}
const NO_TRIGGERS = "no triggers — add them via `exodus workflow export` / `import`";
export function formatTriggers(triggers) {
    if (triggers.length === 0)
        return NO_TRIGGERS;
    return triggers
        .map((t, i) => {
        const state = t.enabled ? "enabled" : "disabled";
        return `${i + 1} · ${t.type} · ${triggerDetail(t)} · ${state}`;
    })
        .join("\n");
}
async function fetchTriggers(workflowId, deps) {
    const res = await deps.get(`${EXPORT_PATH}?id=${encodeURIComponent(workflowId)}`);
    if (!res.ok)
        return { ok: false, res };
    const triggers = res.data.triggers ?? [];
    return { ok: true, triggers };
}
export async function triggersListFlow(workflowRef, opts, deps) {
    let workflowId;
    try {
        workflowId = await resolveWorkflowId(workflowRef, deps);
    }
    catch (e) {
        return resolveIdErrorResult(e, opts.json ?? false);
    }
    const fetched = await fetchTriggers(workflowId, deps);
    if (!fetched.ok)
        return triggerErrorResult(fetched.res, "workflow triggers", opts.json);
    if (opts.json) {
        return {
            code: 0,
            lines: [JSON.stringify(fetched.triggers.map((t, i) => ({ n: i + 1, ...t })))],
        };
    }
    return { code: 0, lines: [formatTriggers(fetched.triggers)] };
}
function triggerIndexError(message, triggers, json) {
    if (json) {
        return {
            code: 1,
            lines: [JSON.stringify({ ok: false, error: message, triggers: triggers.map((t, i) => ({ n: i + 1, ...t })) })],
        };
    }
    return { code: 1, lines: [message, "", formatTriggers(triggers)] };
}
export async function triggersSetEnabledFlow(workflowRef, n, enabled, opts, deps) {
    const verb = `workflow triggers ${enabled ? "enable" : "disable"}`;
    let workflowId;
    try {
        workflowId = await resolveWorkflowId(workflowRef, deps);
    }
    catch (e) {
        return resolveIdErrorResult(e, opts.json ?? false);
    }
    const fetched = await fetchTriggers(workflowId, deps);
    if (!fetched.ok)
        return triggerErrorResult(fetched.res, verb, opts.json);
    const triggers = fetched.triggers;
    const idx = n - 1;
    if (idx < 0 || idx >= triggers.length) {
        return triggerIndexError(`Trigger ${n} is out of range — this workflow has ${triggers.length} trigger(s).`, triggers, opts.json);
    }
    const res = await deps.post(TRIGGERS_SET_ENABLED_PATH, {
        workflowId,
        triggerIndex: idx,
        enabled,
        expect: triggerExpect(triggers[idx]),
    });
    if (!res.ok)
        return triggerErrorResult(res, verb, opts.json);
    if (opts.json)
        return { code: 0, lines: [JSON.stringify(res.data)] };
    const lines = [`Trigger ${n} ${enabled ? "enabled" : "disabled"}.`];
    const warnings = res.data?.warnings;
    if (Array.isArray(warnings)) {
        for (const w of warnings) {
            if (typeof w === "string")
                lines.push(`  ⚠ ${w}`);
        }
    }
    return { code: 0, lines };
}
export async function triggersFireFlow(workflowRef, opts, deps) {
    const verb = "workflow triggers fire";
    let workflowId;
    try {
        workflowId = await resolveWorkflowId(workflowRef, deps);
    }
    catch (e) {
        return resolveIdErrorResult(e, opts.json ?? false);
    }
    const fetched = await fetchTriggers(workflowId, deps);
    if (!fetched.ok)
        return triggerErrorResult(fetched.res, verb, opts.json);
    const triggers = fetched.triggers;
    if (triggers.length === 0) {
        return { code: 1, lines: [`This workflow has no triggers. ${NO_TRIGGERS}`] };
    }
    let idx;
    if (opts.n !== undefined) {
        idx = opts.n - 1;
        if (idx < 0 || idx >= triggers.length) {
            return triggerIndexError(`Trigger ${opts.n} is out of range — this workflow has ${triggers.length} trigger(s).`, triggers, opts.json);
        }
    }
    else if (triggers.length === 1) {
        idx = 0;
    }
    else {
        return triggerIndexError(`This workflow has ${triggers.length} triggers — specify which one to fire (e.g. \`fire 1\`).`, triggers, opts.json);
    }
    const t = triggers[idx];
    const n = idx + 1;
    if (t.type === "event" && (opts.text === undefined || opts.text === "")) {
        return {
            code: 1,
            lines: [
                `Trigger ${n} fires on the "${t.event}" event — pass --text with the input this run should carry.`,
            ],
        };
    }
    if (t.type === "cron" && opts.text !== undefined) {
        return {
            code: 1,
            lines: [`Trigger ${n} is a cron trigger ("${t.cron}") — it takes no --text.`],
        };
    }
    const res = await deps.post(TRIGGERS_FIRE_PATH, {
        workflowId,
        triggerIndex: idx,
        expect: triggerExpect(t),
        ...(opts.text !== undefined ? { text: opts.text } : {}),
        ...(opts.imageRigOverrides
            ? { imageRigOverrides: opts.imageRigOverrides }
            : {}),
        ...(opts.voices ? { voices: opts.voices } : {}),
    });
    if (!res.ok)
        return triggerErrorResult(res, verb, opts.json);
    const runId = res.data.runId;
    const base = { runId, workflowId };
    if (!opts.wait) {
        if (opts.json)
            return { code: 0, lines: [JSON.stringify(base)] };
        return {
            code: 0,
            lines: [
                `Trigger ${n} fired.`,
                `runId:  ${runId}`,
                "This run executes as the workflow OWNER in the background.",
                `Poll: exodus workflow status --id ${runId}`,
            ],
        };
    }
    const startLines = [
        `Trigger ${n} fired.`,
        `runId:  ${runId}`,
        "This run executes as the workflow OWNER in the background.",
        `Poll: exodus workflow status --id ${runId}`,
    ];
    if (!opts.json && opts.onProgressLine) {
        for (const line of startLines)
            opts.onProgressLine(line);
    }
    const waited = await waitForRun(runId, { json: opts.json, onProgressLine: opts.onProgressLine, jsonBase: base }, deps);
    if (opts.json)
        return waited;
    const prefix = opts.onProgressLine ? [] : startLines;
    return { code: waited.code, lines: [...prefix, ...waited.lines] };
}
