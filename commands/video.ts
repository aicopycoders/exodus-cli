/**
 * `exodus video`. `job` is the new video engine (video-job.ts). Each old command prints one line that names its
 * new command and exits 1, for one release (video-retired.ts, COP-590). The rest is the old pull's plan of a pulled
 * folder (planPull, planCustomerPull), which only the first-cut tests still use to build one; the pull, the upload
 * and the worker that called them went in COP-608.
 */
import type { FlagOccurrence } from "../lib/args.js";
import { type RunProvenance } from "./workflow.js";
import { HELPER_LEDGER_BASE, SET_OPTION_LEDGER_BASE } from "../lib/helperLedgerBase.js";
import { faceBoxOf, type FaceBox } from "../lib/faceBox.js";
import { JOB_USAGE, runJobCommand } from "./video-job.js";
import { PRODUCTS_USAGE, runProductsCommand } from "./video-products.js";
import { retiredVideoCommand } from "./video-retired.js";
import { type AuditionReview } from "../lib/template-audition.js";
import { defaultDeps } from "./video-job-deps.js";
import {
  type ArtifactSubset,
  type ClipFinding,
  type ClipQc,
  type ClipWord,
  type FilmCutawayLines,
  type NodeItem,
  type PullCastLockMember,
  type ReplannedIdea,
  type RunShots,
  type SongCallInPoint,
  type SpeechSummary,
  type StopCutaways,
  type StopEndCard,
  type StopPictureCheck,
  type StoredTake,
  type VideoRun,
  appCutOutdates,
  customerRunPage,
  hasAttachedCut,
  isPullSceneIndex,
  reviewUrl,
  scenePrefix,
} from "./workflow-video-read.js";

// The first-cut tests import these names from this file.
export { type NodeItem, type VideoRun } from "./workflow-video-read.js";

export type CustomerRunStage =
  | "waiting"
  | "planning"
  | "picking"
  | "drawing"
  | "filming"
  | "editing"
  | "review"
  // Stop 4: the pilot clip is made and the run waits before the other clips.
  | "pilot"
  | "ready"
  | "failed"
  | "cancelled";


export interface CustomerRunScene {
  sceneIndex: number;
  line: string | null;
  imageUrl: string | null;
  frameStatus: "pending" | "drawing" | "ready" | "failed";
  productNote?: string;
  /** #4761: `redoEstimateUsd` to `redoEstimateMaxUsd` is the price the video's page shows on its Try again. */
  clip?: {
    status?: string;
    speech?: SpeechSummary;
    redoEstimateUsd?: number;
    redoEstimateMaxUsd?: number;
    /** #4954: the scene's voice change is being tried again on the clip it has; nothing is filmed. */
    voiceRetrying?: true;
    /** #4755: held only for its voice change, so `exodus video revoice` can try it again. Sent while the video films. */
    voiceRetry?: true;
    /** #4963: held for its voice change and another fault, so changing its voice again can't finish it. */
    voiceHeldToo?: true;
  } | null;
}


/** COP-277, #4733: one scene the cut waits on, in the server's sentence. */
/** #4755: `voice`, held only for its voice change, which `exodus video revoice` tries again without filming. */
/** `voiceLocked`, and on a kind that locks every voice, so it can't be kept as it is. `voiceToo` (#4955): held for its
 * voice change and another fault, so its Try again films a new take, which changes its voice too. */
export type CustomerHeldScene = {
  sceneIndex: number;
  sentence: string;
  take: boolean;
  unfilmed?: true;
  voice?: true;
  voiceToo?: true;
  voiceLocked?: true;
};


export type CustomerStopReason =
  | { kind: "out-of-credits" }
  | { kind: "openrouter-out-of-credits" }
  | { kind: "plan-too-big" }
  | { kind: "plan-rejected" }
  | { kind: "keys-missing"; keys: string[] }
  /** #4488: the step's own sentence, shown as it is. Absent from older servers. */
  | { kind: "stop-sentence"; sentence: string };


