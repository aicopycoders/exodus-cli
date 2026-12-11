import { truncateText } from "./shared.js";
import { errLine, preflightPark } from "./inbox.js";
export function checkpointOutputs(run) {
    const node = (run.nodes ?? []).find((x) => x.nodeId === run.pausedNodeId);
    if (!node)
        return [];
    const out = [];
    let n = 0;
    (node.outputs ?? []).forEach((a, idx) => {
        if (a.type !== "text")
            return;
        n += 1;
        out.push({
            n,
            outputIndex: idx,
            text: a.text,
            label: a.label,
            humanEdited: !!a.humanEdited,
            ...(a.item ? { item: a.item } : {}),
        });
    });
    return out;
}
function checkpointItemIndexes(outputs) {
    const seen = new Set();
    for (const o of outputs)
        if (o.item)
            seen.add(o.item.index);
    return [...seen].sort((a, b) => a - b);
}
function checkpointNode(run) {
    return (run.nodes ?? []).find((x) => x.nodeId === run.pausedNodeId);
}
function checkpointOutputRow(o, indent) {
    const label = o.label ? ` [${o.label}]` : "";
    const edited = o.humanEdited ? "  (edited)" : "";
    return `${indent}${o.n}.${label} ${truncateText(o.text, 200)}${edited}`;
}
function formatCheckpointOutputs(outputs) {
    if (outputs.length === 0)
        return "  (this step produced no text to review)";
    const indexes = checkpointItemIndexes(outputs);
    if (indexes.length === 0) {
        return outputs.map((o) => checkpointOutputRow(o, "  ")).join("\n");
    }
    const lines = [];
    for (const index of indexes) {
        const rows = outputs.filter((o) => o.item?.index === index);
        const total = rows[0]?.item?.total ?? indexes.length;
        lines.push(`  Item ${index + 1} of ${total}`);
        for (const row of rows)
            lines.push(checkpointOutputRow(row, "    "));
    }
    const shared = outputs.filter((o) => !o.item);
    if (shared.length > 0) {
        lines.push("  Not tied to an item");
        for (const row of shared)
            lines.push(checkpointOutputRow(row, "    "));
    }
    return lines.join("\n");
}
export function checkpointRangeError(num, count, json) {
    const range = count > 0 ? ` (valid: 1–${count})` : "";
    return errLine(`Output ${num} is out of range — this step has ${count} text output${count === 1 ? "" : "s"}${range}.`, json);
}
export async function checkpointShowFlow(runId, opts, deps) {
    const pf = await preflightPark(runId, "checkpoint", "workflow checkpoint", opts.json, deps);
    if (!pf.ok)
        return pf.result;
    const outputs = checkpointOutputs(pf.run);
    const node = checkpointNode(pf.run);
    const itemIndexes = checkpointItemIndexes(outputs);
    if (opts.json) {
        return {
            code: 0,
            lines: [
                JSON.stringify({
                    runId,
                    pausedNodeId: pf.run.pausedNodeId,
                    pausedNodeKind: node?.kind,
                    ...(node?.botSlug ? { botSlug: node.botSlug } : {}),
                    ...(itemIndexes.length > 0 ? { itemIndexes } : {}),
                    outputs: outputs.map((o) => ({
                        n: o.n,
                        text: o.text,
                        ...(o.label ? { label: o.label } : {}),
                        humanEdited: o.humanEdited,
                        ...(o.item ? { item: o.item } : {}),
                    })),
                }),
            ],
        };
    }
    const stepLabel = node
        ? `${node.nodeId} (${node.botSlug ? `${node.kind}: ${node.botSlug}` : node.kind})`
        : (pf.run.pausedNodeId ?? "-");
    const itemsNote = itemIndexes.length > 0
        ? [
            `This step ran once per item (${itemIndexes.length} of them). Approve keeps every item;`,
            "reject drops the ones you name and the run carries on with the rest.",
            "",
        ]
        : [];
    const rejectLine = itemIndexes.length > 0
        ? [`Reject:  exodus workflow checkpoint ${runId} approve --reject 2 --wait`]
        : [];
    return {
        code: 0,
        lines: [
            `Checkpoint — ${pf.run.workflowName}`,
            `runId:      ${runId}`,
            `step:       ${stepLabel}`,
            "",
            "The run is holding at this checkpoint until you say go.",
            "",
            ...itemsNote,
            `Its output (${outputs.length}):`,
            formatCheckpointOutputs(outputs),
            "",
            `Approve: exodus workflow checkpoint ${runId} approve --wait`,
            ...rejectLine,
            `Edit:    exodus workflow checkpoint ${runId} edit 1 --text "..."`,
            `Redo:    exodus workflow checkpoint ${runId} retry --wait`,
            `Cancel:  exodus workflow cancel ${runId} --reason "..."`,
        ],
    };
}
