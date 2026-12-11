import { getDashboardUrl } from "../../lib/client.js";
import { normalizeRunStatus, storedWorkflowStatusForms, isWorkerStoppedPark, TERMINAL_RUN_STATUSES } from "../../lib/runStatus.js";
import { asVideoRun, classifyRun, customerRunPage, resolveStopAtPark, reviewUrl, stopLines } from "../workflow-video-read.js";
import { STATUS_PATH } from "./deps.js";
import { isRecord, progressLine } from "./shared.js";
import { gateParkedNodeId, formatPauseNotice } from "./pause.js";
import { saveDeliveries } from "./deliveries.js";
import { formatWorkflowRun } from "./status.js";
const WAIT_TERMINAL_STATUSES = TERMINAL_RUN_STATUSES.flatMap((s) => storedWorkflowStatusForms(s));
function isParkedSnapshot(raw) {
    const status = raw["status"];
    return typeof status === "string" && normalizeRunStatus(status) === "awaiting-approval";
}
function videoParkStop(raw) {
    if (!isParkedSnapshot(raw))
        return undefined;
    const stop = classifyRun(asVideoRun(raw));
    return stop.at === "storyboard-gate" || stop.at === "final-watch" || stop.at === "picks" || stop.at === "pilot" ? stop : undefined;
}
export async function waitForRun(runId, opts, deps) {
    const seen = new Map();
    let pausedNotified = false;
    let autoRedoNotified;
    const landOnPark = opts.landOnPark;
    const isLandingPark = (raw) => (landOnPark !== undefined && raw["pauseReason"] === landOnPark.pauseReason) ||
        videoParkStop(raw) !== undefined;
    const pollResult = await deps.poll({
        path: `${STATUS_PATH}?runId=${encodeURIComponent(runId)}`,
        intervalMs: 3_000,
        timeoutMs: 60 * 60 * 1000,
        terminalStatuses: [
            ...WAIT_TERMINAL_STATUSES,
            ...storedWorkflowStatusForms("awaiting-approval"),
        ],
        isDone: (raw) => !isParkedSnapshot(raw) || isLandingPark(raw),
        onProgress: (raw) => {
            if (opts.json || !opts.onProgressLine)
                return;
            const parked = isParkedSnapshot(raw);
            const isLanding = isLandingPark(raw);
            const autoRedo = parked ? classifyRun(asVideoRun(raw)) : undefined;
            if (autoRedo?.at === "running" && autoRedo.autoRedoScenes) {
                const line = `  ${stopLines(autoRedo, runId, "", "")[0]}`;
                if (line !== autoRedoNotified) {
                    autoRedoNotified = line;
                    opts.onProgressLine(line);
                }
            }
            else if (parked && !pausedNotified && !isLanding) {
                pausedNotified = true;
                const dashboardUrl = deps.dashboardUrl ?? getDashboardUrl();
                const pauseReason = raw["pauseReason"];
                const workerStopped = isWorkerStoppedPark({
                    status: raw["status"],
                    pauseReason,
                    error: raw["error"],
                });
                for (const line of formatPauseNotice(pauseReason, runId, dashboardUrl, { workerStopped })) {
                    opts.onProgressLine(line);
                }
            }
            const parkedNodeId = autoRedo?.at === "running"
                ? undefined
                : gateParkedNodeId(raw["status"], raw["pauseReason"], raw["pausedNodeId"]);
            const nodes = Array.isArray(raw["nodes"]) ? raw["nodes"] : [];
            for (const node of nodes) {
                const isParked = parkedNodeId !== undefined && node.nodeId === parkedNodeId;
                const renderKey = `${node.status}:${isParked}`;
                if (seen.get(node.nodeId) === renderKey)
                    continue;
                seen.set(node.nodeId, renderKey);
                opts.onProgressLine(progressLine(node, isParked));
            }
        },
    });
    const terminalRun = !pollResult.timedOut &&
        isRecord(pollResult.data) &&
        typeof pollResult.data["_id"] === "string"
        ? pollResult.data
        : undefined;
    const saved = opts.out !== undefined && terminalRun
        ? await saveDeliveries(terminalRun, opts.out, deps)
        : undefined;
    const parkStop = !pollResult.timedOut && isRecord(pollResult.data)
        ? videoParkStop(pollResult.data)
        : undefined;
    const videoStop = parkStop ? await resolveStopAtPark(parkStop, runId, deps) : undefined;
    if (opts.json) {
        return {
            code: pollResult.ok ? 0 : 1,
            lines: [
                JSON.stringify({
                    ...opts.jsonBase,
                    result: pollResult.data,
                    timedOut: pollResult.timedOut,
                    ...(videoStop ? { stop: videoStop } : {}),
                    ...(saved ? { saved: saved.paths } : {}),
                }),
            ],
        };
    }
    if (pollResult.timedOut) {
        return {
            code: 1,
            lines: [`Timed out waiting. Check later: exodus workflow status --id ${runId}`],
        };
    }
    const lines = [""];
    if (terminalRun) {
        lines.push(formatWorkflowRun(terminalRun));
    }
    else {
        lines.push(`Polling failed: ${JSON.stringify(pollResult.data)}`);
    }
    if (saved)
        lines.push("", ...saved.lines);
    if (landOnPark &&
        isRecord(pollResult.data) &&
        typeof pollResult.data["status"] === "string" &&
        normalizeRunStatus(pollResult.data["status"]) === "awaiting-approval" &&
        pollResult.data["pauseReason"] === landOnPark.pauseReason) {
        const dashboardUrl = deps.dashboardUrl ?? getDashboardUrl();
        lines.push("", landOnPark.headline, ...formatPauseNotice(landOnPark.pauseReason, runId, dashboardUrl).slice(1));
    }
    if (videoStop) {
        const dashboard = deps.dashboardUrl ?? getDashboardUrl();
        const review = reviewUrl(dashboard, asVideoRun(pollResult.data));
        lines.push("", ...stopLines(videoStop, runId, review, customerRunPage(dashboard, runId)));
    }
    return { code: pollResult.ok ? 0 : 1, lines };
}
export async function resumeAndMaybeWait(runId, triggerRunId, headline, opts, deps, landOnPark, extraJson) {
    const base = { runId, triggerRunId, ...(extraJson ?? {}) };
    const startLines = [
        ...headline,
        `runId:        ${runId}`,
        `triggerRunId: ${triggerRunId ?? "-"}`,
        `Poll: exodus workflow status --id ${runId}`,
    ];
    if (!opts.wait) {
        if (opts.json)
            return { code: 0, lines: [JSON.stringify(base)] };
        return { code: 0, lines: startLines };
    }
    if (!opts.json && opts.onProgressLine) {
        for (const line of startLines)
            opts.onProgressLine(line);
    }
    const waited = await waitForRun(runId, {
        json: opts.json,
        onProgressLine: opts.onProgressLine,
        jsonBase: base,
        ...(landOnPark ? { landOnPark } : {}),
    }, deps);
    if (opts.json)
        return waited;
    const prefix = opts.onProgressLine ? [] : startLines;
    return { code: waited.code, lines: [...prefix, ...waited.lines] };
}