export interface CustomerRun {
  view: "customer";
  isTerminal: boolean;
  runId: string;
  title: string;
  card: { conceit: string; style: string } | null;
  mode: "one-shot" | "guided";
  stage: CustomerRunStage;
  templateApproval?: { audition?: AuditionReview };
  /** Door 2: present (true) only on a run from a template (convex customerRunView.ts). Absent from older servers. */
  template?: true;
  /** #3299: a Guided video's cut is ready and waits for `exodus video approve`. Absent from older servers. */
  awaitingSignOff?: boolean;
  waiting: { ahead: number; stepsDone: number } | null;
  scenes: CustomerRunScene[] | null;
  /** COP-300: `notes` are the cut's check against its own sound, in the server's sentences. Absent from older servers. */
  /**
   * COP-393: `endCard`, one line about the end card the run's lock asked for (in the film, the simple card and why, or
   * left out and why). Absent when the lock asked for none, and from older servers.
   * B-roll, inserts and overlays: `cutawayLines`, the film record's lines of the run's plan (convex customerRunView.ts).
   * Absent on a run that froze no plan, and from older servers.
   */
  video: {
    url: string;
    wordsOff: boolean;
    speech?: SpeechSummary;
    notes?: string[];
    endCard?: { state: string; line: string };
    cutawayLines?: FilmCutawayLines;
  } | null;
  canRetry: boolean;
  /** #3366: the app's cut failed with every clip done, so the video's page can cut the same clips again, free. */
  canCutAgain?: boolean;
  /** #4573: why the app's cut was refused, in the member's words; only beside Cut again. Absent from older servers. */
  cutFailure?: { sentence: string };
  stopReason: CustomerStopReason | null;
  detailsPath: string | null;
  /**
   * #4257: the scenes the final cut waits on, one sentence each. The server
   * sends such a run as "failed", since an older CLI waits through "editing".
   * Absent from older servers.
   */
  cutHolds?: string[];
  /**
   * COP-277: the same held scenes with their numbers, and whether each is a One-take take held for its words (kept
   * with `exodus video keep`, never made again on its own). Absent from older servers.
   */
  /** #4733: `unfilmed`, a scene the member's stop at the estimate left with no clip. Absent from older servers. */
  cutHeldScenes?: CustomerHeldScene[];
  /**
   * #4761: the scenes waiting on the member's keep or Try again right now, whatever else the run is doing (another
   * scene filming, the cut being made again, a cut waiting to be finished). Absent when none is, and from older servers.
   */
  waitingScenes?: CustomerHeldScene[];
  /** #4582: what the run has spent (the server's own figure, "so far" while it works) beside its estimate. */
  /** #4811: `storyboardEstimate`, at the storyboard stop, the storyboard's own estimate when it differs. Absent from older servers. */
  spend?: { spentUsd: number; estimateUsd: number | null; final: boolean; line: string; storyboardEstimate?: { usd: number; sentence: string } };
  /** #4582: the video reached its estimate and waits on the member's answer, in the server's sentence. */
  spendAsk?: { sentence: string };
  /** #4582: the member's last keep going. */
  spendWentOn?: { sentence: string };
  /** #4582: the member said stop here. */
  spendStopped?: { sentence?: string };
  /**
   * COP-218/COP-337: the run waits at its storyboard; `beforePictures` when a pictures step follows it. #4825:
   * `acceptFindings` when the check before pictures stopped it there, with the server's `notes` and what it found
   * (`findings`), which approving accepts. Absent from older servers.
   */
  planHold?: { atBoard?: boolean; beforePictures: boolean; notes?: string[]; acceptFindings?: boolean; findings?: CustomerPlanFinding[] };
  /**
   * COP-351: at that stop, the place its board drew, or tried to draw, before it: its name and look, and its picture's
   * address, null when none came out. Absent when the board drew none, and from older servers. COP-380 (C6): `check`,
   * how the check of its picture ended and the server's line about it (null when there is nothing to say), printed as
   * the server words it. Absent when it was not checked, and from older servers.
   */
  place?: { name: string; look: string; imageUrl: string | null; check?: StopPictureCheck };
  /**
   * COP-273 P7 stage 4: on a sung run filmed in calls (convex/videoRunView.ts customerRunViewOf, songCallsOfRunView), its
   * calls and the pictures each is filmed from, or the stop's own sentence. Absent on every other run.
   */
  songCalls?: unknown;
  /**
   * COP-273 P7 stage 4 fix (M2): the song step's notice in the server's own short sentences (convex/lib/video/songNotice.ts):
   * the lines the song's kept take missed, and a song that came out as another kind of music. Absent otherwise.
   */
  songNotice?: string[];
  /**
   * COP-380: at that stop, the face photo its board drew, or tried to draw, with the place (none when a person was
   * picked on the sheet), and the product cut-out (none when the product has no photo): each one's address, null when
   * none came out. Absent when the board drew none, and from older servers. COP-380 (C6): each with its `check`, as the
   * place's.
   */
  face?: { label: string; imageUrl: string | null; check?: StopPictureCheck };
  cutout?: { name: string; imageUrl: string | null; check?: StopPictureCheck };
  /**
   * COP-388 (fix 2): at that stop, a product with no photo: its name and the server's line that the takes show a plain
   * pack, printed as the server words it. Absent otherwise, and from older servers.
   */
  productNoPhoto?: { name: string; line: string };
  /**
   * COP-384: at that stop, the extra shots its board planned, each not dropped, by number, name, word, layout and price
   * (null with none). Absent when it planned none, and from older servers.
   */
  extraShots?: { shots: Array<{ n: number; label: string; word: string; layout: "full" | "split"; usd: number | null }> };
  /**
   * COP-393: at that stop, the end card the run's lock asked for, as its board drew it (its picture's address, never
   * printed), or why none was drawn, or that it was dropped. Absent when the lock asks for no card, and from older servers.
   */
  endCard?: StopEndCard;
  /** B-roll, inserts and overlays: at that stop, the plan's list and its code. Absent otherwise, and from older servers. */
  cutaways?: StopCutaways;
  /** In place of `cutaways`: the one sentence of a plan that cannot be read. */
  cutawaysUnread?: string;
}


/** #4825: one thing the check before pictures found, in the server's sentence, with the scenes it names. */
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
  /** COP-273 P4f: a ready clip that is one video call of one to three sung lines: where its lines start in the call's stretch (s). */
  songCall?: { sceneIndex: number; fromSec: number; seconds: number };
}

export const helpText = `
exodus video — make a video ad with the new video engine (admins)

Usage:
${PRODUCTS_USAGE}
${JOB_USAGE}

The old video commands were removed with the old video engine. For one release
each one prints the exodus video job command that does its work now.
`.trim();


/** A stored take as the pulled folder holds it: local files, never URLs. A
 *  take whose clip or words did not land has them null, so no cut picks it. */
export interface ManifestTake {
  clip: string | null;
  words: string | null;
  wordsFrom: "clip" | null;
  wordsDescribe: "this-file" | "original-performance" | null;
  approved: boolean;
  durationSec: number | null;
  wordsStatus: "available" | "unavailable";
}


/** A finding without the admin-only checker fields (#1784). */
function withoutJudgeFields({ judgeDetail: _d, judgeSeverity: _s, ...rest }: ClipFinding): ClipFinding {
  return rest;
}


/** #1716: a clip's QC stamp with the checker's words (and, #2520, what the
 *  transcript heard) out of its take history.
 *  Applied to the pull manifest under the SAME rule as `withoutJudgeFields` —
 *  unconditionally, because the checker's words are never written into a pulled
 *  file whoever is pulling. */
export function qcWithoutJudgeWording(qc: ClipQc): ClipQc {
  if (!qc.takes) return qc;
  return {
    ...qc,
    takes: qc.takes.map(({ judgeWording: _w, heardText: _h, ...rest }) => rest),
  };
}

/**
 * COP-273 P4f cut: a run that filmed one video call for one to three sung lines is cut with each call's WHOLE clip
 * sped up or slowed down to last exactly its stretch of the song laid whole (first-cut.mjs songCallFit). The pull's
 * manifest says so with this marker, the same as first-cut.mjs SONG_CALL_CUT, and lists each call (`calls`).
 */
export const SONG_CALL_CUT = "fit" as const;


/** One video call of a pulled run: its scenes, its one clip's file (its first scene's) and its stretch of the song (s). */
export interface SongCallOfPull {
  scenes: number[];
  clip: string;
  seconds: number;
  /** P4f cut fix 3: the seconds its clip was ordered at, when its first scene's row says them; the cut fits from them. */
  orderedSec?: number;
}


/** Each video call of a pulled run, in scene order; none on a run that filmed one clip a scene. */
export function songCallsOfPull(scenes: ReadonlyArray<{ index: number; clip: string | null; songCall?: SongCallInPoint }>): SongCallOfPull[] {
  const calls = new Map<number, { scenes: number[]; clip: string | null; seconds: number; orderedSec?: number }>();
  for (const scene of [...scenes].sort((a, b) => a.index - b.index)) {
    if (!scene.songCall) continue;
    const call = calls.get(scene.songCall.sceneIndex) ?? { scenes: [], clip: null, seconds: 0 };
    // Fix round 3: the order the cut reads, its first scene's (first-cut.mjs reads the same scene's).
    if (call.scenes.length === 0 && scene.songCall.orderedSec !== undefined) call.orderedSec = scene.songCall.orderedSec;
    call.scenes.push(scene.index);
    call.clip ??= scene.clip;
    call.seconds += scene.songCall.seconds;
    calls.set(scene.songCall.sceneIndex, call);
  }
  return [...calls.values()].flatMap((c) => (c.clip
    ? [{ scenes: c.scenes, clip: c.clip, seconds: Math.round(c.seconds * 1000) / 1000, ...(c.orderedSec !== undefined ? { orderedSec: c.orderedSec } : {}) }]
    : []));
}


