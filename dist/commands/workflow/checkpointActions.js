import { requireLocalPath } from "../../lib/read-bytes.js";
import { APPROVE_PATH, CHECKPOINT_RETRY_PATH, CHECKPOINT_EDIT_PATH, CHECKPOINT_RESOLVE_ITEMS_PATH } from "./deps.js";
import { triggerErrorResult } from "./shared.js";
import { resumeAndMaybeWait } from "./wait.js";
import { errLine, okLine, preflightPark } from "./inbox.js";
import { cancelRunFlow } from "./parkActions.js";
import { checkpointOutputs, checkpointRangeError } from "./checkpointShow.js";
export function parseRejectItems(raw) {
    const bad = (why) => ({
        ok: false,
        message: `${why} --reject takes the item numbers you see in "checkpoint show", like --reject 2 or --reject 2,5.`,
    });
    if (raw === undefined || raw.trim() === "")
        return bad("--reject needs at least one item number.");
    const parts = raw
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
    if (parts.length === 0)
        return bad("--reject needs at least one item number.");
    const items = [];
    for (const part of parts) {
        if (!/^\d+$/.test(part))
            return bad(`"${part}" isn't an item number.`);
        const n = Number(part);
        if (n < 1)
            return bad("Items are numbered from 1.");
        if (!items.includes(n))
            items.push(n);
    }
    return { ok: true, items: items.sort((a, b) => a - b) };
}
export async function checkpointApproveFlow(runId, opts, deps) {
    let rejectItems;
    if (opts.reject !== undefined) {
        const parsed = parseRejectItems(opts.reject);
        if (!parsed.ok)
            return errLine(parsed.message, opts.json);
        rejectItems = parsed.items;
    }
    const pf = await preflightPark(runId, "checkpoint", "workflow checkpoint approve", opts.json, deps);
    if (!pf.ok)
        return pf.result;
    if (rejectItems === undefined) {
        const res = await deps.post(APPROVE_PATH, { runId });
        if (!res.ok)
            return triggerErrorResult(res, "workflow checkpoint approve", opts.json);
        const triggerRunId = res.data.triggerRunId;
        return resumeAndMaybeWait(runId, triggerRunId, ["Checkpoint approved — the run resumes."], opts, deps);
    }
    const rejections = rejectItems.map((n) => n - 1);
    const res = await deps.post(CHECKPOINT_RESOLVE_ITEMS_PATH, { runId, rejections });
    if (!res.ok)
        return triggerErrorResult(res, "workflow checkpoint approve", opts.json);
    const data = (res.data ?? {});
    const rejected = (data.rejected ?? rejections).map((i) => i + 1).sort((a, b) => a - b);
    const kept = data.remaining ?? 0;
    const total = kept + rejected.length;
    return resumeAndMaybeWait(runId, data.triggerRunId, [`Approved — kept ${kept} of ${total} items (rejected: ${rejected.join(", ")}).`], opts, deps, undefined, { rejected, remaining: kept });
}
export async function checkpointEditFlow(runId, n, sources, opts, deps) {
    const provided = [sources.text, sources.file, sources.stdin].filter((x) => x !== undefined);
    if (provided.length === 0) {
        return errLine("Provide the replacement text via one of --text, --file <path>, or piped stdin.", opts.json);
    }
    if (provided.length > 1) {
        return errLine("Provide the replacement text via exactly one of --text, --file, or stdin — not several.", opts.json);
    }
    let text;
    if (sources.text !== undefined) {
        text = sources.text;
    }
    else if (sources.file !== undefined) {
        try {
            text = deps.readFile(requireLocalPath(sources.file));
        }
        catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            return errLine(`Could not read file "${sources.file}": ${msg}`, opts.json);
        }
    }
    else {
        text = sources.stdin;
    }
    const pf = await preflightPark(runId, "checkpoint", "workflow checkpoint edit", opts.json, deps);
    if (!pf.ok)
        return pf.result;
    const outputs = checkpointOutputs(pf.run);
    const target = outputs.find((o) => o.n === n);
    if (!target)
        return checkpointRangeError(n, outputs.length, opts.json);
    const res = await deps.post(CHECKPOINT_EDIT_PATH, {
        runId,
        nodeId: pf.run.pausedNodeId,
        outputIndex: target.outputIndex,
        text,
    });
    if (!res.ok)
        return triggerErrorResult(res, "workflow checkpoint edit", opts.json);
    return okLine(`Edited output ${n} at ${pf.run.pausedNodeId}. Approve to continue: exodus workflow checkpoint ${runId} approve --wait`, { ok: true, runId, nodeId: pf.run.pausedNodeId, outputIndex: target.outputIndex }, opts.json);
}
export async function checkpointRetryFlow(runId, opts, deps) {
    const pf = await preflightPark(runId, "checkpoint", "workflow checkpoint retry", opts.json, deps);
    if (!pf.ok)
        return pf.result;
    const note = opts.note?.trim();
    const res = await deps.post(CHECKPOINT_RETRY_PATH, {
        runId,
        ...(note ? { note } : {}),
    });
    if (!res.ok)
        return triggerErrorResult(res, "workflow checkpoint retry", opts.json);
    const triggerRunId = res.data.triggerRunId;
    return resumeAndMaybeWait(runId, triggerRunId, ["Redoing the step that feeds this checkpoint — its old output is discarded."], opts, deps, {
        pauseReason: "checkpoint",
        headline: "  ⏸ The step re-ran — its fresh output is waiting on your approval.",
    });
}
export async function checkpointCancelFlow(runId, opts, deps) {
    return cancelRunFlow(runId, { ...opts, verb: "workflow checkpoint cancel" }, deps);
}
