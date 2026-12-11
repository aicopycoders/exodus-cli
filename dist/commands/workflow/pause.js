import { normalizeRunStatus } from "../../lib/runStatus.js";
import { RUN_PAGE_PREFIX } from "./deps.js";
export function formatRulesLine(provenance) {
    const format = provenance?.format;
    if (!format || typeof format !== "object")
        return undefined;
    const { rigName, specVersion, nodeId, rulesFrom } = format;
    if (typeof rigName !== "string" || rigName === "")
        return undefined;
    const version = typeof specVersion === "string" && specVersion !== ""
        ? `, version ${specVersion}`
        : "";
    const where = typeof nodeId === "string" && nodeId !== ""
        ? ` (from the "${nodeId}" Rig box)`
        : " (from the Show's rig)";
    const borrowed = rulesFrom && typeof rulesFrom.rigName === "string"
        ? ` The rules come from "${rulesFrom.rigName}".`
        : "";
    return `Format rules: ${rigName}${version}${where}.${borrowed}`;
}
export function boardDrawsThePlaceFirst(run) {
    return run.moduleKey === "script-video" && !(run.nodes ?? []).some((n) => n.kind === "scene-frames" && n.status !== "out-of-scope");
}
export function pauseAheadLine(ahead, opts = {}) {
    if (ahead.after === "picks") {
        return "This run will stop for your picks before anything is planned. It draws the faces and rooms to pick from first. Nothing else is made until every slot has a pick.";
    }
    if (ahead.after === "pilot" && ahead.songPart) {
        const stop = "This run will stop after the first part's clips, for your second yes and the rest's price.";
        return ahead.wholeWhen
            ? `${stop} If this is ${ahead.wholeWhen}, the first part is the whole video and the run makes it whole with no stop.`
            : stop;
    }
    if (ahead.after === "pilot") {
        return "This run will stop after its pilot clip. One clip is made and checked first; the other clips are made only when you approve it.";
    }
    if (ahead.after === "frames" && ahead.selfApproves) {
        return "When the frames are ready, the app checks the storyboard and approves it itself if the checks pass, then goes on to the voices and clips. It only stops for your approval if a check finds a problem. The reference, cast and scene pictures are made first (a few cents each).";
    }
    if (ahead.after === "storyboard" && opts.placeFirst) {
        return opts.endCard
            ? "This run will pause for your approval once the takes are written and their pictures are drawn: the place, the face (unless it was picked on the sheet), the product cut-out (if the product has a photo) and the end card, a few cents each. No take is filmed until you approve."
            : "This run will pause for your approval once the takes are written and their pictures are drawn: the place, the face (unless it was picked on the sheet) and the product cut-out (if the product has a photo), a few cents each. No take is filmed until you approve.";
    }
    return ahead.after === "frames"
        ? "This run will pause for your approval once the frames are ready. The reference, cast and scene pictures are made first (a few cents each). Nothing bigger is spent until you approve."
        : "This run will pause for your approval once the storyboard is written. Nothing is spent on pictures, voices or clips until you approve.";
}
export function gateParkedNodeId(status, pauseReason, pausedNodeId) {
    if (!status || normalizeRunStatus(status) !== "awaiting-approval")
        return undefined;
    if (pauseReason === "taste" || pauseReason === "checkpoint" || pauseReason === "pilot" || pauseReason === undefined) {
        return pausedNodeId;
    }
    return undefined;
}
export function formatPauseNotice(pauseReason, runId, dashboardUrl, { workerStopped = false } = {}) {
    if (!pauseReason) {
        return [
            "  ⏸ paused at the cost gate — approve or edit the storyboard in the web app to continue.",
        ];
    }
    if (pauseReason === "call") {
        return ["  ⏸ waiting on a child workflow run — it resumes on its own."];
    }
    if (pauseReason === "pilot") {
        return [
            "  ⏸ paused after the pilot clip — the other clips wait for your approval.",
            `     Resolve here:  exodus video status ${runId}`,
            `     Or in the app: ${dashboardUrl}${RUN_PAGE_PREFIX}${runId}`,
        ];
    }
    if (pauseReason === "checkpoint") {
        return [
            "  ⏸ paused at a checkpoint — what's flowing through it is waiting on your approval.",
            `     Resolve here:  exodus workflow checkpoint ${runId}`,
            `     Or in the app: ${dashboardUrl}${RUN_PAGE_PREFIX}${runId}`,
        ];
    }
    if (pauseReason === "taste") {
        return [
            "  ⏸ paused at a Gate box, which retired in 2.0. Approvals now happen at a Checkpoint box.",
            `     Cancel it here: exodus workflow cancel ${runId}`,
            `     Or in the app:  ${dashboardUrl}${RUN_PAGE_PREFIX}${runId}`,
            "     Then run the workflow again.",
        ];
    }
    if (pauseReason === "repair" && workerStopped) {
        return [
            "  ⏸ the worker stopped partway — retry carries on from where it stopped, finished steps are kept.",
            `     Resolve here:  exodus workflow repair ${runId} retry|kill`,
            `     Or in the app: ${dashboardUrl}${RUN_PAGE_PREFIX}${runId}`,
        ];
    }
    const resolveVerb = pauseReason === "repair"
        ? `exodus workflow repair ${runId} retry|skip|kill`
        : `exodus workflow answer ${runId} --slot key=value`;
    return [
        "  ⏸ paused for review — waiting on you.",
        `     Resolve here:  ${resolveVerb}`,
        `     Or in the app: ${dashboardUrl}${RUN_PAGE_PREFIX}${runId}`,
    ];
}
export function voiceTreatmentLine(provenance) {
    const voice = provenance?.voice;
    if (!voice || typeof voice !== "object")
        return undefined;
    if (voice.source === "unreadable") {
        return ("Voice treatment: the setting saved when this run started cannot be read, so no " +
            "clip will be made. Start the run again.");
    }
    const path = voice.path;
    if (typeof path !== "string" || path === "")
        return undefined;
    const where = voice.source === "show" ? "from its Show" : "chosen at launch";
    const described = voice.source === "launch" && Array.isArray(voice.descriptions) && voice.descriptions.length > 0
        ? `. Written voices: ${voice.descriptions.map((d) => d.speaker).join(", ")}`
        : "";
    return `Voice treatment: ${path} (${where})${described}`;
}