/** P4f cut: the pull of a call run says how its clips are cut (a clip with no ordered seconds: every row before fix round 4). */
export const SONG_CALL_FIT_LINE =
  "Each clip listed under calls in manifest.json is played whole, sped up or slowed down to last exactly its lines' stretch of the song (its seconds).";

/**
 * P4f cut fix 3 (review R1): a clip whose call says the seconds it was ordered at is fitted from them (first-cut.mjs
 * fitSongCalls), so a longer clip loses its end and a shorter one holds its last frame.
 */
export const SONG_CALL_ORDERED_FIT_LINE =
  "Each clip listed under calls in manifest.json with an orderedSec (the seconds it was ordered at) is played from its start at orderedSec divided by seconds times its filmed speed, so those seconds last exactly its lines' stretch of the song (its seconds): a clip longer than its order loses its end, and a shorter one holds its last frame.";

/** P4f cut fix 3: said beside SONG_CALL_ORDERED_FIT_LINE only when some calls say no ordered seconds. */
export const SONG_CALL_UNORDERED_FIT_LINE =
  "A clip listed there with no orderedSec is played whole, sped up or slowed down to last exactly its lines' stretch of the song (its seconds).";

/** P4f cut (review B-b S3): said only when some scenes share a clip. A call's scene holds one line (songCalls.ts songCallLinesOf). */
export const SONG_CALL_SHARED_LINE =
  "Some scenes share one clip: each says where its line starts in that clip's stretch (songCall.fromSec) and how long it lasts (songCall.seconds).";


/** The pull's lines for a run's calls: none for a run that filmed one clip a scene. */
export function songCallPullLines(calls: readonly SongCallOfPull[]): string[] {
  if (calls.length === 0) return [];
  const ordered = calls.filter((call) => call.orderedSec !== undefined).length;
  const fit = ordered === 0
    ? [SONG_CALL_FIT_LINE]
    : [SONG_CALL_ORDERED_FIT_LINE, ...(ordered < calls.length ? [SONG_CALL_UNORDERED_FIT_LINE] : [])];
  return [...fit, ...(calls.some((call) => call.scenes.length > 1) ? [SONG_CALL_SHARED_LINE] : [])];
}

/**
 * #2608: the scenes whose clip is about to be replaced: the app's automatic
 * word redo (the run's `autoRedoScenes`, #2616) and a running redo someone
 * asked for. A redo claim moves `attempt` past 1; a first render left "running"
 * by a lost ledger write is not a redo (#1893). A dead worker's row is not a
 * redo in flight (#1870), or it would hold `wait` open for good.
 */
export function scenesBeingRedone(run: VideoRun, items: NodeItem[]): number[] {
  const scenes = new Set(
    run.nodes.filter((n) => n.kind === "video").flatMap((n) => n.autoRedoScenes ?? []),
  );
  for (const i of items) {
    if (
      i.itemKind === "clip" &&
      i.status === "running" &&
      (i.attempt ?? 1) > 1 &&
      i.staleClaim !== true
    ) {
      scenes.add(i.sceneIndex);
    }
  }
  return [...scenes].sort((a, b) => a - b);
}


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
  /** Which media the timings in `words` are relative to: the clip's own sound,
   *  or the scene's voice track. Null when no word times were delivered. */
  wordsFrom: "clip" | "voice" | null;
  /** #1848: what those times actually describe. "this-file" — they were measured
   *  on the very file `wordsFrom` names, so they hold to the frame.
   *  "original-performance" — the clip's cast voice was swapped in AFTER the
   *  times were measured, so they describe the take that was replaced: close,
   *  but not frame-exact, and nothing re-measures them. Null when no words came. */
  wordsDescribe: "original-performance" | "this-file" | null;
  voice: string | null;
  keyframe: string | null;
  qc: ClipQc | null;
  /** #1708: true when the cast voice was applied over the clip's generated voice,
   *  false when the clip kept it, null when there is no clip. */
  revoiced: boolean | null;
  /** #1708: true when the clip was trimmed to its spoken words; null without a clip. */
  speechTrimmed: boolean | null;
  /** #1858: the stored file the video model made, when the voice pass replaced
   *  the clip with a new file. Null when the clip IS that file, or there is none. */
  rawStorageId: string | null;
  /** #2299: "voice-first" when the clip was redone voice first (its line
   *  recorded, then the picture made to match). Null otherwise or without a clip. */
  voiceMode: "voice-first" | null;
  /** #2534: the made-up names that kept a requested voice-first redo the usual
   *  way. Null otherwise or without a clip. */
  voiceFirstBlockedBy: string[] | null;
  /** #3051: the take's median speaking pitch (Hz) that the per-character pitch
   *  check compared, and how it was read. Null when unmeasured or without a clip. */
  voicePitchHz: number | null;
  voicePitchMethod: string | null;
  /** Kind setting voiceLock: the clip's lock record, which the worker's cut checks. Absent when the clip has none. */
  voiceLock?: unknown;
  /** COP-273 P4f: the clip is one video call of one to three sung lines; this scene's lines start `fromSec` into the
   *  call's stretch of the song. The cut plays the call's whole clip fitted to that stretch. Absent on every other clip. */
  songCall?: SongCallInPoint;
  /** Already-paid alternate takes pulled beside the clip. Absent when the run stored none. */
  availableTakes?: ManifestTake[];
  /**
   * COP-383: where the take's face is, as parts of its frame: top and bottom of its height, left and right of its width
   * (video/lib/faceBox.ts). The cut sets the take's captions clear of it (first-cut captionBands). Absent when the run
   * found no face in the take, or looked for none.
   */
  faceBox?: FaceBox;
  /** The clip ledger row's status (pending/running/done/failed), or "missing"
   *  when the run never wrote one. */
  clipStatus: string;
  error: string | null;
  flagged: boolean;
  findings: ClipFinding[];
  /** Trusted worker note: fit already billed narration footage locally. */
  templateAudioSourceReservation?: ClipFinding;
  speech?: SpeechSummary;
  /** #1708: what the picture check found on the scene's keyframe (its frame row),
   *  null when the frame row carries no findings list at all, i.e. nobody checked. */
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
  /** The ledger row's status, or "missing" when no row and no downloadable URL. */
  status: string;
  error: string | null;
  /** #1845: the ElevenLabs voice this character was given before the clips were
   *  made, read off the run's storyboard. Null when nobody chose one — those
   *  clips keep the voice the video model invents. */
  voiceId: string | null;
  voiceLabel: string | null;
  /** #1869: how this character is meant to SOUND, in words, on a run whose video
   *  model speaks the lines itself. Null when nobody wrote one. */
  voiceDescription: string | null;
  /** COP-6: the character's views from other angles, beside its front still. Only when there are any. */
  views?: ManifestCastView[];
}


/** COP-6: one view of a character, in its own file; null when its download failed. */
export interface ManifestCastView {
  view: string;
  file: string | null;
}


export type MusicBedState = "on" | "off" | "unknown";


/** #2247/#819: the per-clip warning a run raises when the video model baked
 *  music into a scene. Matched by code, never by its wording. */
