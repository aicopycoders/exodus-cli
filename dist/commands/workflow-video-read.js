import { AUDITION_RESTART_REASON, auditionPending } from "../lib/template-audition.js";
import { displayRunStatus } from "../lib/format.js";
import { isWorkerStoppedPark } from "../lib/runStatus.js";
import { HELPER_LEDGER_BASE, ONE_TAKE_BOARD_CUTOUT_CHECK_LEDGER_INDEX, ONE_TAKE_BOARD_CUTOUT_LEDGER_INDEX, ONE_TAKE_BOARD_CUTOUT_REDRAW_LEDGER_INDEX, ONE_TAKE_BOARD_FACE_CHECK_LEDGER_INDEX, ONE_TAKE_BOARD_FACE_LEDGER_INDEX, ONE_TAKE_BOARD_FACE_REDRAW_LEDGER_INDEX, ONE_TAKE_BOARD_PLACE_CHECK_LEDGER_INDEX, ONE_TAKE_BOARD_PLACE_LEDGER_INDEX, ONE_TAKE_BOARD_PLACE_REDRAW_LEDGER_INDEX, } from "../lib/helperLedgerBase.js";
import { ONE_TAKE_HOLD_CODES } from "../lib/oneTakeHolds.js";
const END_CARD_CHECK_WORDS = { passed: "passed", failed: "failed", unchecked: "not checked" };
export function endCardLines(card, id, page, opts = {}) {
    if (!card)
        return [];
    const label = "The end card: ";
    const under = " ".repeat(label.length);
    if (card.state === "none")
        return [`${card.reason} ${card.note}`];
    if (card.state === "dropped")
        return [`${label}${card.note}`];
    if (card.state !== "ready")
        return [];
    const drawn = card.drawn ?? (card.imageUrl !== null && card.imageUrl !== undefined);
    return [
        `${label}${card.layout}. ${drawn ? `See it: ${page}` : "Its picture can't be shown here."}`,
        ...card.words.map((word) => `${under}${word.label}: ${word.words}`),
        ...(opts.check ? [`${under}Check: ${END_CARD_CHECK_WORDS[card.check.state] ?? card.check.state}`] : []),
        `${under}${card.note}`,
        ...(card.simpleNote ? [`${under}${card.simpleNote}`] : []),
        `Drop it:      exodus video drop-card ${id}`,
    ];
}
export const SONG_CALL_NEW_VIDEO = "A new video makes the whole ad again, at its own price, shown before you start.";
export const SONG_CALL_NO_SCENE_PICTURES = "This video is filmed from the pictures of its people and places, one clip for every one to three sung lines, so no picture of a scene was drawn.";
export const SONG_CALL_NO_ONE_SCENE = `One scene's clip or picture can't be made again on its own. ${SONG_CALL_NEW_VIDEO}`;
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
function callPictureWords(picture) {
    const who = typeof picture.characterId === "string" ? picture.characterId : "a person";
    switch (picture.kind) {
        case "character-sheet": return `the sheet of ${who}`;
        case "character-picture": return `the picture of ${who}`;
        case "product-sheet": return "the product's sheet";
        case "product-plate": return "the product's picture";
        case "props-sheet": return "the props' sheet";
        case "place-view":
            return `${typeof picture.place === "string" ? picture.place : "a place"}${typeof picture.view === "string" ? `, view ${picture.view}` : ""}${picture.lit === true ? ", lit" : ""}`;
        default: return typeof picture.kind === "string" ? picture.kind : "a picture";
    }
}
export function songCallsProblem(songCalls) {
    return isObject(songCalls) && typeof songCalls.problem === "string";
}
export function songCallStopLines(songCalls, page = "") {
    if (!isObject(songCalls))
        return [];
    if (typeof songCalls.problem === "string")
        return [songCalls.problem];
    if (typeof songCalls.notYet === "string")
        return [songCalls.notYet];
    if (!Array.isArray(songCalls.calls))
        return [];
    const lines = [SONG_CALL_NO_SCENE_PICTURES, "The pictures each video call is filmed from:"];
    let drawn = false;
    for (const call of songCalls.calls.filter(isObject)) {
        const scenes = Array.isArray(call.scenes) ? call.scenes : [];
        const pictures = Array.isArray(call.pictures) ? call.pictures.filter(isObject) : [];
        lines.push(`  Call ${String(call.n)} (${scenes.length === 1 ? "scene" : "scenes"} ${scenes.join(", ")}): ${pictures.length === 1 ? "1 picture" : `${pictures.length} pictures`}`);
        for (const picture of pictures)
            lines.push(`    ${callPictureWords(picture)}`);
        drawn = drawn || pictures.length > 0;
    }
    if (drawn && page)
        lines.push(`See the pictures: ${page}`);
    const notes = Array.isArray(songCalls.notes) ? songCalls.notes.filter((note) => typeof note === "string" && note.trim() !== "") : [];
    return [...lines, ...notes, SONG_CALL_NO_ONE_SCENE];
}
export function stopPictureText(pictures) {
    return pictures.flatMap((picture) => [picture.line, ...(picture.check ? [picture.check] : [])]);
}
const STOP_PICTURES = [
    { key: "face", noun: "face", label: "The face:     ", missed: "The face photo didn't come out. It is drawn when you approve, before the takes are filmed." },
    { key: "place", noun: "place", label: "The place:    ", missed: "The picture of the place didn't come out. It is drawn when you approve, before the takes are filmed." },
    { key: "cutout", noun: "product cut-out", label: "The cut-out:  ", missed: "The product cut-out didn't come out. It is drawn when you approve, before the takes are filmed." },
];
export function stopPictureLines(pictures, page) {
    return STOP_PICTURES.flatMap(({ key, noun, label, missed }) => {
        const picture = pictures[key];
        if (!picture)
            return [];
        const drawn = picture.imageUrl !== null;
        const check = drawn && picture.check?.line ? `${" ".repeat(label.length)}${picture.check.line}` : undefined;
        return [{ noun, drawn, line: drawn ? `${label}drawn. See it: ${page}` : missed, ...(check ? { check } : {}) }];
    });
}
export function listedWords(words) {
    return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}
