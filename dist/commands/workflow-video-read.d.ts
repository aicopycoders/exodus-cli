import { type TemplateAudition } from "../lib/template-audition.js";
import { type RunProvenance, type WorkflowRun } from "./workflow.js";
import { type FaceBox } from "../lib/faceBox.js";
import { type VideoDeps } from "./video-job-deps.js";
export type SpeechSummary = {
    status: "verbatim" | "accepted-with-speech-issue" | "speech-issue" | "unverified";
    issues: {
        sceneIndex?: number;
        policy: "exact-script";
        operation: "insert" | "delete";
        expected: {
            startWord: number;
            endWord: number;
            text: string;
        };
        heard: {
            startWord: number;
            endWord: number;
            text: string;
            startSec?: number;
            endSec?: number;
        };
        repeated?: boolean;
    }[];
};
export type StopEndCard = {
    state: "ready";
    imageUrl?: string | null;
    drawn?: boolean;
    layout: string;
    words: ReadonlyArray<{
        label: string;
        words: string;
    }>;
    check: {
        state: string;
        labelWords?: string;
    };
    note: string;
    simpleNote?: string;
} | {
    state: "none";
    reason: string;
    note: string;
} | {
    state: "dropped";
    note: string;
};
export declare function endCardLines(card: StopEndCard | undefined, id: string, page: string, opts?: {
    check?: boolean;
}): string[];
export declare const SONG_CALL_NEW_VIDEO = "A new video makes the whole ad again, at its own price, shown before you start.";
export declare const SONG_CALL_NO_SCENE_PICTURES = "This video is filmed from the pictures of its people and places, one clip for every one to three sung lines, so no picture of a scene was drawn.";
export declare const SONG_CALL_NO_ONE_SCENE = "One scene's clip or picture can't be made again on its own. A new video makes the whole ad again, at its own price, shown before you start.";
export declare function songCallsProblem(songCalls: unknown): boolean;
export declare function songCallStopLines(songCalls: unknown, page?: string): string[];
export interface StopPictureCheck {
    state?: string;
    line: string | null;
}
export interface StopPictures {
    face?: {
        imageUrl: string | null;
        check?: StopPictureCheck;
    };
    place?: {
        imageUrl: string | null;
        check?: StopPictureCheck;
    };
    cutout?: {
        imageUrl: string | null;
        check?: StopPictureCheck;
    };
}
export interface StopPictureLine {
    noun: string;
    drawn: boolean;
    line: string;
    check?: string;
}
export declare function stopPictureText(pictures: readonly StopPictureLine[]): string[];
export declare function stopPictureLines(pictures: StopPictures, page: string): StopPictureLine[];
export declare function listedWords(words: readonly string[]): string;
export interface StopCutaways {
    title: string;
    note: string;
    code: string;
    rows: ReadonlyArray<{
        n: number;
        key: string;
        label: string;
        words: readonly string[];
        lineId: string;
        word: string;
        maker: string;
        layout?: string;
        layoutLabel?: string;
        layoutNote?: string;
        arrow: boolean;
        price: string;
        dropped: boolean;
        burst?: string;
        line: string;
    }>;
    totalLine?: string | null;
    left: ReadonlyArray<{
        sentence: string;
    }>;
}
export declare function cutawayLines(list: StopCutaways | undefined, id: string, opts?: {
    readonly approve?: string;
}): string[];
export declare function cutawayUnreadLines(read: {
    readonly cutaways?: StopCutaways;
    readonly cutawaysUnread?: string;
}): string[];
export interface FilmCutawayLines {
    readonly heading?: string;
    readonly lines: readonly string[];
}
export declare function withItemsCode(line: string, id: string, list: StopCutaways | undefined): string;
export declare function customerRunPage(dashboardUrl: string, runId: string): string;
export declare function finalApproveLines(template: boolean): string[];
export declare const ITEMS_PATH = "/api/v2/workflow/items";
export interface ClipWord {
    w: string;
    s: number;
    e: number;
    lineId?: string;
}
export interface StoredTake {
    storageId: string;
    videoUrl?: string;
    durationSec?: number;
    words?: ClipWord[];
    wordsStatus: "available" | "unavailable";
    wordsDescribe: "this-file" | "original-performance";
    approved: boolean;
}
export type ClipQcTakeNeighbours = {
    state: "not-applicable";
} | {
    state: "not-attached";
} | {
    state: "none-accepted";
} | {
    state: "attached";
    scenes: number[];
};
export interface ClipQcTake {
    kind: "take" | "soft-retry";
    failCodes: string[];
    warnCodes: string[];
    neighbours: ClipQcTakeNeighbours;
    judgeWording?: {
        code: string;
        wording: string;
    }[];
    heardText?: string;
}
export interface ClipQc {
    verdict: "pass" | "fail";
    attempts: number;
    neighbours?: number[];
    takes?: ClipQcTake[];
}
export interface ClipFinding {
    check: string;
    code: string;
    severity: "fail" | "warn";
    detail: string;
    judgeDetail?: string;
    judgeSeverity?: "fail" | "warn";
    speechIssue?: SpeechSummary["issues"][number];
}
export interface ReplannedIdea {
    framePrompt?: string;
    videoPrompt?: string;
    imageUrl: string;
}
export type ArtifactSubset = {
    type: "storyboard";
    storyboard?: unknown;
    storyboardJson?: string;
} | {
    type: "frames";
    frames?: Array<{
        sceneIndex: number;
        imageUrl?: string;
    }>;
} | {
    type: "image";
    imageUrl?: string;
    storageId?: string;
    anchor?: "set-plate" | "product-sheet" | "filled-plate" | "product-plate" | "layout-plate" | "animal-plate";
    holds?: string[];
    lid?: "closed";
    camera?: string;
    view?: "side" | "back" | "three-quarter";
} | {
    type: "video";
    sceneIndex?: number;
    videoUrl?: string;
    durationSec?: number;
    words?: ClipWord[];
    qc?: ClipQc;
    final?: boolean;
    autoCut?: boolean;
    revoiced?: boolean;
    speechTrimmed?: boolean;
    tailTrimmed?: boolean;
    rawStorageId?: string;
    voiceMode?: "voice-first";
    voiceFirstBlockedBy?: string[];
    voicePitchHz?: number;
    voicePitchMethod?: string;
    replannedIdea?: ReplannedIdea;
    voiceLock?: unknown;
    songCall?: SongCallInPoint;
    availableTakes?: StoredTake[];
    faceBox?: FaceBox;
} | {
    type: "audio";
    sceneIndex?: number;
    audioUrl?: string;
    durationSec?: number;
    words?: ClipWord[];
    narration?: {
        takeHash: string;
        voiceId?: string;
        modelId?: string;
        speed?: number;
        alignment?: "elevenlabs-timestamps";
        cuts?: Array<{
            sceneIndex: number;
            startSec: number;
            durationSec: number;
            takeHash: string;
        }>;
    };
} | {
    type: "text" | "primer" | "session" | "document";
};
export interface PlanFailureRecord {
    kind: string;
    partsTotal?: number;
    acceptedParts?: number;
    acceptedScenes?: number;
    failedPart?: number;
    reasons?: string[];
    lines: string[];
}
export interface VideoRunNode {
    nodeId: string;
    kind: string;
    status: "idle" | "running" | "done" | "failed" | "skipped" | "out-of-scope";
    error?: string;
    warning?: string;
    planFailure?: PlanFailureRecord;
    memberStop?: MemberStopMark;
    hasRejectedDraft?: boolean;
    outputs?: ArtifactSubset[];
    missingScenes?: MissingScene[];
    autoRedoScenes?: number[];
    autoRedoReasons?: AutoRedoReason[];
}
export interface MemberStopMark {
    sentence: string;
    retry: boolean;
}
export interface AutoRedoReason {
    sceneIndex: number;
    reason: string;
}
export interface MissingScene {
    sceneIndex: number;
    pictureRefused: boolean;
}
export type BuilderPauseReason = "taste" | "repair" | "slots" | "call" | "checkpoint";
export interface PullCastLockMember {
    characterId: string;
    name: string;
    look?: string;
    identityRefs?: Array<{
        storageId?: string;
        imageUrl?: string;
        view?: string;
    }>;
}
export interface PullCastLock {
    mintedAt: number;
    styleSlug?: string;
    cast: PullCastLockMember[];
}
export interface SongPartStop {
    scenes: number[];
    firstSec: number;
    untilSec?: number;
    rest: {
        aboutUsd: number;
        mostUsd: number;
    } | null;
    previewUrl?: string;
    previewReady?: true;
    previewFailed?: true;
    spentUsd?: number;
    previewStale?: true;
}
export interface VideoRun {
    _id: string;
    launchDoor?: "template";
    status: string;
    isTerminal: boolean;
    error?: string;
    costUsd?: number;
    costScope?: "soFar" | "final";
    estimateUsd?: number;
    spendAsk?: {
        sentence: string;
    };
    spendWentOn?: {
        sentence: string;
    };
    spendStopped?: {
        at: number;
        sentence?: string;
    };
    pauseReason?: BuilderPauseReason | "pilot";
    pausedNodeId?: string;
    pilot?: {
        sceneIndexes?: number[];
        approvedAt?: number;
    };
    songPartStop?: SongPartStop;
    songCalls?: object;
    requestQuotePending?: boolean;
    templateAudition?: TemplateAudition;
    sourceEditMap?: true;
    blockingMap?: true;
    nodes: VideoRunNode[];
    pauseAhead?: WorkflowRun["pauseAhead"];
    endCardAsked?: true;
    endCard?: StopEndCard;
    endCardAfter?: {
        state: string;
        line: string;
    };
    cutaways?: StopCutaways;
    cutawaysUnread?: string;
    cutawayLines?: FilmCutawayLines;
    castLock?: PullCastLock | null;
    provenance?: RunProvenance;
    musicBed?: boolean;
    sheetMusic?: SheetMusicState;
    videoChoice?: RunVideoChoice;
    songAsVoice?: true;
    heldSong?: true;
    songMissing?: true;
    roomTone?: boolean;
    shots?: RunShots;
    storyboardAutoApproval?: {
        outcome: "approved" | "held";
        at: number;
        reason?: string;
    };
    workflowId?: string;
    cutHeldScenes?: number[];
    appCut?: "making" | "needs-person";
    storyboardAutoApprove?: boolean;
    moduleKey?: string;
    cutFailure?: {
        sentence: string;
    };
    cutCheck?: string[];
    moduleOwned?: boolean;
    director?: RunDirector;
}
export interface RunDirector {
    on: boolean;
    runSetting: boolean | null;
    workspaceOn: boolean;
    status: "reviewing" | "waiting" | "done" | "stopped" | null;
    redosUsed: number;
    redoCap: number;
    spendUsd: number;
    spendCapUsd: number;
    log: {
        at: number;
        phase: "storyboard" | "final-watch";
        text: string;
    }[];
}
export declare function asVideoRun(data: unknown): VideoRun;
export interface NodeItem {
    nodeId: string;
    sceneIndex: number;
    itemKind: string;
    status: string;
    error?: string;
    attempt?: number;
    flagged?: boolean;
    acceptedAsIs?: {
        at: number;
    };
    findings?: ClipFinding[];
    speech?: SpeechSummary;
    staleClaim?: boolean;
    lastRedo?: {
        take: number;
        outcome: string;
        label: string;
        reason?: string;
        voiceFirstBlockedBy?: string[];
        displacedHistory?: {
            title: string;
            lines: string[];
        };
    };
    artifact?: ArtifactSubset;
}
export type RunStop = {
    at: "running";
    stage: string;
    autoRedoScenes?: number[];
    autoRedoReasons?: AutoRedoReason[];
} | {
    at: "storyboard-gate";
    nodeId?: string;
    framesNodeId?: string;
    showAd?: true;
    heldReason?: string;
    blockingMap?: true;
    noPictureBeforeApproval?: true;
    place?: {
        imageUrl: string | null;
        check?: {
            line: string;
        };
    };
    songCalls?: unknown;
    face?: {
        imageUrl: string | null;
        check?: {
            line: string;
        };
    };
    cutout?: {
        imageUrl: string | null;
        check?: {
            line: string;
        };
    };
    endCard?: StopEndCard;
    cutaways?: StopCutaways;
    cutawaysUnread?: string;
} | {
    at: "final-watch";
    missingScenes?: MissingScene[];
    framesNodeId?: string;
    heldScenes?: number[];
    heldTakes?: HeldTake[];
    redoFaultScenes?: number[];
    cutFailure?: string;
    appMakesCut?: true;
    appCutOnRun?: true;
    appOutdatesCut?: true;
    redoingScenes?: number[];
    fromTemplate?: true;
    songCalls?: true;
} | {
    at: "pilot";
    nodeId?: string;
    sceneIndexes: number[];
    silentScenes?: number[];
    checks?: PilotCheck[];
    songPart?: SongPartStop;
    songCalls?: true;
} | {
    at: "request-quote";
} | {
    at: "audition";
    audition: NonNullable<VideoRun["templateAudition"]>;
} | {
    at: "picks";
    nodeId: string;
} | {
    at: "paused";
    nodeId?: string;
    reason?: string;
} | {
    at: "failed";
    error?: string;
    repair?: true;
    nodeId?: string;
    step?: string;
    workerStopped?: true;
    memberStop?: MemberStopMark;
} | {
    at: "finished";
    status: string;
};
export type ResolvedStop = Exclude<RunStop, {
    at: "final-watch";
}> | (Extract<RunStop, {
    at: "final-watch";
}> & {
    cutAttached: boolean | null;
});
export interface PilotCheck {
    sceneIndex: number;
    clip: "made" | "failed" | "making";
    error?: string;
    words?: string;
    failed: string[];
    skipped: string[];
}
export declare function pilotCheck(sceneIndex: number, row: NodeItem | undefined, hasLine?: boolean): PilotCheck;
export declare function classifyRun(run: VideoRun): RunStop;
export declare function hasAttachedCut(items: NodeItem[]): boolean;
export interface HeldTake {
    sceneIndex: number;
    sentence: string;
}
export declare function heldTakesOf(scenes: readonly number[] | undefined, items: readonly NodeItem[] | null | undefined): HeldTake[];
export declare function flaggedHeldTakesOf(items: readonly NodeItem[] | null | undefined): HeldTake[];
export declare function resolveStop(stop: RunStop, cutAttached: boolean | null, items?: NodeItem[] | null): ResolvedStop;
export declare const ONE_TAKE_PICTURE_CHECK_CODE = "one-take-picture-check";
export declare const ONE_TAKE_PICTURE_REDRAWN_WORDS = "Drawn twice";
export declare function appCutOutdates(run: Pick<VideoRun, "appCut" | "moduleKey">): boolean;
export declare function hasAppCut(items: readonly NodeItem[]): boolean;
export declare function appIsCutting(stop: ResolvedStop): boolean;
export declare function resolveStopAtPark(stop: RunStop, runId: string, deps: Pick<VideoDeps, "get">): Promise<ResolvedStop>;
export declare function stageWord(stage: string): string;
export declare function stepName(kind: string | undefined): string;
export declare function isShowAd(run: Pick<VideoRun, "moduleOwned">): boolean;
export declare function reviewUrl(dashboardUrl: string, run: Pick<VideoRun, "_id" | "workflowId">): string;
export declare const SONG_PART_NOT_NOW = "Not now: nothing more is made or paid until you say yes. The song, the look and characters, the pictures and the first part's clips are paid.";
export declare const SONG_PART_LATER = "You can make the rest later from this video at the price it shows then, or start a new video, which pays again from the start.";
export declare const SONG_CALL_FIRST_PART_NOT_MADE = "A clip of this video's first part was not made, and a clip of this video can't be filmed again on its own, so the rest will not be filmed. A new video makes the whole ad again, at its own price, shown before you start.";
export declare function stopLines(stop: ResolvedStop, runId: string, runUrl: string, videoPage: string): string[];
export interface RunVideoChoice {
    videoModel: string;
    videoModelLabel: string;
    voiceMode: string;
    voiceModeLabel: string;
}
export interface RunShots {
    frame?: string;
    pacing?: string;
}
export declare function isPullSceneIndex(sceneIndex: number): boolean;
export declare function scenePrefix(sceneIndex: number): string;
export interface SongCallInPoint {
    sceneIndex: number;
    fromSec: number;
    seconds: number;
    orderedSec?: number;
}
export declare function withoutLinks(text: string): string;
export type VoiceMap = Record<string, string | {
    voiceId: string;
    label?: string;
} | null>;
export interface SheetMusicState {
    row: "off" | "on";
    inAppCut?: boolean;
}