export const MUSIC_HEARD_CODE = "music-heard";


export interface ManifestFilledPlate {
  file: string | null;
  holds: string[];
  /** #3080: the stage's plate with its holder's lid closed, which its closed-lid scenes copy. */
  lid?: "closed";
}


export interface VideoManifest {
  runId: string;
  pulledAt: string;
  dashboardUrl: string;
  storyboard: string | null;
  reference: string | null;
  /** #2674: the drawn product and the empty room every storyboard picture is
   *  built from (#2627). Null on a run that made neither. */
  productSheet: string | null;
  setPlate: string | null;
  /** #2874: the holder drawn filled (#2868), in stage order, and the objects
   *  each holds. A stage whose plate failed its check is absent, so the file
   *  number counts kept plates; `holds` names the stage. */
  filledPlates: ManifestFilledPlate[];
  music: string | null;
  /**
   * #2247: what the run says about its bed, which is a different question from
   * the `music` filename above — a run can say "on" and still have no bed file
   * yet, or lose the file to a failed download. "unknown" is a run made before
   * the run carried the answer; it is not "off".
   */
  musicBed: MusicBedState;
  /**
   * #2247: the scenes whose clip came back with music baked into it by the
   * video model, from the run's own per-clip measurement (#819). Same scene
   * numbers as `scenes[].sceneIndex`, so a run with no bed can be checked scene
   * by scene rather than only by the absence of a bed file.
   */
  musicHeardScenes: number[];
  /**
   * #2608: scenes a redo is making again right now. Their clip and its words
   * are left out, because the file the run holds is the take being replaced.
   */
  pendingRedo: number[];
  /**
   * #3913: B-roll cutaways the app left out after every fallback failed. They
   * have no clip on purpose: cut them out and stay on the speaker.
   */
  dropped: number[];
  cast: ManifestCastRef[];
  /** Continuous master take, or null when the run has only per-scene VO. */
  narration: { file: string; timing: string } | null;
  scenes: ManifestScene[];
  failed: PullFailure[];
  /**
   * #1869: the record of which rulebook made this cut. Written only when the
   * run carried one, so a manifest from a run that followed none is unchanged.
   */
  provenance?: RunProvenance;
  /** #2282: which video model and voice mode made the clips. Written only when
   *  the run recorded them. */
  videoChoice?: { videoModel: string; voiceMode: string };
  /** Template-video native dialogue is kept; approved narration/song replaces ALL clip audio. */
  clipAudio?: "keep" | "discard";
  roomTone?: boolean;
  /** A held template song is laid whole and owns the audio without a separate bed. */
  wholeVoice?: true;
  /** COP-273 P4f cut: a call run is cut with each call's whole clip fitted to its stretch of the song (first-cut.mjs). */
  songCallCut?: typeof SONG_CALL_CUT;
  /** COP-273 P4f cut: each video call: its scenes, its one clip's file and its stretch of the song (s). */
  calls?: SongCallOfPull[];
  templateMotion?: { enabled: true };
  /** #3304: the run's Frame and Pacing, which the cut follows (a "jump-cuts"
   *  pacing is cut with punch-ins). Written only when the run asked for one. */
  shots?: RunShots;
  /**
   * B48: the member-safe lineage file written beside this manifest, or null with
   * the reason it is not there. Written by `pull`, which asks for it; null never
   * means the run had no lineage to tell.
   */
  lineage?: { file: string | null; reason?: string };
  /**
   * COP-312: the run's finished video, under the name a beta tester's pull gives it (`video.<ext>`), or null when its
   * download failed. Written only when the run has one, so a manifest of a run without one is unchanged.
   */
  video?: string | null;
}


export const CAST_LEDGER_BASE = HELPER_LEDGER_BASE + 10000;


/**
 * COP-6: the cast band's view rows: a member's side, back and three-quarter
 * views at CAST_VIEW_LEDGER_BASE + 10 * slot + 1..3, beside its front still at
 * CAST_LEDGER_BASE + slot (scout character-views.ts viewRow).
 */
export const CAST_VIEW_LEDGER_BASE = CAST_LEDGER_BASE + 1000;


export function musicBedState(run: VideoRun): MusicBedState {
  if (run.musicBed === undefined) return "unknown";
  return run.musicBed ? "on" : "off";
}


export interface PullPlan {
  downloads: PullDownload[];
  texts: PullTextFile[];
  manifest: VideoManifest;
}


const FALLBACK_EXT: Record<string, string> = {
  image: "png",
  video: "mp4",
  audio: "mp3",
};


