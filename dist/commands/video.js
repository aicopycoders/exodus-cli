import { HELPER_LEDGER_BASE, SET_OPTION_LEDGER_BASE } from "../lib/helperLedgerBase.js";
import { faceBoxOf } from "../lib/faceBox.js";
import { JOB_USAGE, runJobCommand } from "./video-job.js";
import { PRODUCTS_USAGE, runProductsCommand } from "./video-products.js";
import { retiredVideoCommand } from "./video-retired.js";
import { defaultDeps } from "./video-job-deps.js";
import { appCutOutdates, customerRunPage, isPullSceneIndex, reviewUrl, scenePrefix, } from "./workflow-video-read.js";
export const helpText = `
exodus video — make a video ad with the new video engine (admins)

Usage:
${PRODUCTS_USAGE}
${JOB_USAGE}

The old video commands were removed with the old video engine. For one release
each one prints the exodus video job command that does its work now.
`.trim();
function withoutJudgeFields({ judgeDetail: _d, judgeSeverity: _s, ...rest }) {
    return rest;
}
export function qcWithoutJudgeWording(qc) {
    if (!qc.takes)
        return qc;
    return {
        ...qc,
        takes: qc.takes.map(({ judgeWording: _w, heardText: _h, ...rest }) => rest),
    };
}
export const SONG_CALL_CUT = "fit";
export function songCallsOfPull(scenes) {
    const calls = new Map();
    for (const scene of [...scenes].sort((a, b) => a.index - b.index)) {
        if (!scene.songCall)
            continue;
        const call = calls.get(scene.songCall.sceneIndex) ?? { scenes: [], clip: null, seconds: 0 };
        if (call.scenes.length === 0 && scene.songCall.orderedSec !== undefined)
            call.orderedSec = scene.songCall.orderedSec;
        call.scenes.push(scene.index);
        call.clip ??= scene.clip;
        call.seconds += scene.songCall.seconds;
        calls.set(scene.songCall.sceneIndex, call);
    }
    return [...calls.values()].flatMap((c) => (c.clip
        ? [{ scenes: c.scenes, clip: c.clip, seconds: Math.round(c.seconds * 1000) / 1000, ...(c.orderedSec !== undefined ? { orderedSec: c.orderedSec } : {}) }]
        : []));
}
export const SONG_CALL_FIT_LINE = "Each clip listed under calls in manifest.json is played whole, sped up or slowed down to last exactly its lines' stretch of the song (its seconds).";
export const SONG_CALL_ORDERED_FIT_LINE = "Each clip listed under calls in manifest.json with an orderedSec (the seconds it was ordered at) is played from its start at orderedSec divided by seconds times its filmed speed, so those seconds last exactly its lines' stretch of the song (its seconds): a clip longer than its order loses its end, and a shorter one holds its last frame.";
export const SONG_CALL_UNORDERED_FIT_LINE = "A clip listed there with no orderedSec is played whole, sped up or slowed down to last exactly its lines' stretch of the song (its seconds).";
export const SONG_CALL_SHARED_LINE = "Some scenes share one clip: each says where its line starts in that clip's stretch (songCall.fromSec) and how long it lasts (songCall.seconds).";
export function songCallPullLines(calls) {
    if (calls.length === 0)
        return [];
    const ordered = calls.filter((call) => call.orderedSec !== undefined).length;
    const fit = ordered === 0
        ? [SONG_CALL_FIT_LINE]
        : [SONG_CALL_ORDERED_FIT_LINE, ...(ordered < calls.length ? [SONG_CALL_UNORDERED_FIT_LINE] : [])];
    return [...fit, ...(calls.some((call) => call.scenes.length > 1) ? [SONG_CALL_SHARED_LINE] : [])];
}
export function scenesBeingRedone(run, items) {
    const scenes = new Set(run.nodes.filter((n) => n.kind === "video").flatMap((n) => n.autoRedoScenes ?? []));
    for (const i of items) {
        if (i.itemKind === "clip" &&
            i.status === "running" &&
            (i.attempt ?? 1) > 1 &&
            i.staleClaim !== true) {
            scenes.add(i.sceneIndex);
        }
    }
    return [...scenes].sort((a, b) => a - b);
}
export const MUSIC_HEARD_CODE = "music-heard";
export const CAST_LEDGER_BASE = HELPER_LEDGER_BASE + 10000;
export const CAST_VIEW_LEDGER_BASE = CAST_LEDGER_BASE + 1000;
export function musicBedState(run) {
    if (run.musicBed === undefined)
        return "unknown";
    return run.musicBed ? "on" : "off";
}
const FALLBACK_EXT = {
    image: "png",
    video: "mp4",
    audio: "mp3",
};
export function extensionFromUrl(url) {
    const withoutQuery = url.split(/[?#]/)[0];
    const match = withoutQuery.match(/\.([a-z0-9]{1,5})$/i);
    return match ? match[1].toLowerCase() : undefined;
}
function extFor(url, family) {
    return extensionFromUrl(url) ?? FALLBACK_EXT[family];
}
function outputsOfNodeKind(run, kind) {
    return run.nodes.filter((n) => n.kind === kind).flatMap((n) => n.outputs ?? []);
}
function songCallInPointOf(artifact) {
    const call = artifact.songCall;
    return call && Number.isInteger(call.sceneIndex) && Number.isFinite(call.fromSec) && call.fromSec >= 0 &&
        Number.isFinite(call.seconds) && call.seconds > 0
        ? {
            sceneIndex: call.sceneIndex, fromSec: call.fromSec, seconds: call.seconds,
            ...(Number.isFinite(call.orderedSec) && call.orderedSec > 0 ? { orderedSec: call.orderedSec } : {}),
        }
        : undefined;
}
function clipFromArtifact(sceneIndex, artifact) {
    if (!artifact || artifact.type !== "video" || artifact.final || !artifact.videoUrl) {
        return null;
    }
    const faceBox = faceBoxOf(artifact.faceBox);
    return {
        download: {
            file: `${scenePrefix(sceneIndex)}.${extFor(artifact.videoUrl, "video")}`,
            url: artifact.videoUrl,
        },
        durationSec: artifact.durationSec ?? null,
        qc: artifact.qc ?? null,
        words: artifact.words ?? null,
        revoiced: artifact.revoiced === true,
        speechTrimmed: artifact.speechTrimmed === true,
        rawStorageId: artifact.rawStorageId ?? null,
        voiceMode: artifact.voiceMode ?? null,
        voiceFirstBlockedBy: artifact.voiceFirstBlockedBy ?? null,
        voicePitchHz: artifact.voicePitchHz ?? null,
        voicePitchMethod: artifact.voicePitchMethod ?? null,
        replannedIdea: artifact.replannedIdea ?? null,
        ...(artifact.voiceLock !== undefined ? { voiceLock: artifact.voiceLock } : {}),
        ...(songCallInPointOf(artifact) ? { songCall: songCallInPointOf(artifact) } : {}),
        ...(artifact.availableTakes ? { availableTakes: artifact.availableTakes } : {}),
        ...(faceBox ? { faceBox } : {}),
    };
}
function pullStoredTakes(sceneIndex, takes, downloads, texts) {
    const pulled = [];
    takes.forEach((take, i) => {
        if (!take.videoUrl)
            return;
        const stem = `${scenePrefix(sceneIndex)}-take-${i + 1}`;
        const clip = `${stem}.${extFor(take.videoUrl, "video")}`;
        downloads.push({ file: clip, url: take.videoUrl });
        const heard = take.wordsStatus === "available" && take.words && take.words.length > 0;
        let words = null;
        if (heard) {
            words = `${stem}.words.json`;
            texts.push({ file: words, body: `${JSON.stringify(take.words, null, 2)}\n` });
        }
        pulled.push({
            clip,
            words,
            wordsFrom: words ? "clip" : null,
            wordsDescribe: words ? take.wordsDescribe : null,
            approved: take.approved,
            durationSec: take.durationSec ?? null,
            wordsStatus: words ? "available" : "unavailable",
        });
    });
    return pulled;
}
function keyframeDownload(sceneIndex, imageUrl) {
    return {
        file: `${scenePrefix(sceneIndex)}.keyframe.${extFor(imageUrl, "image")}`,
        url: imageUrl,
    };
}
function reservedCastFrames(items) {
    const byIndex = new Map();
    for (const item of items) {
        if (item.itemKind === "frame" &&
            item.sceneIndex >= CAST_LEDGER_BASE &&
            item.sceneIndex < SET_OPTION_LEDGER_BASE) {
            byIndex.set(item.sceneIndex, item);
        }
    }
    return byIndex;
}
function castVoicePins(artifact) {
    const pins = new Map();
    let envelope = artifact?.storyboard;
    if (envelope === undefined && typeof artifact?.storyboardJson === "string") {
        try {
            envelope = JSON.parse(artifact.storyboardJson);
        }
        catch {
            return pins;
        }
    }
    const cast = envelope?.cast;
    if (!Array.isArray(cast))
        return pins;
    for (const member of cast) {
        const characterId = typeof member.characterId === "string" ? member.characterId.trim() : "";
        const voiceId = typeof member.voiceId === "string" ? member.voiceId.trim() : "";
        const description = typeof member.voiceDescription === "string" ? member.voiceDescription.trim() : "";
        if (!characterId || (!voiceId && !description))
            continue;
        const label = typeof member.voiceLabel === "string" ? member.voiceLabel.trim() : "";
        pins.set(characterId, {
            voiceId: voiceId ? voiceId : null,
            voiceLabel: voiceId && label ? label : null,
            voiceDescription: description ? description : null,
        });
    }
    return pins;
}
function lockViews(member, viewRows) {
    return (member.identityRefs ?? []).flatMap((ref) => {
        if (!ref.view)
            return [];
        const row = viewRows.find(({ artifact: art }) => art?.type !== "image"
            ? false
            : art.storageId
                ? art.storageId === ref.storageId
                : !!art.imageUrl && art.imageUrl === ref.imageUrl);
        const url = (row?.artifact?.type === "image" ? row.artifact.imageUrl : undefined) ?? ref.imageUrl;
        return url ? [{ view: ref.view, url }] : [];
    });
}
function planCastRefs(run, items, pins) {
    const ledger = reservedCastFrames(items);
    const isViewRow = ([sceneIndex, row]) => sceneIndex >= CAST_VIEW_LEDGER_BASE || (row.artifact?.type === "image" && row.artifact.view !== undefined);
    const sorted = [...ledger.entries()].sort(([a], [b]) => a - b);
    const ledgerRows = sorted.filter((r) => !isViewRow(r));
    const viewRows = sorted.filter(isViewRow).map(([, row]) => row);
    const locked = run.castLock?.cast;
    const rows = [];
    if (locked !== undefined && locked.length > 0) {
        const claimedStorageIds = new Set();
        for (const member of locked) {
            const storageId = member.identityRefs?.[0]?.storageId;
            const item = typeof storageId === "string" && storageId.length > 0
                ? ledgerRows.find(([, row]) => {
                    const art = row.artifact;
                    return art?.type === "image" && art.storageId === storageId;
                })?.[1]
                : undefined;
            if (typeof storageId === "string" && storageId.length > 0) {
                claimedStorageIds.add(storageId);
            }
            const art = item?.artifact;
            const url = (art?.type === "image" ? art.imageUrl : undefined) ??
                member.identityRefs?.[0]?.imageUrl;
            rows.push({
                characterId: member.characterId,
                name: member.name,
                url,
                status: item?.status ?? (url ? "done" : "missing"),
                error: item?.error ?? null,
                stem: `cast-${member.characterId}`,
                views: lockViews(member, viewRows),
            });
        }
        for (const [sceneIndex, item] of ledgerRows) {
            const art = item.artifact;
            const sid = art?.type === "image" ? art.storageId : undefined;
            if (typeof sid === "string" && claimedStorageIds.has(sid))
                continue;
            const url = art?.type === "image" ? art.imageUrl : undefined;
            rows.push({
                characterId: null,
                name: null,
                url,
                status: item.status,
                error: item.error ?? null,
                stem: `cast-ref-${String(sceneIndex - CAST_LEDGER_BASE).padStart(2, "0")}`,
                views: [],
            });
        }
    }
    else {
        for (const [sceneIndex, item] of ledgerRows) {
            const art = item.artifact;
            const url = art?.type === "image" ? art.imageUrl : undefined;
            rows.push({
                characterId: null,
                name: null,
                url,
                status: item.status,
                error: item.error ?? null,
                stem: `cast-ref-${String(sceneIndex - CAST_LEDGER_BASE).padStart(2, "0")}`,
                views: [],
            });
        }
    }
    const cast = [];
    const downloads = [];
    for (const row of rows) {
        const file = row.url ? `${row.stem}.${extFor(row.url, "image")}` : null;
        const pin = row.characterId ? pins.get(row.characterId) : undefined;
        const views = row.views.map((v) => ({ view: v.view, file: `${row.stem}-${v.view}.${extFor(v.url, "image")}`, url: v.url }));
        cast.push({
            characterId: row.characterId,
            name: row.name,
            file,
            status: row.status,
            error: row.error,
            voiceId: pin?.voiceId ?? null,
            voiceLabel: pin?.voiceLabel ?? null,
            voiceDescription: pin?.voiceDescription ?? null,
            ...(views.length ? { views: views.map(({ view, file: viewFile }) => ({ view, file: viewFile })) } : {}),
        });
        if (file && row.url)
            downloads.push({ file, url: row.url });
        for (const v of views)
            downloads.push({ file: v.file, url: v.url });
    }
    return { cast, downloads };
}
function isNarrationMaster(artifact) {
    return (artifact.type === "audio" &&
        artifact.sceneIndex === undefined &&
        Array.isArray(artifact.narration?.cuts));
}
function withReplannedPrompts(raw, replanned) {
    let board;
    try {
        board = JSON.parse(raw);
    }
    catch {
        return raw;
    }
    if (!Array.isArray(board.scenes))
        return raw;
    const scenes = board.scenes.map((scene) => {
        const idea = typeof scene.sceneIndex === "number" ? replanned.get(scene.sceneIndex) : undefined;
        return idea ? { ...scene, ...idea } : scene;
    });
    return JSON.stringify({ ...board, scenes }, null, 2);
}
export function planPull(run, items, opts) {
    const texts = [];
    const clipAudio = run.videoChoice?.videoModel === "template-video"
        ? run.songAsVoice || run.videoChoice.voiceMode === "voice-first" ? "discard"
            : run.videoChoice.voiceMode === "native" ? "keep" : undefined
        : undefined;
    const storyboardArtifact = run.nodes
        .flatMap((n) => n.outputs ?? [])
        .find((a) => a.type === "storyboard");
    const storyboardRaw = storyboardArtifact
        ? typeof storyboardArtifact.storyboardJson === "string"
            ? storyboardArtifact.storyboardJson
            : storyboardArtifact.storyboard !== undefined
                ? JSON.stringify(storyboardArtifact.storyboard, null, 2)
                : undefined
        : undefined;
    let reference = null;
    let productSheet = null;
    let setPlate = null;
    const filledByStage = new Map();
    for (const artifact of outputsOfNodeKind(run, "reference")) {
        if (artifact.type !== "image" || !artifact.imageUrl)
            continue;
        if (artifact.anchor === "filled-plate") {
            const holds = artifact.holds ?? [];
            const lid = artifact.lid;
            filledByStage.set(JSON.stringify([holds, lid ?? null]), { holds, url: artifact.imageUrl, ...(lid ? { lid } : {}) });
            continue;
        }
        const stem = artifact.anchor ?? "reference";
        const download = { file: `${stem}.${extFor(artifact.imageUrl, "image")}`, url: artifact.imageUrl };
        if (artifact.anchor === "product-sheet")
            productSheet = download;
        else if (artifact.anchor === "set-plate")
            setPlate = download;
        else if (!artifact.anchor)
            reference = download;
    }
    const stageKeys = [...new Set([...filledByStage.values()].map((plate) => JSON.stringify(plate.holds)))];
    const filledPlates = [...filledByStage.values()].map((plate) => ({
        holds: plate.holds,
        ...(plate.lid ? { lid: plate.lid } : {}),
        download: {
            file: `filled-plate-${stageKeys.indexOf(JSON.stringify(plate.holds)) + 1}${plate.lid ? "-lid-closed" : ""}.${extFor(plate.url, "image")}`,
            url: plate.url,
        },
    }));
    const keyframeByScene = new Map();
    for (const artifact of run.nodes.flatMap((n) => n.outputs ?? [])) {
        if (artifact.type !== "frames")
            continue;
        for (const frame of artifact.frames ?? []) {
            if (!frame.imageUrl)
                continue;
            if (!isPullSceneIndex(frame.sceneIndex))
                continue;
            keyframeByScene.set(frame.sceneIndex, keyframeDownload(frame.sceneIndex, frame.imageUrl));
        }
    }
    const voiceByScene = new Map();
    let narrationDownload = null;
    let narrationMaster = null;
    for (const artifact of outputsOfNodeKind(run, "voiceover")) {
        if (artifact.type !== "audio" || !artifact.audioUrl)
            continue;
        if (isNarrationMaster(artifact)) {
            narrationMaster = artifact;
            narrationDownload = {
                file: `narration.${extFor(artifact.audioUrl, "audio")}`,
                url: artifact.audioUrl,
            };
            continue;
        }
        if (typeof artifact.sceneIndex !== "number" || !isPullSceneIndex(artifact.sceneIndex))
            continue;
        voiceByScene.set(artifact.sceneIndex, {
            download: {
                file: `${scenePrefix(artifact.sceneIndex)}.voice.${extFor(artifact.audioUrl, "audio")}`,
                url: artifact.audioUrl,
            },
            words: artifact.words ?? null,
        });
    }
    if (narrationMaster && narrationDownload) {
        const timing = {
            takeHash: narrationMaster.narration?.takeHash,
            voiceId: narrationMaster.narration?.voiceId,
            modelId: narrationMaster.narration?.modelId,
            speed: narrationMaster.narration?.speed,
            alignment: narrationMaster.narration?.alignment,
            words: narrationMaster.words ?? [],
            cuts: (narrationMaster.narration?.cuts ?? []).map((cut) => ({
                sceneIndex: cut.sceneIndex,
                startSec: cut.startSec,
                durationSec: cut.durationSec,
                takeHash: cut.takeHash,
                file: voiceByScene.get(cut.sceneIndex)?.download.file ??
                    `${scenePrefix(cut.sceneIndex)}.voice.mp3`,
            })),
        };
        texts.push({
            file: "narration.json",
            body: `${JSON.stringify(timing, null, 2)}\n`,
        });
    }
    const clipByScene = new Map();
    let music = null;
    for (const artifact of outputsOfNodeKind(run, "video")) {
        if (artifact.type === "audio" && artifact.sceneIndex === undefined && artifact.audioUrl) {
            music = { file: `music.${extFor(artifact.audioUrl, "audio")}`, url: artifact.audioUrl };
            continue;
        }
        if (artifact.type !== "video" || typeof artifact.sceneIndex !== "number")
            continue;
        if (!isPullSceneIndex(artifact.sceneIndex))
            continue;
        const clip = clipFromArtifact(artifact.sceneIndex, artifact);
        if (!clip)
            continue;
        clipByScene.set(artifact.sceneIndex, clip);
    }
    const clipItemByScene = new Map();
    const frameItemByScene = new Map();
    const sceneFrameNodeIds = new Set(run.nodes.filter((n) => n.kind === "scene-frames").map((n) => n.nodeId));
    for (const item of items) {
        if (!isPullSceneIndex(item.sceneIndex))
            continue;
        if (item.itemKind === "clip")
            clipItemByScene.set(item.sceneIndex, item);
        if (item.itemKind === "frame" && sceneFrameNodeIds.has(item.nodeId)) {
            frameItemByScene.set(item.sceneIndex, item);
        }
    }
    for (const [sceneIndex, item] of clipItemByScene) {
        if (item.status !== "done" || clipByScene.has(sceneIndex))
            continue;
        const clip = clipFromArtifact(sceneIndex, item.artifact);
        if (!clip)
            continue;
        clipByScene.set(sceneIndex, clip);
    }
    for (const [sceneIndex, item] of frameItemByScene) {
        if (item.status !== "done" || keyframeByScene.has(sceneIndex))
            continue;
        const artifact = item.artifact;
        if (!artifact || artifact.type !== "image" || !artifact.imageUrl)
            continue;
        keyframeByScene.set(sceneIndex, keyframeDownload(sceneIndex, artifact.imageUrl));
    }
    const pendingRedo = scenesBeingRedone(run, items);
    for (const sceneIndex of pendingRedo)
        clipByScene.delete(sceneIndex);
    const replanned = new Map();
    for (const [sceneIndex, clip] of clipByScene) {
        if (!clip.replannedIdea)
            continue;
        const { imageUrl, framePrompt, videoPrompt } = clip.replannedIdea;
        keyframeByScene.set(sceneIndex, keyframeDownload(sceneIndex, imageUrl));
        if (framePrompt && videoPrompt)
            replanned.set(sceneIndex, { framePrompt, videoPrompt });
    }
    let storyboard = null;
    if (storyboardRaw !== undefined) {
        const body = replanned.size > 0 ? withReplannedPrompts(storyboardRaw, replanned) : storyboardRaw;
        storyboard = "storyboard.json";
        texts.unshift({ file: storyboard, body: body.endsWith("\n") ? body : `${body}\n` });
    }
    const sceneIndexes = [
        ...new Set([
            ...clipByScene.keys(),
            ...voiceByScene.keys(),
            ...keyframeByScene.keys(),
            ...clipItemByScene.keys(),
            ...frameItemByScene.keys(),
        ]),
    ]
        .filter((sceneIndex) => isPullSceneIndex(sceneIndex))
        .sort((a, b) => a - b);
    const takeDownloads = [];
    const scenes = sceneIndexes.map((sceneIndex) => {
        const clip = clipByScene.get(sceneIndex);
        const voice = voiceByScene.get(sceneIndex);
        const item = clipItemByScene.get(sceneIndex);
        const availableTakes = clip?.availableTakes
            ? pullStoredTakes(sceneIndex, clip.availableTakes, takeDownloads, texts) : undefined;
        const frameItem = frameItemByScene.get(sceneIndex);
        const reservation = run.videoChoice?.videoModel === "template-video" &&
            run.videoChoice.voiceMode === "voice-first" && !run.songAsVoice && !run.heldSong
            ? item?.findings?.find((finding) => finding.check === "technical" &&
                finding.code === "template-audio-source-reservation" && finding.severity === "warn") : undefined;
        let source = null;
        let wordsFrom = null;
        if (clip?.words && clip.words.length > 0) {
            source = clip.words;
            wordsFrom = "clip";
        }
        else if (voice?.words && voice.words.length > 0) {
            source = voice.words;
            wordsFrom = "voice";
        }
        let words = null;
        if (source) {
            words = `${scenePrefix(sceneIndex)}.words.json`;
            texts.push({ file: words, body: `${JSON.stringify(source, null, 2)}\n` });
        }
        return {
            sceneIndex,
            durationSec: clip?.durationSec ?? null,
            clip: clip?.download.file ?? null,
            words,
            wordsFrom,
            wordsDescribe: wordsFrom === null
                ? null
                : clip?.revoiced === true && wordsFrom === "clip"
                    ? "original-performance"
                    : "this-file",
            voice: voice?.download.file ?? null,
            keyframe: keyframeByScene.get(sceneIndex)?.file ?? null,
            qc: clip?.qc ? qcWithoutJudgeWording(clip.qc) : null,
            revoiced: clip ? clip.revoiced : null,
            speechTrimmed: clip ? clip.speechTrimmed : null,
            rawStorageId: clip ? clip.rawStorageId : null,
            voiceMode: clip ? clip.voiceMode : null,
            voiceFirstBlockedBy: clip ? clip.voiceFirstBlockedBy : null,
            voicePitchHz: clip ? clip.voicePitchHz : null,
            voicePitchMethod: clip ? clip.voicePitchMethod : null,
            ...(clip?.voiceLock !== undefined ? { voiceLock: clip.voiceLock } : {}),
            ...(clip?.songCall ? { songCall: clip.songCall } : {}),
            ...(availableTakes ? { availableTakes } : {}),
            ...(clip?.faceBox ? { faceBox: clip.faceBox } : {}),
            clipStatus: item?.status ?? "missing",
            error: item?.error ?? null,
            flagged: item?.flagged === true,
            findings: (item?.findings ?? []).map(withoutJudgeFields),
            ...(reservation ? { templateAudioSourceReservation: withoutJudgeFields(reservation) } : {}),
            ...(item?.speech ? { speech: item.speech } : {}),
            keyframeFindings: frameItem?.findings?.map(withoutJudgeFields) ?? null,
        };
    });
    const { cast, downloads: castDownloads } = planCastRefs(run, items, castVoicePins(storyboardArtifact));
    const finishedUrl = opts.piecesOnly || appCutOutdates(run) ? undefined : finishedVideoUrl(items);
    const finished = finishedUrl ? { file: `video.${extFor(finishedUrl, "video")}`, url: finishedUrl } : null;
    const downloads = [
        ...(reference ? [reference] : []),
        ...(productSheet ? [productSheet] : []),
        ...(setPlate ? [setPlate] : []),
        ...filledPlates.map((p) => p.download),
        ...keyframeByScene.values(),
        ...[...voiceByScene.values()].map((v) => v.download),
        ...(narrationDownload ? [narrationDownload] : []),
        ...[...clipByScene.values()].map((c) => c.download),
        ...takeDownloads,
        ...(music ? [music] : []),
        ...castDownloads,
        ...(finished ? [finished] : []),
    ];
    return {
        downloads,
        texts,
        manifest: {
            runId: run._id,
            pulledAt: opts.pulledAt,
            dashboardUrl: reviewUrl(opts.dashboardUrl, run),
            storyboard,
            reference: reference?.file ?? null,
            productSheet: productSheet?.file ?? null,
            setPlate: setPlate?.file ?? null,
            filledPlates: filledPlates.map((p) => ({ file: p.download.file, holds: p.holds, ...(p.lid ? { lid: p.lid } : {}) })),
            music: music?.file ?? null,
            musicBed: musicBedState(run),
            ...(typeof run.roomTone === "boolean" ? { roomTone: run.roomTone } : {}),
            musicHeardScenes: scenes
                .filter((scene) => scene.findings.some((f) => f.code === MUSIC_HEARD_CODE))
                .map((scene) => scene.sceneIndex),
            pendingRedo,
            dropped: [...clipItemByScene.values()]
                .filter((item) => item.status === "rejected")
                .map((item) => item.sceneIndex)
                .sort((a, b) => a - b),
            cast,
            narration: narrationDownload
                ? { file: narrationDownload.file, timing: "narration.json" }
                : null,
            scenes,
            failed: [],
            ...(run.provenance?.format || run.provenance?.voice
                ? { provenance: run.provenance }
                : {}),
            ...(run.videoChoice
                ? {
                    videoChoice: {
                        videoModel: run.videoChoice.videoModel,
                        voiceMode: run.videoChoice.voiceMode,
                    },
                }
                : {}),
            ...(clipAudio ? { clipAudio } : {}),
            ...(run.videoChoice?.videoModel === "template-video" && run.heldSong === true
                ? { wholeVoice: true, templateMotion: { enabled: true } } : {}),
            ...(scenes.some((scene) => scene.songCall)
                ? {
                    wholeVoice: true,
                    songCallCut: SONG_CALL_CUT,
                    calls: songCallsOfPull(scenes.map((scene) => ({ index: scene.sceneIndex, clip: scene.clip, songCall: scene.songCall }))),
                }
                : {}),
            ...(run.shots?.frame || run.shots?.pacing ? { shots: run.shots } : {}),
            ...(finished ? { video: finished.file } : {}),
        },
    };
}
function finishedVideoUrl(items) {
    const finals = items.filter((i) => i.itemKind === "final" && i.status === "done" && i.artifact?.type === "video");
    return finals.length === 1 && finals[0].artifact?.type === "video" ? finals[0].artifact.videoUrl || undefined : undefined;
}
export function planCustomerPull(run, items, meta) {
    const downloads = [];
    const take = (file, url) => {
        downloads.push({ file, url });
        return file;
    };
    const scenes = new Map();
    let music = null;
    for (const item of items) {
        if (item.kind === "music") {
            if (music === null && item.url)
                music = take(`music.${extFor(item.url, "audio")}`, item.url);
            continue;
        }
        if (!isPullSceneIndex(item.sceneIndex))
            continue;
        const scene = scenes.get(item.sceneIndex) ?? { index: item.sceneIndex, clip: null, voice: null };
        if (item.url && item.kind === "clip" && scene.clip === null) {
            scene.clip = take(`${scenePrefix(item.sceneIndex)}.${extFor(item.url, "video")}`, item.url);
            const inPoint = songCallInPointOf(item);
            if (inPoint)
                scene.songCall = inPoint;
        }
        if (item.url && item.kind === "voice" && scene.voice === null) {
            scene.voice = take(`${scenePrefix(item.sceneIndex)}.voice.${extFor(item.url, "audio")}`, item.url);
        }
        scenes.set(item.sceneIndex, scene);
    }
    const calls = songCallsOfPull([...scenes.values()]);
    const videoUrl = run.video?.url;
    const video = videoUrl ? take(`video.${extFor(videoUrl, "video")}`, videoUrl) : null;
    return {
        downloads,
        manifest: {
            runId: run.runId,
            pulledAt: meta.pulledAt,
            dashboardUrl: customerRunPage(meta.dashboardUrl, run.runId),
            scenes: [...scenes.values()].sort((a, b) => a.index - b.index),
            music,
            video,
            ...(calls.length ? { calls } : {}),
        },
    };
}
const VALUE_FLAGS = new Set([
    "show",
    "script",
    "conceit",
    "style",
    "direction",
    "voice-path",
    "video-model",
    "voice",
    "frame",
    "pacing",
    "source-record",
    "adaptation-plan",
    "resume-script",
    "requested-seconds",
    "pictures-per-scene",
    "product",
    "product-context",
    "audience",
    "offer",
    "mechanism",
    "elements",
    "voices",
    "input-mode",
    "structure",
    "reference",
    "subject",
    "adapt",
    "template-brief",
    "song-controls",
    "mechanism-plan",
    "authorize-preparation",
    "note",
    "out",
    "file",
    "duration",
    "node",
    "scene",
    "line",
    "set",
    "clear",
    "from",
    "to",
    "master",
    "lyric",
    "rights",
    "request-quote",
    "audition",
    "face",
    "room",
    "move",
    "redo",
    "place",
    "url",
    "ad",
    "mode",
    "closeness",
    "look",
    "title",
    "sheet",
    "persona",
    "opening",
    "openings",
    "item",
    "items",
]);
const FIND_VALUE_FLAGS = new Set(["brand", "limit"]);
const WRITE_VALUE_FLAGS = new Set(["kind", "people-max-usd", "actor", "actor-look", "pick-style", "authority", "authority-as", "authority-level"]);
const START_VALUE_FLAGS = new Set(["max-usd"]);
const SHEET_PEOPLE_VALUE_FLAGS = new Set(["count", "max-usd"]);
const SHEET_SAMPLES_VALUE_FLAGS = new Set(["sounds", "count", "max-usd"]);
const APPROVE_VALUE_FLAGS = new Set(["max-usd"]);
const SHEET_CAST_VALUE_FLAGS = new Set(["max-usd"]);
const SHEET_SET_VALUE_FLAGS = new Set(["people-max-usd"]);
export function parsePositional(args = process.argv.slice(3)) {
    const read = (valueFlags) => {
        const out = [];
        let i = 0;
        while (i < args.length) {
            const arg = args[i];
            if (arg.startsWith("--")) {
                const key = arg.slice(2).split("=", 1)[0] ?? "";
                if (!arg.includes("=") && (VALUE_FLAGS.has(key) || valueFlags.has(key)))
                    i += 2;
                else
                    i++;
                continue;
            }
            out.push(arg);
            i++;
        }
        return out;
    };
    const asFind = read(FIND_VALUE_FLAGS);
    if (asFind[0] === "swipe" && asFind[1] === "find")
        return asFind;
    const asWrite = read(WRITE_VALUE_FLAGS);
    if (asWrite[0] === "swipe" && (asWrite[1] === "write" || asWrite[1] === "new"))
        return asWrite;
    const asStart = read(START_VALUE_FLAGS);
    if (asStart[0] === "swipe" && asStart[1] === "start")
        return asStart;
    const asPeople = read(SHEET_PEOPLE_VALUE_FLAGS);
    if (asPeople[0] === "swipe" && asPeople[1] === "sheet" && (asPeople[2] === "people" || asPeople[2] === "lyric"))
        return asPeople;
    const asSamples = read(SHEET_SAMPLES_VALUE_FLAGS);
    if (asSamples[0] === "swipe" && asSamples[1] === "sheet" && asSamples[2] === "samples")
        return asSamples;
    const asApprove = read(APPROVE_VALUE_FLAGS);
    if (asApprove[0] === "approve")
        return asApprove;
    const asCast = read(SHEET_CAST_VALUE_FLAGS);
    if (asCast[0] === "swipe" && asCast[1] === "sheet" && asCast[2] === "cast")
        return asCast;
    const asSet = read(SHEET_SET_VALUE_FLAGS);
    if (asSet[0] === "swipe" && asSet[1] === "sheet" && asSet[2] === "set")
        return asSet;
    return read(new Set());
}
export function subcommandHelp(words = parsePositional()) {
    const block = helpText.slice(helpText.indexOf("\nUsage:\n") + "\nUsage:\n".length);
    const entries = [];
    for (const line of block.slice(0, block.indexOf("\n\n")).split("\n")) {
        if (line.startsWith("  exodus video "))
            entries.push([line]);
        else if (line.startsWith("    ") && entries.length > 0)
            entries[entries.length - 1].push(line);
    }
    const typed = words.filter((word) => !word.startsWith("-"));
    for (let n = typed.length; n > 0; n--) {
        const said = typed.slice(0, n).join(" ");
        const own = entries.filter(([line]) => {
            const rest = line.slice("  exodus video ".length);
            return rest === said || rest.startsWith(`${said} `);
        });
        if (own.length > 0)
            return ["Usage:", ...own.flat(), "", "exodus video --help shows everything."].join("\n");
    }
    return null;
}
export async function run(_flags, _occurrences) {
    const [sub] = parsePositional();
    if (!sub) {
        console.log(helpText);
        return;
    }
    if (sub === "products")
        return runProductsCommand(process.argv.slice(3), defaultDeps);
    if (sub === "job")
        return runJobCommand(process.argv.slice(3), defaultDeps);
    if (sub === "template")
        return retiredVideoCommand(sub);
    if (sub === "shows")
        return retiredVideoCommand(sub);
    if (sub === "start")
        return retiredVideoCommand(sub);
    if (sub === "swipe")
        return retiredVideoCommand(sub);
    if (sub === "broll")
        return retiredVideoCommand(sub);
    if (sub === "voices")
        return retiredVideoCommand(sub);
    if (sub === "status")
        return retiredVideoCommand(sub);
    if (sub === "checks")
        return retiredVideoCommand(sub);
    if (sub === "review")
        return retiredVideoCommand(sub);
    if (sub === "song")
        return retiredVideoCommand(sub);
    if (sub === "storyboard")
        return retiredVideoCommand(sub);
    if (sub === "wait")
        return retiredVideoCommand(sub);
    if (sub === "picks")
        return retiredVideoCommand(sub);
    if (sub === "map")
        return retiredVideoCommand(sub);
    if (sub === "move")
        return retiredVideoCommand(sub);
    if (sub === "pick")
        return retiredVideoCommand(sub);
    if (sub === "director")
        return retiredVideoCommand(sub);
    if (sub === "quote")
        return retiredVideoCommand(sub);
    if (sub === "approve")
        return retiredVideoCommand(sub);
    if (sub === "flag")
        return retiredVideoCommand(sub);
    if (sub === "retry-frame")
        return retiredVideoCommand(sub);
    if (sub === "retry-clip")
        return retiredVideoCommand(sub);
    if (sub === "keep-going")
        return retiredVideoCommand(sub);
    if (sub === "stop-here")
        return retiredVideoCommand(sub);
    if (sub === "drop-shot")
        return retiredVideoCommand(sub);
    if (sub === "drop-card")
        return retiredVideoCommand(sub);
    if (sub === "drop-item")
        return retiredVideoCommand(sub);
    if (sub === "keep")
        return retiredVideoCommand(sub);
    if (sub === "revoice")
        return retiredVideoCommand(sub);
    if (sub === "pull")
        return retiredVideoCommand(sub);
    if (sub === "upload")
        return retiredVideoCommand(sub);
    console.error(`Unknown subcommand: "${sub}"\n`);
    console.log(helpText);
    process.exit(1);
}
