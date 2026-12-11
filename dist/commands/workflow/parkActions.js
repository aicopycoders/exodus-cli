import { isWorkerStoppedPark } from "../../lib/runStatus.js";
import { CANCEL_PATH, ANSWER_PATH, REPAIR_RETRY_PATH, REPAIR_SKIP_PATH } from "./deps.js";
import { triggerErrorResult } from "./shared.js";
import { resumeAndMaybeWait } from "./wait.js";
import { errLine, okLine, preflightPark } from "./inbox.js";
export async function cancelRunFlow(runId, opts, deps) {
    const res = await deps.post(CANCEL_PATH, {
        runId,
        ...(opts.reason !== undefined ? { reason: opts.reason } : {}),
    });
    if (!res.ok)
        return triggerErrorResult(res, opts.verb ?? "workflow cancel", opts.json);
    return okLine(`Canceled — run ${runId} is marked cancelled and won't go any further. Any sub-workflow it started is cancelled too, and a stop was sent to the step still running.`, { ok: true, runId }, opts.json);
}
export async function repairFlow(runId, action, opts, deps) {
    const verb = `workflow repair ${action}`;
    const pf = await preflightPark(runId, "repair", verb, opts.json, deps);
    if (!pf.ok)
        return pf.result;
    if (action === "skip" && isWorkerStoppedPark(pf.run)) {
        return errLine(`Run ${runId} has nothing to skip — its worker stopped partway. ` +
            `Carry on from where it stopped (finished steps are kept): exodus workflow repair ${runId} retry`, opts.json);
    }
    const noRetry = action === "retry" ? pf.run.nodes.find((n) => n.status === "failed" && n.memberStop?.retry === false) : undefined;
    if (noRetry?.memberStop) {
        return errLine(`${noRetry.memberStop.sentence} Run ${runId} was not retried: trying again would stop the same way.`, opts.json);
    }
    if (action === "kill") {
        const res = await deps.post(CANCEL_PATH, { runId });
        if (!res.ok)
            return triggerErrorResult(res, verb, opts.json);
        return okLine(`Repair killed — run ${runId} canceled.`, { ok: true, runId }, opts.json);
    }
    const path = action === "retry" ? REPAIR_RETRY_PATH : REPAIR_SKIP_PATH;
    const res = await deps.post(path, { runId });
    if (!res.ok)
        return triggerErrorResult(res, verb, opts.json);
    const triggerRunId = res.data.triggerRunId;
    return resumeAndMaybeWait(runId, triggerRunId, [`Repair ${action} started — the run resumes.`], opts, deps);
}
export function parseSlotFlags(occurrences) {
    const values = {};
    for (const { flag, value } of occurrences) {
        if (flag !== "slot")
            continue;
        if (!value)
            throw new Error("--slot requires key=value");
        const eq = value.indexOf("=");
        if (eq <= 0)
            throw new Error(`--slot must be key=value (got "${value}")`);
        const key = value.slice(0, eq).trim();
        if (!key)
            throw new Error(`--slot must include a key (got "${value}")`);
        values[key] = value.slice(eq + 1);
    }
    return values;
}
export async function answerFlow(runId, values, opts, deps) {
    const pf = await preflightPark(runId, "slots", "workflow answer", opts.json, deps);
    if (!pf.ok)
        return pf.result;
    const pending = pf.run.pendingSlots ?? [];
    if (Object.keys(values).length === 0) {
        if (opts.json) {
            return { code: 0, lines: [JSON.stringify({ runId, pendingSlots: pending })] };
        }
        const lines = [`Run ${runId} is waiting on ${pending.length} slot answer(s):`];
        for (const s of pending) {
            const label = s.label ? ` — ${s.label}` : "";
            const hint = s.hint ? ` (${s.hint})` : "";
            lines.push(`  ${s.id}${label}${hint}`);
        }
        lines.push("", `Answer: exodus workflow answer ${runId} --slot ${pending[0]?.id ?? "key"}=value`);
        return { code: 0, lines };
    }
    const res = await deps.post(ANSWER_PATH, { runId, values });
    if (!res.ok)
        return triggerErrorResult(res, "workflow answer", opts.json);
    return okLine(`Answered ${Object.keys(values).length} slot(s) for run ${runId} — the child resumes.`, { ok: true, runId, values }, opts.json);
}
