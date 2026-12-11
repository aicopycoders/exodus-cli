import { isTerminalRunStatus } from "../../lib/runStatus.js";
import { runVerdict } from "../../lib/runVerdict.js";
import { runDisplayName, runHeadingWord, runTypeWord } from "../../lib/runNames.js";
import { STATUS_PATH } from "./deps.js";
import { asErrorResult, dateOnly, table, truncateText, formatCounts, outputLines, progressLine } from "./shared.js";
import { formatRulesLine, boardDrawsThePlaceFirst, pauseAheadLine, gateParkedNodeId, voiceTreatmentLine } from "./pause.js";
import { saveDeliveries } from "./deliveries.js";
const RECENT_RUNS_PAGE = 25;
export function formatRecentRuns(runs) {
    if (runs.length === 0)
        return "No workflow runs found for the active brand.";
    const rows = table(["run", "type", "status", "created", "id"], runs.map((r) => [
        runDisplayName(r),
        runTypeWord(r),
        runVerdict(r),
        dateOnly(r.createdAt),
        r._id,
    ]));
    const notes = [];
    if (runs.length >= RECENT_RUNS_PAGE) {
        notes.push(`Showing the ${RECENT_RUNS_PAGE} newest runs — there may be older ones this list doesn't reach.`);
    }
    if (runs.some((r) => !isTerminalRunStatus(r.status))) {
        notes.push(`Stop one that's still going: exodus workflow cancel <id> --reason "..."`);
    }
    return notes.length > 0 ? `${rows}\n\n${notes.join("\n")}` : rows;
}
export function formatWorkflowRun(run) {
    const lines = [];
    const counts = formatCounts(run.counts);
    lines.push(`${runHeadingWord(run)} — ${runDisplayName(run)}`);
    lines.push(`runId:        ${run._id}`);
    lines.push(`workflowId:   ${run.workflowId}`);
    if (run.triggerRunId)
        lines.push(`triggerRunId: ${run.triggerRunId}`);
    lines.push(`status:       ${runVerdict(run)}${counts ? ` (${counts})` : ""}`);
    if (run.isTerminal)
        lines.push("terminal:     yes");
    const rulesLine = formatRulesLine(run.provenance);
    if (rulesLine)
        lines.push(rulesLine);
    const treatmentLine = voiceTreatmentLine(run.provenance);
    if (treatmentLine)
        lines.push(treatmentLine);
    if (run.error)
        lines.push(`error:        ${run.error}`);
    if (Object.keys(run.inputs ?? {}).length > 0) {
        const inputs = Object.entries(run.inputs).map(([k, v]) => `${k}=${v}`).join(", ");
        lines.push(`inputs:       ${inputs}`);
    }
    if (run.autoApprovals && run.autoApprovals.length > 0) {
        lines.push(`auto-approved: ${run.autoApprovals.length} checkpoint stop${run.autoApprovals.length === 1 ? "" : "s"} (${run.autoApprovals.map((a) => a.nodeId).join(", ")}) — launched with --auto-approve, nobody reviewed these`);
    }
    if (run.pauseAhead) {
        lines.push("");
        lines.push(pauseAheadLine(run.pauseAhead, { placeFirst: boardDrawsThePlaceFirst(run), endCard: run.endCardAsked === true }));
    }
    const parkedNodeId = gateParkedNodeId(run.status, run.pauseReason, run.pausedNodeId);
    if (run.nodes.length > 0) {
        lines.push("");
        lines.push(`Nodes (${run.nodes.length}):`);
        for (const node of run.nodes) {
            lines.push(progressLine(node, parkedNodeId !== undefined && node.nodeId === parkedNodeId));
            for (const output of node.outputs)
                lines.push(...outputLines(output));
        }
    }
    if (run.deliveries && run.deliveries.length > 0) {
        lines.push("");
        lines.push(`Deliveries (${run.deliveries.length}):`);
        for (const delivery of run.deliveries) {
            lines.push(...deliveryLines(delivery, parkedNodeId));
        }
    }
    if (run.outputs && run.outputs.length > 0) {
        lines.push("");
        lines.push(`Outputs (${run.outputs.length}):`);
        for (const output of run.outputs) {
            lines.push(...runOutputLines(output, parkedNodeId !== undefined && output.nodeId === parkedNodeId));
        }
    }
    if (run.sessions && run.sessions.length > 0) {
        lines.push("");
        lines.push(`Sessions (${run.sessions.length}):`);
        for (const s of run.sessions) {
            lines.push(`  session: ${s.sessionId} · "${s.title}" · continue: exodus session chat ${s.sessionId} "..."`);
        }
    }
    return lines.join("\n");
}
const NOT_YET_APPROVED = "awaiting approval, not yet approved";
function runOutputLines(output, awaitingReview = false) {
    const slug = output.botSlug ? ` (${output.botSlug})` : "";
    const review = awaitingReview ? ` — ${NOT_YET_APPROVED}` : "";
    if (output.type === "image") {
        return [`  ${output.label} [image]${slug}: ${output.imageUrl ?? output.imageId ?? "(no url)"}${review}`];
    }
    if (output.type === "video") {
        const tag = output.final === true ? "final video" : "video";
        return [`  ${output.label} [${tag}]${slug}: ${output.videoUrl ?? "(no url)"}${review}`];
    }
    if (output.type === "audio") {
        return [`  ${output.label} [audio]${slug}: ${output.audioUrl ?? "(no url)"}${review}`];
    }
    if (output.type === "document") {
        const name = output.filename ? ` ${output.filename}` : "";
        return [
            `  ${output.label} [document]${slug}:${name} ${output.documentUrl ?? "(no url)"}${review}`,
        ];
    }
    if (output.type === "frames") {
        const n = output.frames?.length ?? 0;
        return [`  ${output.label} [frames]${slug}: ${n} scene${n === 1 ? "" : "s"}${review}`];
    }
    if (output.type === "storyboard") {
        return [`  ${output.label} [storyboard]${slug}: use --json for the scene plan${review}`];
    }
    const raw = output.text ?? "";
    const normalized = raw.replace(/\s+/g, " ").trim();
    const body = truncateText(raw, 400);
    const note = normalized.length > 400 ? "\n    (truncated — use --json for the full text)" : "";
    return [`  ${output.label} [text]${slug}${review}:`, `    ${body}${note}`];
}
function deliveryLines(delivery, parkedNodeId) {
    const heldArtifact = (a) => parkedNodeId !== undefined && a.nodeId === parkedNodeId;
    const held = delivery.status === "delivered" && delivery.artifacts.some(heldArtifact);
    const status = held
        ? `held — ${NOT_YET_APPROVED}`
        : delivery.status === "unfulfilled" && delivery.error
            ? `unfulfilled — ${delivery.error}`
            : delivery.status;
    const lines = [`  ${delivery.label} (${delivery.key}) · ${delivery.type} · ${status}`];
    for (const artifact of delivery.artifacts) {
        for (const line of runOutputLines(artifact, heldArtifact(artifact))) {
            lines.push(`  ${line}`);
        }
    }
    return lines;
}
export async function statusFlow(opts, deps) {
    if (opts.out !== undefined && !opts.id) {
        return {
            code: 1,
            lines: [
                "--out saves ONE run's outputs, so it needs the run: exodus workflow status --id <runId> --out <dir>",
            ],
        };
    }
    const path = opts.id ? `${STATUS_PATH}?runId=${encodeURIComponent(opts.id)}` : STATUS_PATH;
    const res = await deps.get(path);
    if (!res.ok)
        return asErrorResult(res, opts.json);
    const saved = opts.out !== undefined && opts.id
        ? await saveDeliveries(res.data, opts.out, deps)
        : undefined;
    if (opts.json) {
        const payload = saved ? { ...res.data, saved: saved.paths } : res.data;
        return { code: 0, lines: [JSON.stringify(payload)] };
    }
    if (opts.id) {
        const lines = [formatWorkflowRun(res.data)];
        if (saved)
            lines.push("", ...saved.lines);
        return { code: 0, lines };
    }
    const runs = (res.data.runs ?? []);
    return { code: 0, lines: [formatRecentRuns(runs)] };
}