export function extensionFromUrl(url: string): string | undefined {
  const withoutQuery = url.split(/[?#]/)[0];
  const match = withoutQuery.match(/\.([a-z0-9]{1,5})$/i);
  return match ? match[1].toLowerCase() : undefined;
}


function extFor(url: string, family: "image" | "video" | "audio"): string {
  return extensionFromUrl(url) ?? FALLBACK_EXT[family];
}


function outputsOfNodeKind(run: VideoRun, kind: string): ArtifactSubset[] {
  return run.nodes.filter((n) => n.kind === kind).flatMap((n) => n.outputs ?? []);
}


type SceneClipPull = {
  download: PullDownload;
  durationSec: number | null;
  qc: ClipQc | null;
  words: ClipWord[] | null;
  revoiced: boolean;
  speechTrimmed: boolean;
  rawStorageId: string | null;
  voiceMode: "voice-first" | null;
  voiceFirstBlockedBy: string[] | null;
  voicePitchHz: number | null;
  voicePitchMethod: string | null;
  replannedIdea: ReplannedIdea | null;
  voiceLock?: unknown;
  songCall?: SongCallInPoint;
  availableTakes?: StoredTake[];
  faceBox?: FaceBox;
};


/** The artifact's in-point in its call's clip, when it has a whole one. */
function songCallInPointOf(artifact: { songCall?: unknown }): SongCallInPoint | undefined {
  const call = artifact.songCall as Partial<SongCallInPoint> | undefined;
  return call && Number.isInteger(call.sceneIndex) && Number.isFinite(call.fromSec) && (call.fromSec as number) >= 0 &&
    Number.isFinite(call.seconds) && (call.seconds as number) > 0
    ? {
        sceneIndex: call.sceneIndex as number, fromSec: call.fromSec as number, seconds: call.seconds as number,
        ...(Number.isFinite(call.orderedSec) && (call.orderedSec as number) > 0 ? { orderedSec: call.orderedSec as number } : {}),
      }
    : undefined;
}


function clipFromArtifact(
  sceneIndex: number,
  artifact: ArtifactSubset | undefined,
): SceneClipPull | null {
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


/** The scene's stored alternate takes as local files: scene-NN-take-M.ext plus
 *  its own words file, M being the take's place in the stored list. A take with
 *  no fetchable file is left out. Pushes what to fetch and write. */
function pullStoredTakes(
  sceneIndex: number,
  takes: StoredTake[],
  downloads: PullDownload[],
  texts: PullTextFile[],
): ManifestTake[] {
  const pulled: ManifestTake[] = [];
  takes.forEach((take, i) => {
    if (!take.videoUrl) return;
    const stem = `${scenePrefix(sceneIndex)}-take-${i + 1}`;
    const clip = `${stem}.${extFor(take.videoUrl, "video")}`;
    downloads.push({ file: clip, url: take.videoUrl });
    const heard = take.wordsStatus === "available" && take.words && take.words.length > 0;
    let words: string | null = null;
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


function keyframeDownload(sceneIndex: number, imageUrl: string): PullDownload {
  return {
    file: `${scenePrefix(sceneIndex)}.keyframe.${extFor(imageUrl, "image")}`,
    url: imageUrl,
  };
}


function reservedCastFrames(items: NodeItem[]): Map<number, NodeItem> {
  const byIndex = new Map<number, NodeItem>();
  for (const item of items) {
    // Cast identity stills only ([CAST_LEDGER_BASE, SET_OPTION_LEDGER_BASE)).
    // Set-gate room options (SET_OPTION_LEDGER_BASE) and cast-gate option
    // renders (CAST_OPTION_LEDGER_BASE) are spend/render records, not cast
    // references (#2202), so they must not leak into the pull manifest as
    // cast-ref files.
    if (
      item.itemKind === "frame" &&
      item.sceneIndex >= CAST_LEDGER_BASE &&
      item.sceneIndex < SET_OPTION_LEDGER_BASE
    ) {
      byIndex.set(item.sceneIndex, item);
    }
  }
  return byIndex;
}


/** What one character's voice is, as the storyboard records it: the #1845
 *  pinned ElevenLabs voice, the #1869 written one, or both. */
interface CastVoiceRecord {
  voiceId: string | null;
  voiceLabel: string | null;
  voiceDescription: string | null;
}


/** #1845/#1869: each character's voice, keyed by character id. It lives on the
 *  storyboard envelope's `cast[]` (convex/lib/workflow/castVoices.ts), not on
 *  the cast lock, so it is read off the storyboard artifact the pull already
 *  has. A storyboard that never carried a cast yields nothing. */
function castVoicePins(
  artifact: Extract<ArtifactSubset, { type: "storyboard" }> | undefined,
): Map<string, CastVoiceRecord> {
  const pins = new Map<string, CastVoiceRecord>();
  let envelope: unknown = artifact?.storyboard;
  if (envelope === undefined && typeof artifact?.storyboardJson === "string") {
    try {
      envelope = JSON.parse(artifact.storyboardJson);
    } catch {
      return pins;
    }
  }
  const cast = (envelope as { cast?: unknown } | undefined)?.cast;
  if (!Array.isArray(cast)) return pins;
  for (const member of cast as Array<Record<string, unknown>>) {
    const characterId = typeof member.characterId === "string" ? member.characterId.trim() : "";
    const voiceId = typeof member.voiceId === "string" ? member.voiceId.trim() : "";
    const description =
      typeof member.voiceDescription === "string" ? member.voiceDescription.trim() : "";
    if (!characterId || (!voiceId && !description)) continue;
    const label = typeof member.voiceLabel === "string" ? member.voiceLabel.trim() : "";
    pins.set(characterId, {
      voiceId: voiceId ? voiceId : null,
      voiceLabel: voiceId && label ? label : null,
      voiceDescription: description ? description : null,
    });
  }
  return pins;
}


/**
 * COP-6: a lock member's views, in the lock's order (side, back, three-quarter).
 * Each is the member's own entry on the lock, never a row's slot: rows outlive
 * a re-run, so a slot can still hold an earlier member's view. Like the front,
 * a view downloads from the ledger row holding the same picture (the same
 * storage id, or the same link on a row with none), else from the lock's own
 * link. A view row no member holds is never listed, nor one with no picture.
 */
function lockViews(member: PullCastLockMember, viewRows: ReadonlyArray<NodeItem>): Array<{ view: string; url: string }> {
  return (member.identityRefs ?? []).flatMap((ref) => {
    if (!ref.view) return [];
    const row = viewRows.find(({ artifact: art }) =>
      art?.type !== "image"
        ? false
        : art.storageId
          ? art.storageId === ref.storageId
          : !!art.imageUrl && art.imageUrl === ref.imageUrl,
    );
    const url = (row?.artifact?.type === "image" ? row.artifact.imageUrl : undefined) ?? ref.imageUrl;
    return url ? [{ view: ref.view, url }] : [];
  });
}


function planCastRefs(
  run: VideoRun,
  items: NodeItem[],
  pins: Map<string, CastVoiceRecord>,
): { cast: ManifestCastRef[]; downloads: PullDownload[] } {
  const ledger = reservedCastFrames(items);
  // COP-6: a view row rides its member's entry, never one of its own.
  const isViewRow = ([sceneIndex, row]: [number, NodeItem]) =>
    sceneIndex >= CAST_VIEW_LEDGER_BASE || (row.artifact?.type === "image" && row.artifact.view !== undefined);
  const sorted = [...ledger.entries()].sort(([a], [b]) => a - b);
  const ledgerRows = sorted.filter((r) => !isViewRow(r));
  const viewRows = sorted.filter(isViewRow).map(([, row]) => row);
  const locked = run.castLock?.cast;
  const rows: Array<{
    characterId: string | null;
    name: string | null;
    url: string | undefined;
    status: string;
    error: string | null;
    stem: string;
    views: Array<{ view: string; url: string }>;
  }> = [];

  if (locked !== undefined && locked.length > 0) {
    const claimedStorageIds = new Set<string>();
    for (const member of locked) {
      const storageId = member.identityRefs?.[0]?.storageId;
      const item =
        typeof storageId === "string" && storageId.length > 0
          ? ledgerRows.find(([, row]) => {
              const art = row.artifact;
              return art?.type === "image" && art.storageId === storageId;
            })?.[1]
          : undefined;
      if (typeof storageId === "string" && storageId.length > 0) {
        claimedStorageIds.add(storageId);
      }
      // Prefer the ledger artifact URL when present (same source other pull files use).
      // Fall back to the lock URL for reused stills that wrote no new ledger row.
      const art = item?.artifact;
      const url =
        (art?.type === "image" ? art.imageUrl : undefined) ??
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
      if (typeof sid === "string" && claimedStorageIds.has(sid)) continue;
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
  } else {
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

  const cast: ManifestCastRef[] = [];
  const downloads: PullDownload[] = [];
  for (const row of rows) {
    const file = row.url ? `${row.stem}.${extFor(row.url, "image")}` : null;
    const pin = row.characterId ? pins.get(row.characterId) : undefined;
    // COP-6: cast-<characterId>-<view>, beside the front's cast-<characterId>.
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
    if (file && row.url) downloads.push({ file, url: row.url });
    for (const v of views) downloads.push({ file: v.file, url: v.url });
  }
  return { cast, downloads };
}


function isNarrationMaster(artifact: ArtifactSubset): boolean {
  return (
    artifact.type === "audio" &&
    artifact.sceneIndex === undefined &&
    Array.isArray(artifact.narration?.cuts)
  );
}


/** The storyboard JSON with each re-planned scene's prompts swapped for the idea its clip used. */
function withReplannedPrompts(raw: string, replanned: Map<number, { framePrompt: string; videoPrompt: string }>): string {
  let board: { scenes?: Array<{ sceneIndex?: unknown }> };
  try {
    board = JSON.parse(raw);
  } catch {
    return raw;
  }
  if (!Array.isArray(board.scenes)) return raw;
  const scenes = board.scenes.map((scene) => {
    const idea = typeof scene.sceneIndex === "number" ? replanned.get(scene.sceneIndex) : undefined;
    return idea ? { ...scene, ...idea } : scene;
  });
  return JSON.stringify({ ...board, scenes }, null, 2);
}


export function planPull(
  run: VideoRun,
  items: NodeItem[],
  opts: { pulledAt: string; dashboardUrl: string; piecesOnly?: true },
): PullPlan {
  const texts: PullTextFile[] = [];
  const clipAudio = run.videoChoice?.videoModel === "template-video"
    ? run.songAsVoice || run.videoChoice.voiceMode === "voice-first" ? "discard"
      : run.videoChoice.voiceMode === "native" ? "keep" : undefined
    : undefined;

  const storyboardArtifact = run.nodes
    .flatMap((n) => n.outputs ?? [])
    .find((a): a is Extract<ArtifactSubset, { type: "storyboard" }> => a.type === "storyboard");
  const storyboardRaw = storyboardArtifact
    ? typeof storyboardArtifact.storyboardJson === "string"
      ? storyboardArtifact.storyboardJson
      : storyboardArtifact.storyboard !== undefined
        ? JSON.stringify(storyboardArtifact.storyboard, null, 2)
        : undefined
    : undefined;

  // Every slot below holds AT MOST ONE artifact, the last the run emitted. A
  // retaken scene emits a second artifact, sometimes in a different container
  // (.mov replacing .mp4), so keying on the slot rather than on the filename is
  // what stops the older take being downloaded as a file nothing indexes.
  // #2627: the set plate and product sheet ride on the reference node beside
  // the reference picture, told apart only by their `anchor`.
  let reference: PullDownload | null = null;
  let productSheet: PullDownload | null = null;
  let setPlate: PullDownload | null = null;
  // #2874: keyed by what the stage holds, because the outputs carry no stage
  // number and a stage whose plate failed its check is left out of them.
  // #3080: a stage's closed-lid plate is its own entry, named for that stage.
  const filledByStage = new Map<string, { holds: string[]; url: string; lid?: "closed" }>();
  for (const artifact of outputsOfNodeKind(run, "reference")) {
    if (artifact.type !== "image" || !artifact.imageUrl) continue;
    if (artifact.anchor === "filled-plate") {
      const holds = artifact.holds ?? [];
      const lid = artifact.lid;
      filledByStage.set(JSON.stringify([holds, lid ?? null]), { holds, url: artifact.imageUrl, ...(lid ? { lid } : {}) });
      continue;
    }
    const stem = artifact.anchor ?? "reference";
    const download = { file: `${stem}.${extFor(artifact.imageUrl, "image")}`, url: artifact.imageUrl };
    if (artifact.anchor === "product-sheet") productSheet = download;
    else if (artifact.anchor === "set-plate") setPlate = download;
    else if (!artifact.anchor) reference = download;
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

  const keyframeByScene = new Map<number, PullDownload>();
  for (const artifact of run.nodes.flatMap((n) => n.outputs ?? [])) {
    if (artifact.type !== "frames") continue;
    for (const frame of artifact.frames ?? []) {
      if (!frame.imageUrl) continue;
      if (!isPullSceneIndex(frame.sceneIndex)) continue;
      keyframeByScene.set(frame.sceneIndex, keyframeDownload(frame.sceneIndex, frame.imageUrl));
    }
  }

  const voiceByScene = new Map<number, { download: PullDownload; words: ClipWord[] | null }>();
  let narrationDownload: PullDownload | null = null;
  let narrationMaster: Extract<ArtifactSubset, { type: "audio" }> | null = null;
  for (const artifact of outputsOfNodeKind(run, "voiceover")) {
    if (artifact.type !== "audio" || !artifact.audioUrl) continue;
    if (isNarrationMaster(artifact)) {
      narrationMaster = artifact;
      narrationDownload = {
        file: `narration.${extFor(artifact.audioUrl, "audio")}`,
        url: artifact.audioUrl,
      };
      continue;
    }
    if (typeof artifact.sceneIndex !== "number" || !isPullSceneIndex(artifact.sceneIndex)) continue;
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
        file:
          voiceByScene.get(cut.sceneIndex)?.download.file ??
          `${scenePrefix(cut.sceneIndex)}.voice.mp3`,
      })),
    };
    texts.push({
      file: "narration.json",
      body: `${JSON.stringify(timing, null, 2)}\n`,
    });
  }

  const clipByScene = new Map<number, SceneClipPull>();
  let music: PullDownload | null = null;
  for (const artifact of outputsOfNodeKind(run, "video")) {
    if (artifact.type === "audio" && artifact.sceneIndex === undefined && artifact.audioUrl) {
      music = { file: `music.${extFor(artifact.audioUrl, "audio")}`, url: artifact.audioUrl };
      continue;
    }
    if (artifact.type !== "video" || typeof artifact.sceneIndex !== "number") continue;
    if (!isPullSceneIndex(artifact.sceneIndex)) continue;
    const clip = clipFromArtifact(artifact.sceneIndex, artifact);
    if (!clip) continue;
    clipByScene.set(artifact.sceneIndex, clip);
  }

  const clipItemByScene = new Map<number, NodeItem>();
  const frameItemByScene = new Map<number, NodeItem>();
  // The reference node also writes a "frame" row (scene 0); only the scene-frames
  // node's rows are scene keyframes.
  const sceneFrameNodeIds = new Set(
    run.nodes.filter((n) => n.kind === "scene-frames").map((n) => n.nodeId),
  );
  for (const item of items) {
    if (!isPullSceneIndex(item.sceneIndex)) continue;
    if (item.itemKind === "clip") clipItemByScene.set(item.sceneIndex, item);
    if (item.itemKind === "frame" && sceneFrameNodeIds.has(item.nodeId)) {
      frameItemByScene.set(item.sceneIndex, item);
    }
  }

  for (const [sceneIndex, item] of clipItemByScene) {
    if (item.status !== "done" || clipByScene.has(sceneIndex)) continue;
    const clip = clipFromArtifact(sceneIndex, item.artifact);
    if (!clip) continue;
    clipByScene.set(sceneIndex, clip);
  }
  for (const [sceneIndex, item] of frameItemByScene) {
    if (item.status !== "done" || keyframeByScene.has(sceneIndex)) continue;
    const artifact = item.artifact;
    if (!artifact || artifact.type !== "image" || !artifact.imageUrl) continue;
    keyframeByScene.set(sceneIndex, keyframeDownload(sceneIndex, artifact.imageUrl));
  }

  const pendingRedo = scenesBeingRedone(run, items);
  for (const sceneIndex of pendingRedo) clipByScene.delete(sceneIndex);

  // #3955: a re-planned B-roll clip was made from a new idea, so its keyframe
  // and storyboard prompts are that idea's, not the approved one's.
  const replanned = new Map<number, { framePrompt: string; videoPrompt: string }>();
  for (const [sceneIndex, clip] of clipByScene) {
    if (!clip.replannedIdea) continue;
    const { imageUrl, framePrompt, videoPrompt } = clip.replannedIdea;
    keyframeByScene.set(sceneIndex, keyframeDownload(sceneIndex, imageUrl));
    if (framePrompt && videoPrompt) replanned.set(sceneIndex, { framePrompt, videoPrompt });
  }
  let storyboard: string | null = null;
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
  const takeDownloads: PullDownload[] = [];

  const scenes: ManifestScene[] = sceneIndexes.map((sceneIndex) => {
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
    // #1689: a narrated scene's timings ride on its voice track. The clip wins
    // when both exist, because a clip with its own dialogue is what plays; the
    // voice track only fills a silent clip.
    let source: ClipWord[] | null = null;
    let wordsFrom: "clip" | "voice" | null = null;
    if (clip?.words && clip.words.length > 0) {
      source = clip.words;
      wordsFrom = "clip";
    } else if (voice?.words && voice.words.length > 0) {
      source = voice.words;
      wordsFrom = "voice";
    }
    let words: string | null = null;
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
      // #1848: nothing re-measures a clip's word times after its cast voice is
      // swapped in, so say which take they describe rather than let a cut tool
      // assume they were measured on the file it is about to play.
      wordsDescribe:
        wordsFrom === null
          ? null
          : clip?.revoiced === true && wordsFrom === "clip"
            ? "original-performance"
            : "this-file",
      voice: voice?.download.file ?? null,
      keyframe: keyframeByScene.get(sceneIndex)?.file ?? null,
      // #1716: the take history rides the manifest with the checker's own words
      // taken out — the same rule `withoutJudgeFields` applies to the findings
      // just below, and for the same reason.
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

  const { cast, downloads: castDownloads } = planCastRefs(
    run,
    items,
    castVoicePins(storyboardArtifact),
  );

  // COP-312: the finished video, as a beta tester's pull saves it. Not while the app makes the cut: the one the run
  // holds then is the cut a redo outdated, about to be replaced. Never for the worker's own cut, which cuts the pieces.
  const finishedUrl = opts.piecesOnly || appCutOutdates(run) ? undefined : finishedVideoUrl(items);
  const finished: PullDownload | null = finishedUrl ? { file: `video.${extFor(finishedUrl, "video")}`, url: finishedUrl } : null;

  const downloads: PullDownload[] = [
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
        ? { wholeVoice: true as const, templateMotion: { enabled: true as const } } : {}),
      // COP-273 P4f cut: a run that filmed one video call for one to three sung lines is cut with its song laid whole,
      // each call's whole clip fitted to its stretch of it, on the member's own cut as on the worker's.
      ...(scenes.some((scene) => scene.songCall)
        ? {
            wholeVoice: true as const,
            songCallCut: SONG_CALL_CUT,
            calls: songCallsOfPull(scenes.map((scene) => ({ index: scene.sceneIndex, clip: scene.clip, songCall: scene.songCall }))),
          }
        : {}),
      ...(run.shots?.frame || run.shots?.pacing ? { shots: run.shots } : {}),
      ...(finished ? { video: finished.file } : {}),
    },
  };
}


/**
 * COP-312: the run's finished video: the one made final cut's file, the row #1704's hasAttachedCut counts. The items
 * read names no track, so a run with two finals (#720's master and spine) has none it can name.
 */
function finishedVideoUrl(items: readonly NodeItem[]): string | undefined {
  const finals = items.filter((i) => i.itemKind === "final" && i.status === "done" && i.artifact?.type === "video");
  // #4589 landing review: two finals are an old run's master and spine, which the read cannot tell apart, so neither is
  // called the finished video.
  return finals.length === 1 && finals[0].artifact?.type === "video" ? finals[0].artifact.videoUrl || undefined : undefined;
}

/**
 * #3251: what a beta tester's pull writes. Only the files for their own cut and
 * where each one landed; a field reaches this manifest only by being named here.
 */
export interface CustomerManifest {
  runId: string;
  pulledAt: string;
  dashboardUrl: string;
  /** `songCall` (COP-273 P4f): the scene's clip is one video call of one to three sung lines; the scene's lines start
   *  `fromSec` into the call's stretch of the song and last `seconds`. Absent on every other scene. */
  scenes: Array<{ index: number; clip: string | null; voice: string | null; songCall?: SongCallInPoint }>;
  music: string | null;
  video: string | null;
  /** COP-273 P4f cut: each video call: its scenes, its one clip's file and its stretch of the song (s). */
  calls?: SongCallOfPull[];
}


export function planCustomerPull(
  run: CustomerRun,
  items: CustomerItem[],
  meta: { pulledAt: string; dashboardUrl: string },
): { downloads: PullDownload[]; manifest: CustomerManifest } {
  const downloads: PullDownload[] = [];
  const take = (file: string, url: string): string => {
    downloads.push({ file, url });
    return file;
  };
  const scenes = new Map<number, CustomerManifest["scenes"][number]>();
  let music: string | null = null;
  for (const item of items) {
    if (item.kind === "music") {
      if (music === null && item.url) music = take(`music.${extFor(item.url, "audio")}`, item.url);
      continue;
    }
    if (!isPullSceneIndex(item.sceneIndex)) continue;
    const scene = scenes.get(item.sceneIndex) ?? { index: item.sceneIndex, clip: null, voice: null };
    if (item.url && item.kind === "clip" && scene.clip === null) {
      scene.clip = take(`${scenePrefix(item.sceneIndex)}.${extFor(item.url, "video")}`, item.url);
      const inPoint = songCallInPointOf(item);
      if (inPoint) scene.songCall = inPoint;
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
  // COP-381: `approve --opening <n> --openings <code>`, so neither value is read as the run's id.
  "opening",
  "openings",
  // B-roll, inserts and overlays: `approve --items <code>` and `drop-item --item <n> --items <code>`.
  "item",
  "items",
]);


/** Value flags of `video swipe find` alone. Every other verb reads them as on dev: a switch, its next word a positional. */
const FIND_VALUE_FLAGS = new Set(["brand", "limit"]);

/**
 * Value flags of `video swipe write` alone, read the same way (COP-289: the people's most the write showed; the swipe
 * method's picks, so a pick typed before the breakdown id never has its value read as the id).
 */
const WRITE_VALUE_FLAGS = new Set(["kind", "people-max-usd", "actor", "actor-look", "pick-style", "authority", "authority-as", "authority-level"]);

/** Value flags of `video swipe start` alone (COP-265: the most the price showed), read the same way. */
const START_VALUE_FLAGS = new Set(["max-usd"]);

/** COP-265 part 7: --count and --max-usd take a value only on `swipe sheet people`. */
const SHEET_PEOPLE_VALUE_FLAGS = new Set(["count", "max-usd"]);

/** COP-273 P2: --sounds, --count and --max-usd take a value on `swipe sheet samples`. */
const SHEET_SAMPLES_VALUE_FLAGS = new Set(["sounds", "count", "max-usd"]);

/** COP-273 P3: --max-usd takes a value on `approve` (the most the rest's price showed). */
const APPROVE_VALUE_FLAGS = new Set(["max-usd"]);

/** COP-273 P4c: --max-usd takes a value on `swipe sheet cast`. */
const SHEET_CAST_VALUE_FLAGS = new Set(["max-usd"]);

/** U13 (COP-302): --people-max-usd takes a value on `swipe sheet set` too (the most a choice that buys showed). */
const SHEET_SET_VALUE_FLAGS = new Set(["people-max-usd"]);


export function parsePositional(args = process.argv.slice(3)): string[] {
  const read = (valueFlags: ReadonlySet<string>): string[] => {
    const out: string[] = [];
    let i = 0;
    while (i < args.length) {
      const arg = args[i];
      if (arg.startsWith("--")) {
        const key = arg.slice(2).split("=", 1)[0] ?? "";
        if (!arg.includes("=") && (VALUE_FLAGS.has(key) || valueFlags.has(key))) i += 2;
        else i++;
        continue;
      }
      out.push(arg);
      i++;
    }
    return out;
  };
  // --brand and --limit take a value only on `swipe find`; read that way, the words must still say swipe find.
  const asFind = read(FIND_VALUE_FLAGS);
  if (asFind[0] === "swipe" && asFind[1] === "find") return asFind;
  const asWrite = read(WRITE_VALUE_FLAGS);
  if (asWrite[0] === "swipe" && (asWrite[1] === "write" || asWrite[1] === "new")) return asWrite;
  const asStart = read(START_VALUE_FLAGS);
  if (asStart[0] === "swipe" && asStart[1] === "start") return asStart;
  const asPeople = read(SHEET_PEOPLE_VALUE_FLAGS);
  if (asPeople[0] === "swipe" && asPeople[1] === "sheet" && (asPeople[2] === "people" || asPeople[2] === "lyric")) return asPeople;
  const asSamples = read(SHEET_SAMPLES_VALUE_FLAGS);
  if (asSamples[0] === "swipe" && asSamples[1] === "sheet" && asSamples[2] === "samples") return asSamples;
  const asApprove = read(APPROVE_VALUE_FLAGS);
  if (asApprove[0] === "approve") return asApprove;
  const asCast = read(SHEET_CAST_VALUE_FLAGS);
  if (asCast[0] === "swipe" && asCast[1] === "sheet" && asCast[2] === "cast") return asCast;
  const asSet = read(SHEET_SET_VALUE_FLAGS);
  if (asSet[0] === "swipe" && asSet[1] === "sheet" && asSet[2] === "set") return asSet;
  return read(new Set());
}


/**
 * COP-345: `exodus video <sub> --help` (bin/exodus.ts): the lines of the help's Usage block that belong to the subcommand
 * typed, the longest run of its words that starts one, with the lines under each, and where the rest is. Null with no
 * words or words that start none, so the caller prints the whole help as before: `exodus video --help` stays whole,
 * since the video skill and its drift test read it.
 */
export function subcommandHelp(words: readonly string[] = parsePositional()): string | null {
  const block = helpText.slice(helpText.indexOf("\nUsage:\n") + "\nUsage:\n".length);
  const entries: string[][] = [];
  for (const line of block.slice(0, block.indexOf("\n\n")).split("\n")) {
    if (line.startsWith("  exodus video ")) entries.push([line]);
    else if (line.startsWith("    ") && entries.length > 0) entries[entries.length - 1].push(line);
  }
  const typed = words.filter((word) => !word.startsWith("-"));
  for (let n = typed.length; n > 0; n--) {
    const said = typed.slice(0, n).join(" ");
    const own = entries.filter(([line]) => {
      const rest = line.slice("  exodus video ".length);
      return rest === said || rest.startsWith(`${said} `);
    });
    if (own.length > 0) return ["Usage:", ...own.flat(), "", "exodus video --help shows everything."].join("\n");
  }
  return null;
}


export async function run(
  _flags: Record<string, string | boolean>,
  _occurrences: FlagOccurrence[],
): Promise<void> {
  const [sub] = parsePositional();

  if (!sub) {
    console.log(helpText);
    return;
  }

  if (sub === "products") return runProductsCommand(process.argv.slice(3), defaultDeps);
  if (sub === "job") return runJobCommand(process.argv.slice(3), defaultDeps);

  // COP-590: the old commands left with the old video engine. For one release each prints the new command and exits 1.
  if (sub === "template") return retiredVideoCommand(sub);
  if (sub === "shows") return retiredVideoCommand(sub);
  if (sub === "start") return retiredVideoCommand(sub);
  if (sub === "swipe") return retiredVideoCommand(sub);
  if (sub === "broll") return retiredVideoCommand(sub);
  if (sub === "voices") return retiredVideoCommand(sub);
  if (sub === "status") return retiredVideoCommand(sub);
  if (sub === "checks") return retiredVideoCommand(sub);
  if (sub === "review") return retiredVideoCommand(sub);
  if (sub === "song") return retiredVideoCommand(sub);
  if (sub === "storyboard") return retiredVideoCommand(sub);
  if (sub === "wait") return retiredVideoCommand(sub);
  if (sub === "picks") return retiredVideoCommand(sub);
  if (sub === "map") return retiredVideoCommand(sub);
  if (sub === "move") return retiredVideoCommand(sub);
  if (sub === "pick") return retiredVideoCommand(sub);
  if (sub === "director") return retiredVideoCommand(sub);
  if (sub === "quote") return retiredVideoCommand(sub);
  if (sub === "approve") return retiredVideoCommand(sub);
  if (sub === "flag") return retiredVideoCommand(sub);
  if (sub === "retry-frame") return retiredVideoCommand(sub);
  if (sub === "retry-clip") return retiredVideoCommand(sub);
  if (sub === "keep-going") return retiredVideoCommand(sub);
  if (sub === "stop-here") return retiredVideoCommand(sub);
  if (sub === "drop-shot") return retiredVideoCommand(sub);
  if (sub === "drop-card") return retiredVideoCommand(sub);
  if (sub === "drop-item") return retiredVideoCommand(sub);
  if (sub === "keep") return retiredVideoCommand(sub);
  if (sub === "revoice") return retiredVideoCommand(sub);
  if (sub === "pull") return retiredVideoCommand(sub);
  if (sub === "upload") return retiredVideoCommand(sub);

  console.error(`Unknown subcommand: "${sub}"\n`);
  console.log(helpText);
  process.exit(1);
}