export function cutawayLines(list, id, opts = {}) {
    if (!list)
        return [];
    const rowLine = (row) => `  ${row.n}. ${row.label}: ${row.line}${row.dropped ? " Dropped." : ""}`;
    const kept = list.rows.some((row) => !row.dropped);
    return [
        list.title,
        list.note,
        ...(list.rows.length > 0 ? list.rows.map(rowLine) : ["  No item was planned."]),
        ...(list.totalLine ? [`  ${list.totalLine}`] : []),
        ...(list.left.length > 0 ? ["  Left out at planning:", ...list.left.map((one) => `    ${one.sentence}`)] : []),
        `Code:         ${list.code}`,
        ...(opts.approve ? [withItemsCode(opts.approve, id, list)] : []),
        ...(kept ? [`Drop one:     exodus video drop-item ${id} --item <n> --items ${list.code}`] : []),
    ];
}
export function cutawayUnreadLines(read) {
    return !read.cutaways && read.cutawaysUnread ? [read.cutawaysUnread] : [];
}
export function withItemsCode(line, id, list) {
    return list ? line.replace(`exodus video approve ${id}`, `exodus video approve ${id} --items ${list.code}`) : line;
}
export function customerRunPage(dashboardUrl, runId) {
    return `${dashboardUrl}/video/runs/${runId}`;
}
const FOR_GOOD = "It can't be undone; a change after it is a new run.";
export function finalApproveLines(template) {
    return [
        template ? "Approving makes this cut the run's finished video." : `Approving makes this cut the run's finished video. ${FOR_GOOD}`,
        "Nothing is posted to an ad account; the video stays on its page.",
    ];
}
export const ITEMS_PATH = "/api/v2/workflow/items";
export function asVideoRun(data) {
    const run = (data ?? {});
    return { ...run, nodes: Array.isArray(run.nodes) ? run.nodes : [] };
}
const SPEECH_CODE = /^speech-/;
const SKIPPED_CODE = /-check-skipped$/;
export function pilotCheck(sceneIndex, row, hasLine) {
    if (!row)
        return { sceneIndex, clip: "failed", error: "No clip was made for this scene", failed: [], skipped: [] };
    if (row.status === "failed") {
        return { sceneIndex, clip: "failed", ...(row.error ? { error: row.error } : {}), failed: [], skipped: [] };
    }
    if (row.status !== "done")
        return { sceneIndex, clip: "making", failed: [], skipped: [] };
    const findings = row.findings ?? [];
    const speech = findings.filter((f) => SPEECH_CODE.test(f.code));
    const wrong = speech.filter((f) => f.severity === "fail");
    const speechSkipped = speech.find((f) => f.code === "speech-check-skipped");
    const words = wrong.length
        ? `no match: ${wrong[0].detail}${wrong.length > 1 ? ` (and ${wrong.length - 1} more)` : ""}`
        : speechSkipped
            ? `not checked: ${speechSkipped.detail}`
            : hasLine === false
                ? "no line to check"
                : "no problem found";
    const others = findings.filter((f) => !SPEECH_CODE.test(f.code));
    const failed = others.filter((f) => f.severity === "fail").map((f) => f.detail);
    const skipped = others.filter((f) => f.severity !== "fail" && SKIPPED_CODE.test(f.code)).map((f) => f.detail);
    return { sceneIndex, clip: "made", words, failed, skipped };
}
function pilotScenesWithoutLine(run, scenes) {
    const artifact = run.nodes
        .flatMap((n) => n.outputs ?? [])
        .find((a) => a.type === "storyboard");
    let board = artifact?.storyboard;
    if (board === undefined && typeof artifact?.storyboardJson === "string") {
        try {
            board = JSON.parse(artifact.storyboardJson);
        }
        catch {
            return [];
        }
    }
    const boardScenes = board?.scenes;
    if (!Array.isArray(boardScenes))
        return [];
    return scenes.filter((n) => {
        const scene = boardScenes.find((b) => b.sceneIndex === n);
        return scene !== undefined && !(scene.dialogue ?? []).some((d) => (d.line ?? "").trim().length > 0);
    });
}
function pilotScenesOf(run) {
    if (run.pilot?.sceneIndexes?.length)
        return [...run.pilot.sceneIndexes].sort((a, b) => a - b);
    const parked = run.nodes.find((n) => n.nodeId === run.pausedNodeId);
    const scenes = (parked?.outputs ?? []).flatMap((o) => o.type === "video" && typeof o.sceneIndex === "number" ? [o.sceneIndex] : []);
    return [...new Set(scenes)].sort((a, b) => a - b);
}
const GATE_NODE_KINDS = new Set(["scene-frames", "storyboard"]);
function isAwaitingApproval(status) {
    return status === "awaiting-approval" || status === "awaiting-review";
}
function parkedByBuilderCheckpoint(run) {
    return run.pauseReason !== undefined;
}
function parkedAtStoryboardGate(run, pausedNode) {
    return !parkedByBuilderCheckpoint(run) && GATE_NODE_KINDS.has(pausedNode.kind);
}
function noPictureBeforeApproval(run, pausedNode) {
    return (run.moduleKey === "script-video" &&
        pausedNode.kind === "storyboard" &&
        !run.nodes.some((n) => n.kind === "scene-frames" && n.status !== "out-of-scope"));
}
function parkedAtFinalWatch(run) {
    return (!parkedByBuilderCheckpoint(run) &&
        run.nodes.some((n) => n.kind === "video" && n.status === "done"));
}
function heldReason(run) {
    const verdict = run.storyboardAutoApproval;
    if (verdict?.outcome !== "held")
        return undefined;
    const reason = verdict.reason?.trim() ||
        "The app didn't approve this storyboard by itself because its checks found a problem.";
    return `${reason} (checked ${new Date(verdict.at).toISOString()})`;
}
export function classifyRun(run) {
    if (run.status === "failed")
        return { at: "failed", error: run.error };
    if (run.isTerminal)
        return { at: "finished", status: run.status };
    if (isAwaitingApproval(run.status)) {
        if (isWorkerStoppedPark(run))
            return { at: "failed", repair: true, workerStopped: true };
        if (run.pauseReason === "repair") {
            const deadNode = run.nodes.find((n) => n.status === "failed" && n.memberStop?.retry === false) ?? run.nodes.find((n) => n.status === "failed");
            const why = deadNode?.error ?? run.error;
            return {
                at: "failed",
                repair: true,
                nodeId: deadNode?.nodeId ?? run.pausedNodeId,
                ...(deadNode?.kind ? { step: deadNode.kind } : {}),
                ...(why ? { error: why } : {}),
                ...(deadNode?.memberStop ? { memberStop: deadNode.memberStop } : {}),
            };
        }
        if (run.pauseReason === "pilot") {
            const sceneIndexes = pilotScenesOf(run);
            const silentScenes = pilotScenesWithoutLine(run, sceneIndexes);
            return {
                at: "pilot",
                ...(run.pausedNodeId ? { nodeId: run.pausedNodeId } : {}),
                sceneIndexes,
                ...(silentScenes.length ? { silentScenes } : {}),
                ...(run.songPartStop ? { songPart: songPartWithoutAddress(run.songPartStop) } : {}),
                ...(run.songCalls ? { songCalls: true } : {}),
            };
        }
        if (run.requestQuotePending === true)
            return { at: "request-quote" };
        if (auditionPending(run.templateAudition))
            return { at: "audition", audition: run.templateAudition };
        const pausedNode = run.nodes.find((n) => n.nodeId === run.pausedNodeId);
        if (pausedNode?.kind === "picks" && !parkedByBuilderCheckpoint(run)) {
            return { at: "picks", nodeId: pausedNode.nodeId };
        }
        if (pausedNode && parkedAtStoryboardGate(run, pausedNode)) {
            const held = heldReason(run);
            return {
                at: "storyboard-gate",
                nodeId: pausedNode.nodeId,
                ...(pausedNode.kind === "scene-frames"
                    ? { framesNodeId: pausedNode.nodeId }
                    : {}),
                ...(isShowAd(run) ? { showAd: true } : {}),
                ...(held ? { heldReason: held } : {}),
                ...(run.blockingMap === true ? { blockingMap: true } : {}),
                ...(noPictureBeforeApproval(run, pausedNode) ? { noPictureBeforeApproval: true } : {}),
                ...(run.songCalls ? { songCalls: run.songCalls } : {}),
                ...(run.endCard ? { endCard: run.endCard } : {}),
                ...(run.cutaways ? { cutaways: run.cutaways } : {}),
                ...(!run.cutaways && run.cutawaysUnread ? { cutawaysUnread: run.cutawaysUnread } : {}),
            };
        }
        if (parkedAtFinalWatch(run)) {
            const videoNodes = run.nodes.filter((n) => n.kind === "video");
            const autoRedoScenes = videoNodes.flatMap((n) => n.autoRedoScenes ?? []);
            const autoRedoReasons = videoNodes.flatMap((n) => n.autoRedoReasons ?? []);
            if (autoRedoScenes.length > 0) {
                return {
                    at: "running",
                    stage: "video",
                    autoRedoScenes,
                    ...(autoRedoReasons.length > 0 ? { autoRedoReasons } : {}),
                };
            }
            const missingScenes = run.nodes
                .filter((n) => n.kind === "video")
                .flatMap((n) => n.missingScenes ?? []);
            const framesNodeId = run.nodes.find((n) => n.kind === "scene-frames")?.nodeId;
            return {
                at: "final-watch",
                ...(missingScenes.length > 0 ? { missingScenes } : {}),
                ...(missingScenes.length > 0 && framesNodeId ? { framesNodeId } : {}),
                ...(run.cutHeldScenes?.length ? { heldScenes: run.cutHeldScenes } : {}),
                ...(run.cutFailure?.sentence ? { cutFailure: run.cutFailure.sentence } : {}),
                ...(run.appCut === "making" ? { appMakesCut: true } : {}),
                ...(appCutOutdates(run) ? { appOutdatesCut: true } : {}),
                ...(run.launchDoor === "template" ? { fromTemplate: true } : {}),
                ...(run.songCalls ? { songCalls: true } : {}),
            };
        }
        return { at: "paused", nodeId: run.pausedNodeId, reason: run.pauseReason };
    }
    const active = run.nodes.find((n) => n.status === "running");
    return { at: "running", stage: active?.kind ?? "starting" };
}
export function hasAttachedCut(items) {
    return items.some((i) => i.itemKind === "final" && i.status === "done");
}
export function heldTakesOf(scenes, items) {
    if (!scenes?.length || !items)
        return [];
    return scenes.flatMap((sceneIndex) => {
        const said = holdSentenceOf(latestClipRow(items, sceneIndex));
        return said !== null ? [{ sceneIndex, sentence: said }] : [];
    });
}
const FAULT_AFTER_REDO_CODE = "fault-after-redo";
function latestClipRow(items, sceneIndex) {
    return items
        .filter((i) => i.itemKind === "clip" && i.sceneIndex === sceneIndex)
        .reduce((best, i) => (!best || (i.attempt ?? 0) >= (best.attempt ?? 0) ? i : best), undefined);
}
function holdSentenceOf(row) {
    const said = (row?.findings ?? [])
        .filter((f) => ONE_TAKE_HOLD_CODES.includes(f.code) && f.detail.trim())
        .map((f) => f.detail.trim());
    return said.length > 0 ? said.join(" ") : null;
}
export function flaggedHeldTakesOf(items) {
    if (!items)
        return [];
    const scenes = [...new Set(items.filter((i) => i.itemKind === "clip" && isPullSceneIndex(i.sceneIndex)).map((i) => i.sceneIndex))];
    return scenes
        .sort((a, b) => a - b)
        .flatMap((sceneIndex) => {
        const latest = latestClipRow(items, sceneIndex);
        if (!latest || latest.status !== "done" || latest.flagged !== true || latest.acceptedAsIs)
            return [];
        const said = holdSentenceOf(latest);
        return said !== null ? [{ sceneIndex, sentence: said }] : [];
    });
}
export function resolveStop(stop, cutAttached, items) {
    if (stop.at === "pilot") {
        if (!items)
            return stop;
        const clipOf = (sceneIndex) => items.find((i) => i.itemKind === "clip" && i.sceneIndex === sceneIndex && (!stop.nodeId || i.nodeId === stop.nodeId));
        const hasLine = (n) => (stop.silentScenes?.includes(n) ? false : undefined);
        return { ...stop, checks: stop.sceneIndexes.map((n) => pilotCheck(n, clipOf(n), hasLine(n))) };
    }
    if (stop.at === "storyboard-gate") {
        if (!stop.noPictureBeforeApproval)
            return stop;
        const place = pictureAtStop(items, stop.nodeId, ONE_TAKE_BOARD_PLACE_LEDGER_INDEX, ONE_TAKE_BOARD_PLACE_CHECK_LEDGER_INDEX, ONE_TAKE_BOARD_PLACE_REDRAW_LEDGER_INDEX);
        const face = pictureAtStop(items, stop.nodeId, ONE_TAKE_BOARD_FACE_LEDGER_INDEX, ONE_TAKE_BOARD_FACE_CHECK_LEDGER_INDEX, ONE_TAKE_BOARD_FACE_REDRAW_LEDGER_INDEX);
        const cutout = pictureAtStop(items, stop.nodeId, ONE_TAKE_BOARD_CUTOUT_LEDGER_INDEX, ONE_TAKE_BOARD_CUTOUT_CHECK_LEDGER_INDEX, ONE_TAKE_BOARD_CUTOUT_REDRAW_LEDGER_INDEX);
        return { ...stop, ...(place ? { place } : {}), ...(face ? { face } : {}), ...(cutout ? { cutout } : {}) };
    }
    if (stop.at !== "final-watch")
        return stop;
    const named = heldTakesOf(stop.heldScenes, items);
    const fromRows = cutAttached === false
        ? flaggedHeldTakesOf(items).filter((t) => !(stop.heldScenes ?? []).includes(t.sceneIndex))
        : [];
    const heldTakes = fromRows.length > 0 ? [...named, ...fromRows].sort((a, b) => a.sceneIndex - b.sceneIndex) : named;
    const heldScenes = fromRows.length > 0
        ? [...(stop.heldScenes ?? []), ...fromRows.map((t) => t.sceneIndex)].sort((a, b) => a - b)
        : stop.heldScenes;
    const redoFaultScenes = items && heldScenes?.length
        ? heldScenes.filter((scene) => {
            const row = latestClipRow(items, scene);
            return !row || row.findings?.some((f) => f.code === FAULT_AFTER_REDO_CODE) === true;
        })
        : undefined;
    return {
        ...stop,
        cutAttached,
        ...(heldScenes?.length ? { heldScenes } : {}),
        ...(heldTakes.length > 0 ? { heldTakes } : {}),
        ...(redoFaultScenes !== undefined ? { redoFaultScenes } : {}),
        ...(items && hasAppCut(items) ? { appCutOnRun: true } : {}),
    };
}
function pictureAtStop(items, boardNodeId, row, checkRow, redrawRow) {
    const drawnOn = (sceneIndex) => {
        const at = items?.find((i) => i.nodeId === boardNodeId && i.itemKind === "frame" && i.sceneIndex === sceneIndex);
        return at?.status === "done" && at.artifact?.type === "image" && at.artifact.imageUrl ? at.artifact.imageUrl : undefined;
    };
    const at = items?.find((i) => i.nodeId === boardNodeId && i.itemKind === "frame" && i.sceneIndex === row);
    const first = drawnOn(row);
    if (first) {
        const checked = items?.find((i) => i.nodeId === boardNodeId && i.itemKind === "recording" && i.sceneIndex === checkRow);
        const line = checked?.findings?.find((finding) => finding.code === ONE_TAKE_PICTURE_CHECK_CODE)?.detail?.trim();
        const kept = line?.startsWith(ONE_TAKE_PICTURE_REDRAWN_WORDS) ? drawnOn(redrawRow) : undefined;
        return { imageUrl: kept ?? first, ...(line ? { check: { line } } : {}) };
    }
    if (at?.status === "failed")
        return { imageUrl: null };
    return undefined;
}
export const ONE_TAKE_PICTURE_CHECK_CODE = "one-take-picture-check";
export const ONE_TAKE_PICTURE_REDRAWN_WORDS = "Drawn twice";
export function appCutOutdates(run) {
    return run.appCut === "making" && run.moduleKey === "script-video";
}
export function hasAppCut(items) {
    return items.some((i) => i.itemKind === "final" && i.status === "done" && i.artifact?.type === "video" && i.artifact.autoCut === true);
}
export function appIsCutting(stop) {
    return (stop.at === "final-watch" &&
        stop.appMakesCut === true &&
        !stop.missingScenes?.length &&
        !stop.heldScenes?.length &&
        !stop.cutFailure &&
        stop.cutAttached !== null &&
        (!stop.cutAttached || (stop.appCutOnRun === true && stop.appOutdatesCut === true)));
}
export async function resolveStopAtPark(stop, runId, deps) {
    if (stop.at !== "final-watch" && stop.at !== "pilot")
        return stop;
    const res = await deps.get(`${ITEMS_PATH}?runId=${encodeURIComponent(runId)}`);
    if (!res.ok)
        return resolveStop(stop, null);
    const items = res.data.items ?? [];
    return resolveStop(stop, hasAttachedCut(items), items);
}
const STAGE_WORDS = {
    brief: "reading the script",
    storyboard: "writing the storyboard",
    reference: "drawing the reference still",
    "scene-frames": "drawing one picture per scene",
    voiceover: "recording the voices",
    video: "rendering the clips",
    starting: "starting up",
};
export function stageWord(stage) {
    return STAGE_WORDS[stage] ?? stage;
}
const STEP_NAMES = {
    brief: "The script read",
    storyboard: "The storyboard",
    reference: "The reference still",
    "scene-frames": "The scene pictures",
    voiceover: "The voices",
    video: "The clips",
};
export function stepName(kind) {
    if (!kind)
        return "A step in this run";
    return STEP_NAMES[kind] ?? `The ${kind} step`;
}
export function isShowAd(run) {
    return run.moduleOwned === true;
}
export function reviewUrl(dashboardUrl, run) {
    if (run.workflowId)
        return `${dashboardUrl}/workflows/${run.workflowId}/runs/${run._id}`;
    return `${dashboardUrl}/runs/${run._id}`;
}
function scenesPhrase(scenes) {
    if (scenes.length === 1)
        return `scene ${scenes[0]}`;
    return `scenes ${scenes.slice(0, -1).join(", ")} and ${scenes[scenes.length - 1]}`;
}
function missingSceneLines(missing, framesNodeId, runId, runUrl, songCalls = false) {
    const scenes = missing.map((m) => m.sceneIndex);
    const lines = [
        `Parked: ${scenesPhrase(scenes)} ${scenes.length === 1 ? "has" : "have"} no clip yet, so the ad isn't complete.`,
    ];
    if (songCalls)
        lines.push(SONG_CALL_NO_ONE_SCENE);
    for (const { sceneIndex, pictureRefused } of songCalls ? [] : missing) {
        if (!pictureRefused) {
            lines.push(`Redo clip ${sceneIndex}:     exodus video retry-clip ${runId} --scene ${sceneIndex}`);
            continue;
        }
        lines.push(`Scene ${sceneIndex}'s picture was refused by the video service as too close to an existing character, so redraw it before redoing the clip.`);
        lines.push(framesNodeId
            ? `Redraw frame ${sceneIndex}:  exodus video retry-frame ${runId} --node ${framesNodeId} --scene ${sceneIndex} --note "<what to change>"`
            : `Redraw frame ${sceneIndex}:  on the run page, ${runUrl}`);
        lines.push(`Then redo clip ${sceneIndex}: exodus video retry-clip ${runId} --scene ${sceneIndex}`);
    }
    lines.push("The ad can't be approved until every scene has a clip.", `Watch it here:   ${runUrl}`);
    return lines;
}
function heldSceneLines(scenes, runId, videoPage, heldTakes = [], redoFaultScenes, songCalls = false) {
    const takes = scenes.filter((scene) => heldTakes.some((t) => t.sceneIndex === scene));
    const faults = scenes.filter((scene) => !takes.includes(scene));
    return [...heldTakeLines(takes, heldTakes, runId, videoPage), ...(faults.length > 0 ? drawingFaultLines(faults, runId, videoPage, redoFaultScenes, songCalls) : [])];
}
function heldTakeLines(takes, heldTakes, runId, videoPage) {
    if (takes.length === 0)
        return [];
    const one = takes.length === 1;
    const phrase = scenesPhrase(takes).replace(/^scenes?/, (word) => (word === "scene" ? "take" : "takes"));
    return [
        `Held: ${phrase} ${one ? "was" : "were"} kept for you to watch, so the final video wasn't made.`,
        ...takes.map((scene) => heldTakes.find((t) => t.sceneIndex === scene).sentence),
        ...takes.map((scene) => one
            ? `Keep it as it is: exodus video keep ${runId} --scene ${scene}`
            : `Keep take ${scene} as it is: exodus video keep ${runId} --scene ${scene}`),
        `${one ? "Watch it first:  " : "Watch them first:"} ${videoPage}`,
    ];
}
function drawingFaultLines(scenes, runId, videoPage, redoFaultScenes, songCalls = false) {
    const one = scenes.length === 1;
    const redone = redoFaultScenes === undefined ? scenes : scenes.filter((scene) => redoFaultScenes.includes(scene));
    const checked = scenes.filter((scene) => !redone.includes(scene));
    const heldWhy = [
        ...(redone.length > 0
            ? [`${scenesPhrase(redone)} still ${redone.length === 1 ? "has" : "have"} a drawing fault after ${redone.length === 1 ? "it was" : "they were"} made again`]
            : []),
        ...(checked.length > 0 ? [`${scenesPhrase(checked)} failed a check`] : []),
    ].join(", and ");
    return [
        `Held: ${heldWhy}, so the final video wasn't made.`,
        ...(songCalls
            ? [SONG_CALL_NO_ONE_SCENE]
            : scenes.map((scene) => one
                ? `Remake it:        exodus video retry-clip ${runId} --scene ${scene}`
                : `Remake scene ${scene}:   exodus video retry-clip ${runId} --scene ${scene}`)),
        ...scenes.map((scene) => one ? `Keep it as it is: exodus video keep ${runId} --scene ${scene}` : `Keep scene ${scene} as it is: exodus video keep ${runId} --scene ${scene}`),
        `Or on the video's page: ${videoPage}`,
    ];
}
function pilotLines(stop, runId, runUrl) {
    if (stop.songPart)
        return songPartLines(stop, stop.songPart, runId, runUrl);
    const scenes = stop.sceneIndexes;
    const checks = stop.checks ?? [];
    const failedScenes = checks.filter((c) => c.clip === "failed").map((c) => c.sceneIndex);
    const allMade = checks.length > 0 && checks.every((c) => c.clip === "made");
    const which = scenes.length ? ` (${scenesPhrase(scenes)})` : "";
    const headline = failedScenes.length
        ? `Run ${runId}'s pilot clip failed (${scenesPhrase(failedScenes)}) and is waiting for you.`
        : allMade
            ? `Run ${runId} made its pilot clip${scenes.length > 1 ? "s" : ""}${which} and is waiting for you.`
            : `Run ${runId} stopped at its pilot clip${which} and is waiting for you.`;
    const lines = [headline, `Watch it here:        ${runUrl}`];
    const one = checks.length === 1;
    const label = (name, sceneIndex) => one ? `${name}:`.padEnd(22) : `${name}, scene ${sceneIndex}: `;
    for (const c of checks) {
        if (c.clip === "failed") {
            lines.push(`${label("Clip failed", c.sceneIndex)}${c.error ?? "no clip was made"}`);
            continue;
        }
        if (c.clip === "making") {
            lines.push(`${label("Clip", c.sceneIndex)}still being made, not checked yet`);
            continue;
        }
        lines.push(`${label("Word check", c.sceneIndex)}${c.words}`);
        for (const detail of c.failed)
            lines.push(`${label("Check failed", c.sceneIndex)}${detail}`);
        for (const detail of c.skipped)
            lines.push(`${label("Check skipped", c.sceneIndex)}${detail}`);
    }
    const redoScene = failedScenes[0] ?? scenes[0];
    lines.push(`Redo it:              exodus video retry-clip ${runId} --scene ${redoScene ?? "<n>"} --note "<what is wrong>"`, `Make the other clips: exodus video approve ${runId}`);
    return lines;
}
export const SONG_PART_NOT_NOW = "Not now: nothing more is made or paid until you say yes. The song, the look and characters, the pictures and the first part's clips are paid.";
export const SONG_PART_LATER = "You can make the rest later from this video at the price it shows then, or start a new video, which pays again from the start.";
export const SONG_CALL_FIRST_PART_NOT_MADE = `A clip of this video's first part was not made, and a clip of this video can't be filmed again on its own, so the rest will not be filmed. ${SONG_CALL_NEW_VIDEO}`;
function songPartWithoutAddress(part) {
    const { previewUrl, ...rest } = part;
    return { ...rest, ...(previewUrl ? { previewReady: true } : {}) };
}
function songPartLines(stop, part, runId, runUrl) {
    const checks = stop.checks ?? [];
    const failedScenes = checks.filter((c) => c.clip === "failed").map((c) => c.sceneIndex);
    const n = part.scenes.length;
    const until = part.untilSec !== undefined ? `the song's first ${Math.round(part.untilSec)} s` : "the song's first part";
    const lines = [
        failedScenes.length
            ? `Run ${runId}'s first part has a clip that was not made (${scenesPhrase(failedScenes)}) and is waiting for you.`
            : `Run ${runId} made the first part: ${n === 1 ? "1 clip" : `${n} clips`}, ${until} (${scenesPhrase(part.scenes)}), and is waiting for you.`,
        `Watch it here:        ${runUrl}`,
        ...(part.previewReady
            ? ["Its rough cut with the song is made, but the dashboard does not show it yet."]
            : failedScenes.length
                ? ["There is no rough cut with the song: it is made only when every clip of the first part is made."]
                : part.previewStale
                    ? ["There is no rough cut of the first part's clips as they are now: each clip is made without the song, which is laid under them in the cut."]
                    : part.previewFailed
                        ? ["Its rough cut with the song could not be made: each clip is made without the song, which is laid under them in the cut."]
                        : ["Each clip is made without the song: the song is laid under them in the cut."]),
    ];
    for (const c of checks) {
        if (c.clip === "failed")
            lines.push(`Clip failed, scene ${c.sceneIndex}: ${c.error ?? "no clip was made"}`);
        else if (c.clip === "making")
            lines.push(`Clip, scene ${c.sceneIndex}: still being made, not checked yet`);
        else {
            for (const detail of c.failed)
                lines.push(`Check failed, scene ${c.sceneIndex}: ${detail}`);
            for (const detail of c.skipped)
                lines.push(`Check skipped, scene ${c.sceneIndex}: ${detail}`);
        }
    }
    const redoScene = failedScenes[0] ?? part.scenes[0];
    if (stop.songCalls && failedScenes.length > 0) {
        lines.push(SONG_CALL_FIRST_PART_NOT_MADE, SONG_PART_NOT_NOW);
    }
    else {
        lines.push(part.rest
            ? `The rest:             about $${part.rest.aboutUsd.toFixed(2)}, at most $${part.rest.mostUsd.toFixed(2)}, paid only when you say yes to it.`
            : "The rest:             its price can't be worked out, so it can't be made: start a new video with the whole song.", stop.songCalls
            ? `A clip of this video can't be filmed again on its own. ${SONG_CALL_NEW_VIDEO}`
            : `Redo a clip:          exodus video retry-clip ${runId} --scene ${redoScene ?? "<n>"} --note "<what is wrong>"`, ...(part.rest ? [`Make the rest:        exodus video approve ${runId} --max-usd ${part.rest.mostUsd.toFixed(2)}`] : []), SONG_PART_NOT_NOW, SONG_PART_LATER);
    }
    lines.push(...(part.spentUsd !== undefined ? [`So far this video has cost $${part.spentUsd.toFixed(2)} to make, checks and text calls included.`] : []));
    return lines;
}
export function stopLines(stop, runId, runUrl, videoPage) {
    if (stop.at === "picks") {
        return [
            "Parked: the run is waiting for your picks. Nothing is planned or filmed until every slot has one.",
            `See them:   exodus video picks ${runId}`,
            `Pick:       exodus video pick ${runId} --face <who>=<n> --voice <who>=<n> --room <place>=<n>`,
            `Watch it here:   ${runUrl}`,
        ];
    }
    if (stop.at === "pilot")
        return pilotLines(stop, runId, runUrl);
    if (stop.at === "request-quote")
        return [
            "Parked: final provider requests are prepared; the unapproved paid operations have not been sent.",
            `Review the exact requests and prices: exodus video quote ${runId}`,
            `Approve the reviewed identities: exodus video approve ${runId} --request-quote <reviewSha256>`,
        ];
    if (stop.at === "audition")
        return [
            `Planned audition scenes: ${stop.audition.sceneIndexes.join(", ")}. Watch on ${runUrl}; the remaining batch is held.`,
            stop.audition.invalidated ? "The inputs changed. Start a new run; the old audition cannot approve new inputs."
                : stop.audition.retryBlocked ? AUDITION_RESTART_REASON
                    : stop.audition.ready ? `Accept after watching: exodus video approve ${runId} --audition ${stop.audition.digest}`
                        : `Approve another paid attempt for failed audition takes only: exodus video approve ${runId}. Completed takes are kept; the remaining batch stays held.`,
        ];
    if (stop.at === "storyboard-gate") {
        const pictures = stop.noPictureBeforeApproval ? stopPictureLines(stop, videoPage || runUrl) : [];
        const card = stop.endCard?.state === "ready" ? ["the end card"] : [];
        const cardLines = endCardLines(stop.endCard, runId, videoPage || runUrl, { check: true });
        const plan = stop.cutaways;
        const planned = (approve) => (plan ? cutawayLines(plan, runId, { approve }) : [...cutawayUnreadLines(stop), approve]);
        const lines = [
            ...(stop.heldReason ? [stop.heldReason] : []),
            ...(pictures.length > 0
                ? [
                    `Parked: ${listedWords(["the script", ...pictures.map((picture) => `the ${picture.noun}`), ...card, "the voice"])} are waiting for your yes. No take is filmed before you approve.`,
                    ...stopPictureText(pictures),
                    ...cardLines,
                    `Read them:    exodus video storyboard ${runId}`,
                    ...planned(`Approve them: exodus video approve ${runId}`),
                ]
                : stop.noPictureBeforeApproval
                    ? [
                        card.length > 0
                            ? "Parked: the script, the end card and the voice are waiting for your yes. No take gets a picture before you approve."
                            : "Parked: the script and the voice are waiting for your yes. No take gets a picture before you approve.",
                        ...cardLines,
                        `Read them:    exodus video storyboard ${runId}`,
                        ...planned(`Approve them: exodus video approve ${runId}`),
                    ]
                    : [
                        "Parked: the storyboard is waiting for your yes.",
                        ...cardLines,
                        `Read it:    exodus video storyboard ${runId}`,
                        ...(songCallsProblem(stop.songCalls) ? [] : planned(`Approve it: exodus video approve ${runId}`)),
                    ]),
        ];
        if (stop.showAd) {
            lines.push(`Send back:  exodus video flag ${runId} --note "what's wrong"`);
        }
        if (stop.songCalls) {
            lines.push(...songCallStopLines(stop.songCalls, videoPage || runUrl));
        }
        else if (stop.framesNodeId) {
            lines.push(`Redo one frame: exodus video retry-frame ${runId} --node ${stop.framesNodeId} --scene <n>`);
        }
        if (stop.blockingMap)
            lines.push(`See the rooms: exodus video map ${runId}`);
        return lines;
    }
    if (stop.at === "final-watch") {
        if (stop.missingScenes?.length) {
            return missingSceneLines(stop.missingScenes, stop.framesNodeId, runId, runUrl, stop.songCalls === true);
        }
        if (stop.heldScenes?.length)
            return heldSceneLines(stop.heldScenes, runId, videoPage, stop.heldTakes, stop.redoFaultScenes, stop.songCalls === true);
        if (stop.cutFailure) {
            return [
                "Parked: every piece is made, but the app's cut of them didn't work.",
                stop.cutFailure,
                `Cut it again on the video's page. It makes no new clips and costs nothing: ${videoPage}`,
                `Or cut it yourself: exodus video pull ${runId} --out ./ad-${runId}`,
                `Then upload:     exodus video upload ${runId} --file cut.mp4`,
                `Watch it here:   ${runUrl}`,
            ];
        }
        if (stop.cutAttached === null) {
            return [
                "Parked: every piece is made.",
                `Couldn't check whether a cut is already uploaded. See where it stands: exodus video status ${runId}`,
                `Watch it here:   ${runUrl}`,
            ];
        }
        if (appIsCutting(stop)) {
            if (stop.redoingScenes?.length) {
                const many = stop.redoingScenes.length > 1;
                return [
                    `Scene${many ? "s" : ""} ${stop.redoingScenes.join(", ")} ${many ? "are" : "is"} being made again. The app cuts the video again once ${many ? "they are" : "it is"} made; look again in a few minutes: exodus video status ${runId}`,
                    `Watch it here:   ${runUrl}`,
                ];
            }
            return [
                stop.cutAttached
                    ? `Every piece is made. The app makes the cut again now; look again in a minute: exodus video status ${runId}`
                    : `Every piece is made. The app makes the cut now; look again in a minute: exodus video status ${runId}`,
                `Watch it here:   ${runUrl}`,
            ];
        }
        if (stop.cutAttached) {
            if (stop.appCutOnRun) {
                return [
                    "Parked: the app's cut is made and waiting for your approval.",
                    `Approve it:      exodus video approve ${runId}`,
                    ...finalApproveLines(stop.fromTemplate === true),
                    `Watch it here:   ${runUrl}`,
                    "Changed your mind? A clip redo, where the run allows one, has the app make the cut again; a one-take take is filmed again only by a new run.",
                ];
            }
            return [
                "Parked: your cut is uploaded and waiting for your approval.",
                `Approve it:      exodus video approve ${runId}`,
                ...finalApproveLines(stop.fromTemplate === true),
                `Watch it here:   ${runUrl}`,
                "Changed your mind? You can still redo a clip and upload a new cut.",
            ];
        }
        return [
            "Parked: every piece is made and the run is waiting for a cut.",
            `Pull the pieces: exodus video pull ${runId} --out ./ad-${runId}`,
            `Then upload:     exodus video upload ${runId} --file cut.mp4`,
            `Redo one clip:   exodus video retry-clip ${runId} --scene <n>`,
            `Watch it here:   ${runUrl}`,
        ];
    }
    if (stop.at === "failed") {
        if (stop.workerStopped) {
            return [
                "The worker making this ad stopped partway. Finished steps are kept.",
                `Carry on from where it stopped: exodus workflow repair ${runId} retry`,
                `Or open the run:                ${runUrl}`,
            ];
        }
        if (stop.repair) {
            if (!stop.step) {
                return [
                    "This run stopped at a step that can't be picked back up from here.",
                    "Start a fresh run to get this ad made.",
                    `Open the run:        ${runUrl}`,
                ];
            }
            if (stop.memberStop) {
                const lines = [`${stepName(stop.step)} stopped: ${stop.memberStop.sentence}`];
                if (stop.error && stop.error !== stop.memberStop.sentence)
                    lines.push(`What the step said: ${withoutLinks(stop.error)}`);
                return stop.memberStop.retry
                    ? [...lines, `Try that step again: exodus workflow repair ${runId} retry`, `Or open the run:     ${runUrl}`]
                    : [...lines, `Open the run: ${runUrl}`];
            }
            return [
                `${stepName(stop.step)} failed${stop.error ? `: ${withoutLinks(stop.error)}` : "."}`,
                `Try that step again: exodus workflow repair ${runId} retry`,
                `Or open the run:     ${runUrl}`,
            ];
        }
        return [
            `This run failed${stop.error ? `: ${withoutLinks(stop.error)}` : "."}`,
            `See how far it got: exodus video status ${runId}`,
        ];
    }
    if (stop.at === "finished") {
        return [
            `This run is finished (${displayRunStatus(stop.status)}).`,
            `Pull what it made: exodus video pull ${runId} --out ./ad-${runId}`,
        ];
    }
    if (stop.at === "paused") {
        return [
            `Parked: this run is waiting on someone${stop.reason ? ` (${stop.reason})` : ""}.`,
            `Open it: ${runUrl}`,
        ];
    }
    if (stop.autoRedoScenes?.length)
        return [autoRedoLine(stop.autoRedoScenes, stop.autoRedoReasons)];
    return [`Working: ${stageWord(stop.stage)}.`];
}
function autoRedoLine(scenes, reasons = []) {
    const reasonOf = new Map(reasons.map((r) => [r.sceneIndex, r.reason]));
    const groups = new Map();
    for (const scene of [...scenes].sort((a, b) => a - b)) {
        const reason = reasonOf.get(scene);
        groups.set(reason, [...(groups.get(reason) ?? []), scene]);
    }
    const one = scenes.length === 1;
    const clauses = [...groups].map(([reason, group], i) => {
        const own = i === 0 ? ` on ${group.length === 1 ? "its" : "their"} own` : "";
        return `${scenesPhrase(group)}${own}${reason ? ` because ${reason}` : ""}`;
    });
    const listed = clauses.length === 1
        ? clauses[0]
        : `${clauses.slice(0, -1).join(", ")}, and ${clauses[clauses.length - 1]}`;
    return (`Working: the app is redoing ${listed}. ` +
        `The ad isn't ready to watch until ${one ? "it lands" : "they land"}.`);
}
export function isPullSceneIndex(sceneIndex) {
    return sceneIndex >= 0 && sceneIndex < HELPER_LEDGER_BASE;
}
export function scenePrefix(sceneIndex) {
    return `scene-${String(sceneIndex).padStart(2, "0")}`;
}
export function withoutLinks(text) {
    return text.replace(/\b(?:https?|wss?):\/\/[^\s"'<>)\]]+/gi, (link) => `a file's link${/[.,:;!?]+$/.exec(link)?.[0] ?? ""}`);
}
