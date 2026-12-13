import type { FlagOccurrence } from "../lib/args.js";
import { type RunProvenance } from "./workflow.js";
import { type FaceBox } from "../lib/faceBox.js";
import { parsePositional } from "./video-args.js";
export { parsePositional };
import { type AuditionReview } from "../lib/template-audition.js";
import { type ClipFinding, type ClipQc, type FilmCutawayLines, type NodeItem, type RunShots, type SongCallInPoint, type SpeechSummary, type StopCutaways, type StopEndCard, type StopPictureCheck, type VideoRun } from "./workflow-video-read.js";
export { type NodeItem, type VideoRun } from "./workflow-video-read.js";
export type CustomerRunStage = "waiting" | "planning" | "picking" | "drawing" | "filming" | "editing" | "review" | "pilot" | "ready" | "failed" | "cancelled";
export interface CustomerRunScene {
    sceneIndex: number;
    line: string | null;
    imageUrl: string | null;
    frameStatus: "pending" | "drawing" | "ready" | "failed";
    productNote?: string;
    clip?: {
        status?: string;
        speech?: SpeechSummary;
        redoEstimateUsd?: number;
        redoEstimateMaxUsd?: number;
        voiceRetrying?: true;
        voiceRetry?: true;
        voiceHeldToo?: true;
    } | null;
}
export type CustomerHeldScene = {
    sceneIndex: number;
    sentence: string;
    take: boolean;
    unfilmed?: true;
    voice?: true;
    voiceToo?: true;
    voiceLocked?: true;
};
export type CustomerStopReason = {
    kind: "out-of-credits";
} | {
    kind: "openrouter-out-of-credits";
} | {
    kind: "plan-too-big";
} | {
    kind: "plan-rejected";
} | {
    kind: "keys-missing";
    keys: string[];
} | {
    kind: "stop-sentence";
    sentence: string;
};
export interface CustomerRun {
    view: "customer";
    isTerminal: boolean;
    runId: string;
    title: string;
    card: {
        conceit: string;
        style: string;
    } | null;
    mode: "one-shot" | "guided";
    stage: CustomerRunStage;
    templateApproval?: {
        audition?: AuditionReview;
    };
    template?: true;
    awaitingSignOff?: boolean;
    waiting: {
        ahead: number;
        stepsDone: number;
    } | null;
    scenes: CustomerRunScene[] | null;
    video: {
        url: string;
        wordsOff: boolean;
        speech?: SpeechSummary;
        notes?: string[];
        endCard?: {
            state: string;
            line: string;
        };
        cutawayLines?: FilmCutawayLines;
    } | null;
    canRetry: boolean;
    canCutAgain?: boolean;
    cutFailure?: {
        sentence: string;
    };
    stopReason: CustomerStopReason | null;
    detailsPath: string | null;
    cutHolds?: string[];
    cutHeldScenes?: CustomerHeldScene[];
    waitingScenes?: CustomerHeldScene[];
    spend?: {
        spentUsd: number;
        estimateUsd: number | null;
        final: boolean;
        line: string;
        storyboardEstimate?: {
            usd: number;
            sentence: string;
        };
    };
    spendAsk?: {
        sentence: string;
    };
    spendWentOn?: {
        sentence: string;
    };
    spendStopped?: {
        sentence?: string;
    };
    planHold?: {
        atBoard?: boolean;
        beforePictures: boolean;
        notes?: string[];
        acceptFindings?: boolean;
        findings?: CustomerPlanFinding[];
    };
    place?: {
        name: string;
        look: string;
        imageUrl: string | null;
        check?: StopPictureCheck;
    };
    songCalls?: unknown;
    songNotice?: string[];
    face?: {
        label: string;
        imageUrl: string | null;
        check?: StopPictureCheck;
    };
    cutout?: {
        name: string;
        imageUrl: string | null;
        check?: StopPictureCheck;
    };
    productNoPhoto?: {
        name: string;
        line: string;
    };
    extraShots?: {
        shots: Array<{
            n: number;
            label: string;
            word: string;
            layout: "full" | "split";
            usd: number | null;
        }>;
    };
    endCard?: StopEndCard;
    cutaways?: StopCutaways;
    cutawaysUnread?: string;
}
export interface CustomerPlanFinding {
    text: string;
    scenes: number[];
}
export interface CustomerItem {
    sceneIndex: number;
    kind: "clip" | "voice" | "music";
    status: "ready" | "working" | "failed";
    url: string | null;
    speech?: SpeechSummary;
    songCall?: {
        sceneIndex: number;
        fromSec: number;
        seconds: number;
    };
}
export declare const helpText: string;
export interface ManifestTake {
    clip: string | null;
    words: string | null;
    wordsFrom: "clip" | null;
    wordsDescribe: "this-file" | "original-performance" | null;
    approved: boolean;
    durationSec: number | null;
    wordsStatus: "available" | "unavailable";
}
export declare function qcWithoutJudgeWording(qc: ClipQc): ClipQc;
export declare const SONG_CALL_CUT: "fit";
export interface SongCallOfPull {
    scenes: number[];
    clip: string;
    seconds: number;
    orderedSec?: number;
}
export declare function songCallsOfPull(scenes: ReadonlyArray<{
    index: number;
    clip: string | null;
    songCall?: SongCallInPoint;
}>): SongCallOfPull[];
export declare const SONG_CALL_FIT_LINE = "Each clip listed under calls in manifest.json is played whole, sped up or slowed down to last exactly its lines' stretch of the song (its seconds).";
export declare const SONG_CALL_ORDERED_FIT_LINE = "Each clip listed under calls in manifest.json with an orderedSec (the seconds it was ordered at) is played from its start at orderedSec divided by seconds times its filmed speed, so those seconds last exactly its lines' stretch of the song (its seconds): a clip longer than its order loses its end, and a shorter one holds its last frame.";
export declare const SONG_CALL_UNORDERED_FIT_LINE = "A clip listed there with no orderedSec is played whole, sped up or slowed down to last exactly its lines' stretch of the song (its seconds).";
export declare const SONG_CALL_SHARED_LINE = "Some scenes share one clip: each says where its line starts in that clip's stretch (songCall.fromSec) and how long it lasts (songCall.seconds).";
export declare function songCallPullLines(calls: readonly SongCallOfPull[]): string[];
export declare function scenesBeingRedone(run: VideoRun, items: NodeItem[]): number[];
export interface PullDownload {
    file: string;
    url: string;
}
export interface PullTextFile {
    file: string;
    body: string;
}
export interface ManifestScene {
    sceneIndex: number;
    durationSec: number | null;
    clip: string | null;
    words: string | null;
    wordsFrom: "clip" | "voice" | null;
    wordsDescribe: "original-performance" | "this-file" | null;
    voice: string | null;
    keyframe: string | null;
    qc: ClipQc | null;
    revoiced: boolean | null;
    speechTrimmed: boolean | null;
    rawStorageId: string | null;
    voiceMode: "voice-first" | null;
    voiceFirstBlockedBy: string[] | null;
    voicePitchHz: number | null;
    voicePitchMethod: string | null;
    voiceLock?: unknown;
    songCall?: SongCallInPoint;
    availableTakes?: ManifestTake[];
    faceBox?: FaceBox;
    clipStatus: string;
    error: string | null;
    flagged: boolean;
    findings: ClipFinding[];
    templateAudioSourceReservation?: ClipFinding;
    speech?: SpeechSummary;
    keyframeFindings: ClipFinding[] | null;
}
export interface PullFailure {
    file: string;
    url: string;
    error: string;
}
export interface ManifestCastRef {
    characterId: string | null;
    name: string | null;
    file: string | null;
    status: string;
    error: string | null;
    voiceId: string | null;
    voiceLabel: string | null;
    voiceDescription: string | null;
    views?: ManifestCastView[];
}
export interface ManifestCastView {
    view: string;
    file: string | null;
}
export type MusicBedState = "on" | "off" | "unknown";
export declare const MUSIC_HEARD_CODE = "music-heard";
export interface ManifestFilledPlate {
    file: string | null;
    holds: string[];
    lid?: "closed";
}
export interface VideoManifest {
    runId: string;
    pulledAt: string;
    dashboardUrl: string;
    storyboard: string | null;
    reference: string | null;
    productSheet: string | null;
    setPlate: string | null;
    filledPlates: ManifestFilledPlate[];
    music: string | null;
    musicBed: MusicBedState;
    musicHeardScenes: number[];
    pendingRedo: number[];
    dropped: number[];
    cast: ManifestCastRef[];
    narration: {
        file: string;
        timing: string;
    } | null;
    scenes: ManifestScene[];
    failed: PullFailure[];
    provenance?: RunProvenance;
    videoChoice?: {
        videoModel: string;
        voiceMode: string;
    };
    clipAudio?: "keep" | "discard";
    roomTone?: boolean;
    wholeVoice?: true;
    songCallCut?: typeof SONG_CALL_CUT;
    calls?: SongCallOfPull[];
    templateMotion?: {
        enabled: true;
    };
    shots?: RunShots;
    lineage?: {
        file: string | null;
        reason?: string;
    };
    video?: string | null;
}
export declare const CAST_LEDGER_BASE: number;
export declare const CAST_VIEW_LEDGER_BASE: number;
export declare function musicBedState(run: VideoRun): MusicBedState;
export interface PullPlan {
    downloads: PullDownload[];
    texts: PullTextFile[];
    manifest: VideoManifest;
}
export declare function extensionFromUrl(url: string): string | undefined;
export declare function planPull(run: VideoRun, items: NodeItem[], opts: {
    pulledAt: string;
    dashboardUrl: string;
    piecesOnly?: true;
}): PullPlan;
export interface CustomerManifest {
    runId: string;
    pulledAt: string;
    dashboardUrl: string;
    scenes: Array<{
        index: number;
        clip: string | null;
        voice: string | null;
        songCall?: SongCallInPoint;
    }>;
    music: string | null;
    video: string | null;
    calls?: SongCallOfPull[];
}
export declare function planCustomerPull(run: CustomerRun, items: CustomerItem[], meta: {
    pulledAt: string;
    dashboardUrl: string;
}): {
    downloads: PullDownload[];
    manifest: CustomerManifest;
};
export declare function subcommandHelp(words?: readonly string[]): string | null;
export declare function run(_flags: Record<string, string | boolean>, _occurrences: FlagOccurrence[]): Promise<void>;
