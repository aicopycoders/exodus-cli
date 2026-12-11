/**
 * The old video run's read: where a run stopped, and the lines that say it. `exodus workflow --wait` prints them
 * when a video run parks. COP-590 moved them byte for byte out of video.ts and video-customer.ts, which the old
 * video commands left with.
 */
import { AUDITION_RESTART_REASON, auditionPending, type TemplateAudition } from "../lib/template-audition.js";
import { displayRunStatus } from "../lib/format.js";
import { isWorkerStoppedPark } from "../lib/runStatus.js";
import { type RunProvenance, type WorkflowRun } from "./workflow.js";
import {
  HELPER_LEDGER_BASE,
  ONE_TAKE_BOARD_CUTOUT_CHECK_LEDGER_INDEX,
  ONE_TAKE_BOARD_CUTOUT_LEDGER_INDEX,
  ONE_TAKE_BOARD_CUTOUT_REDRAW_LEDGER_INDEX,
  ONE_TAKE_BOARD_FACE_CHECK_LEDGER_INDEX,
  ONE_TAKE_BOARD_FACE_LEDGER_INDEX,
  ONE_TAKE_BOARD_FACE_REDRAW_LEDGER_INDEX,
  ONE_TAKE_BOARD_PLACE_CHECK_LEDGER_INDEX,
  ONE_TAKE_BOARD_PLACE_LEDGER_INDEX,
  ONE_TAKE_BOARD_PLACE_REDRAW_LEDGER_INDEX,
} from "../lib/helperLedgerBase.js";
import { ONE_TAKE_HOLD_CODES } from "../lib/oneTakeHolds.js";
import { type FaceBox } from "../lib/faceBox.js";
import { type VideoDeps } from "./video-job-deps.js";

/** Mirror of the server's allowlisted exact-script evidence (CLI ships separately). */
export type SpeechSummary = {
  status: "verbatim" | "accepted-with-speech-issue" | "speech-issue" | "unverified";
  issues: {
    sceneIndex?: number;
    policy: "exact-script";
    operation: "insert" | "delete";
    expected: { startWord: number; endWord: number; text: string };
    heard: { startWord: number; endWord: number; text: string; startSec?: number; endSec?: number };
    repeated?: boolean;
  }[];
};


/**
 * COP-393: the end card at the stop, as the server sends it (CustomerRunView.endCard on status, CustomerCliStoryboard
 * .endCard with `drawn` on the storyboard). Its states and the check's are plain strings, so a newer server's never
 * break this CLI; the note is the server's own sentence.
 */
export type StopEndCard =
  | {
      state: "ready";
      imageUrl?: string | null;
      drawn?: boolean;
      layout: string;
      words: ReadonlyArray<{ label: string; words: string }>;
      check: { state: string; labelWords?: string };
      note: string;
      /** The simple card's reason, when another note took the note's place. */
      simpleNote?: string;
    }
  | { state: "none"; reason: string; note: string }
  | { state: "dropped"; note: string };


/** COP-393: the check's state, in the stop's words: for the team's CLI only (`check: true`). */
const END_CARD_CHECK_WORDS: Readonly<Record<string, string>> = { passed: "passed", failed: "failed", unchecked: "not checked" };


/**
 * COP-393: the end card's lines at the stop, in line with the pictures' (COP-375: never its address; the page shows it):
 * its layout's name, its words by slot, the check's state for the team's CLI only (COP-470 part 14, Dani's rule: a
 * member reads what is wrong, never what we check), the server's one note, and how to drop it. A card not drawn
 * says its reason and how the film ends; a dropped one says so. None when the server sent none.
 */
export function endCardLines(card: StopEndCard | undefined, id: string, page: string, opts: { check?: boolean } = {}): string[] {
  if (!card) return [];
  const label = "The end card: ";
  const under = " ".repeat(label.length);
  // The board's reason names the card itself ("The end card was not drawn: ..."), so it is said as it is.
  if (card.state === "none") return [`${card.reason} ${card.note}`];
  if (card.state === "dropped") return [`${label}${card.note}`];
  if (card.state !== "ready") return [];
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


/**
 * P7 stage 4: the server's sentences for a run filmed in calls, copied word for word (video/lib/songCalls.ts
 * SONG_CALL_NEW_VIDEO, SONG_CALL_NO_SCENE_PICTURES; the CLI package does not import video/lib). video-song-calls-stop.test.ts
 * holds each equal to the server's.
 */
export const SONG_CALL_NEW_VIDEO = "A new video makes the whole ad again, at its own price, shown before you start.";

export const SONG_CALL_NO_SCENE_PICTURES =
  "This video is filmed from the pictures of its people and places, one clip for every one to three sung lines, so no picture of a scene was drawn.";

/** What the server refuses on such a run (songCallSceneRedoRefused), said as a fact with its way on. */
export const SONG_CALL_NO_ONE_SCENE = `One scene's clip or picture can't be made again on its own. ${SONG_CALL_NEW_VIDEO}`;


const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);


/** One picture of a call in the member's words, by its kind (video/lib/songCalls.ts SongCallPictureKind). */
function callPictureWords(picture: Record<string, unknown>): string {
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


/**
 * P7 stage 4: the storyboard stop of a run filmed in calls, from its `songCalls` (video/lib/songCallsOfRun.ts
 * SongCallsView, or `{ problem }`): no scene picture was drawn (scout scene-frames.ts), the pictures each call is filmed
 * from, the view's notes, and that no scene is made again on its own. The stop's own sentence when it has a problem.
 * P10 finding 22: the server's sentence (`notYet`) while the places are still to be drawn, as at the stop the check
 * before pictures makes at the board, in place of the calls. Nothing for a value this CLI cannot read.
 * COP-375 (dev's #4911), the lead's ruling of Nov 17: each picture by what it is, never its address; `page`, the
 * video's page, which draws each call's pictures (run-song-stop.tsx), is said after them ("See the pictures:", as the
 * storyboard says it). No page line when there is none.
 */
/** Landing #5000 (COP-402): the stop says its clips cannot be filmed, so the server refuses an approve and none is offered. */
export function songCallsProblem(songCalls: unknown): boolean {
  return isObject(songCalls) && typeof songCalls.problem === "string";
}


export function songCallStopLines(songCalls: unknown, page = ""): string[] {
  if (!isObject(songCalls)) return [];
  if (typeof songCalls.problem === "string") return [songCalls.problem];
  if (typeof songCalls.notYet === "string") return [songCalls.notYet];
  if (!Array.isArray(songCalls.calls)) return [];
  const lines = [SONG_CALL_NO_SCENE_PICTURES, "The pictures each video call is filmed from:"];
  let drawn = false;
  for (const call of songCalls.calls.filter(isObject)) {
    const scenes = Array.isArray(call.scenes) ? call.scenes : [];
    const pictures = Array.isArray(call.pictures) ? call.pictures.filter(isObject) : [];
    lines.push(`  Call ${String(call.n)} (${scenes.length === 1 ? "scene" : "scenes"} ${scenes.join(", ")}): ${pictures.length === 1 ? "1 picture" : `${pictures.length} pictures`}`);
    for (const picture of pictures) lines.push(`    ${callPictureWords(picture)}`);
    drawn = drawn || pictures.length > 0;
  }
  if (drawn && page) lines.push(`See the pictures: ${page}`);
  const notes = Array.isArray(songCalls.notes) ? songCalls.notes.filter((note): note is string => typeof note === "string" && note.trim() !== "") : [];
  return [...lines, ...notes, SONG_CALL_NO_ONE_SCENE];
}


/**
 * COP-380 (C6): how the check of a picture drawn before the stop ended, as the server sends it: its state (a plain
 * string, so a state a newer server sends never breaks this CLI) and the line the run's page shows under the picture,
 * null when there is nothing to say.
 */
export interface StopPictureCheck {
  state?: string;
  line: string | null;
}


/** COP-351, COP-380: the pictures a One-take board drew, or tried to draw, before its stop: each one's address, or null. */
export interface StopPictures {
  face?: { imageUrl: string | null; check?: StopPictureCheck };
  place?: { imageUrl: string | null; check?: StopPictureCheck };
  cutout?: { imageUrl: string | null; check?: StopPictureCheck };
}


/** COP-380: one picture drawn before the stop, as the stop's lines name it. */
export interface StopPictureLine {
  /** What it is, in the line that says what waits for the yes ("the script, the face, the place and the voice"). */
  noun: string;
  drawn: boolean;
  /** Drawn: its line with the page that shows it (COP-375: never its own address). Not drawn: the sentence that says so. */
  line: string;
  /** COP-380 (C6): a drawn picture's check line, under its line, when the check left something to say. */
  check?: string;
}


/** COP-380 (C6): each picture's lines: its own, then its check's when there is one. */
export function stopPictureText(pictures: readonly StopPictureLine[]): string[] {
  return pictures.flatMap((picture) => [picture.line, ...(picture.check ? [picture.check] : [])]);
}


const STOP_PICTURES = [
  { key: "face", noun: "face", label: "The face:     ", missed: "The face photo didn't come out. It is drawn when you approve, before the takes are filmed." },
  { key: "place", noun: "place", label: "The place:    ", missed: "The picture of the place didn't come out. It is drawn when you approve, before the takes are filmed." },
  { key: "cutout", noun: "product cut-out", label: "The cut-out:  ", missed: "The product cut-out didn't come out. It is drawn when you approve, before the takes are filmed." },
] as const;


/**
 * COP-351, COP-380: at a One-take run's storyboard stop, the pictures its board drew, or tried to draw, before it, in
 * the order the run's page shows them (the face, the place, the cut-out), each with its line. Empty when the board drew
 * none (a run from before).
 */
export function stopPictureLines(pictures: StopPictures, page: string): StopPictureLine[] {
  return STOP_PICTURES.flatMap(({ key, noun, label, missed }) => {
    const picture = pictures[key];
    if (!picture) return [];
    const drawn = picture.imageUrl !== null;
    // COP-380 (C6): the check's line sits under the picture's, in line with its words.
    const check = drawn && picture.check?.line ? `${" ".repeat(label.length)}${picture.check.line}` : undefined;
    return [{ noun, drawn, line: drawn ? `${label}drawn. See it: ${page}` : missed, ...(check ? { check } : {}) }];
  });
}


/** "the script, the place and the voice". */
export function listedWords(words: readonly string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}


/**
 * B-roll, inserts and overlays (plan 4.5): the plan's list at the storyboard stop, as the server sends it
 * (convex/lib/video/customerRunView.ts CustomerRunView.cutaways, built by video/lib/cutawayPlan.ts cutawayStopListOf).
 * Plain strings, so a newer server's values never break this CLI; the heading and the sentences are the server's own.
 */
export interface StopCutaways {
  /** The feature's short name, which says "in development, untested" once. */
  title: string;
  /** That the pictures are made after the takes, so the yes is for the plan. */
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
    /** The server's words for the layout; the CLI keeps none of its own. */
    layoutLabel?: string;
    layoutNote?: string;
    arrow: boolean;
    price: string;
    dropped: boolean;
    burst?: string;
    /** The row's small line, one sentence the server builds from the parts above; printed as it is. */
    line: string;
  }>;
  /** The kept items' total in one sentence, when the server sends it; printed as it is. */
  totalLine?: string | null;
  left: ReadonlyArray<{ sentence: string }>;
}


/**
 * The plan's lines, the one print of the stop's list for `exodus video storyboard` and `exodus video status` (the
 * member's and the team's): its title and note (the server's; the title says "in development, untested" once), one line
 * an item by the number `drop-item --item` takes, its label and its small line as the server words them, the total
 * sentence when the server sends it, the items left out at planning, then the code, the approve line with the code
 * (`approve`, when the caller prints its approve here) and the drop line. The CLI's own words are only "Dropped." and
 * the commands.
 */
export function cutawayLines(list: StopCutaways | undefined, id: string, opts: { readonly approve?: string } = {}): string[] {
  if (!list) return [];
  const rowLine = (row: StopCutaways["rows"][number]) => `  ${row.n}. ${row.label}: ${row.line}${row.dropped ? " Dropped." : ""}`;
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


/**
 * A plan that cannot be read: the server's one sentence, in place of the list (`cutawaysUnread`). The approve then needs
 * no code, so the plain approve line stands.
 */
export function cutawayUnreadLines(read: { readonly cutaways?: StopCutaways; readonly cutawaysUnread?: string }): string[] {
  return !read.cutaways && read.cutawaysUnread ? [read.cutawaysUnread] : [];
}


/** The film record's lines of a run's b-roll, inserts and overlays, as the server sends them (video/lib CutawayFilmLines). */
export interface FilmCutawayLines {
  readonly heading?: string;
  readonly lines: readonly string[];
}


/** An approve line with the plan's code, when the stop lists a plan: the server refuses an approve without it. */
export function withItemsCode(line: string, id: string, list: StopCutaways | undefined): string {
  return list ? line.replace(`exodus video approve ${id}`, `exodus video approve ${id} --items ${list.code}`) : line;
}


/** The customer's run page. The start answer names it; every other answer is built from the run id. */
export function customerRunPage(dashboardUrl: string, runId: string): string {
  return `${dashboardUrl}/video/runs/${runId}`;
}


/**
 * COP-344: what the final approve does, said where the CLI offers it (the final watch's stop, a Guided video's "finish
 * it") with the meaning of the run page's Finish here (run-clips.tsx) and the video skill's Approve line. A person's
 * sign-off is stamped with its approver (convex workflows.ts claimRunForApprovalInner), so the delivery is not one a
 * redo reopens (autoCut.ts reopenableDelivery), and a retry, a clip redo or an upload on it is refused. No code posts a
 * video to an ad account. Never "nowhere": a delivery also goes to a Drive folder or a webhook its workflow names, and
 * a video tester's to the eval app.
 * A run from a template does not say it can't be undone: a preparation redo may reopen its delivery after the approve
 * (convex templatePreparationJournal.ts reopenPreparationForMemberRedo, workflows.ts resetCheckpointNode).
 */
const FOR_GOOD = "It can't be undone; a change after it is a new run.";


export function finalApproveLines(template: boolean): string[] {
  return [
    template ? "Approving makes this cut the run's finished video." : `Approving makes this cut the run's finished video. ${FOR_GOOD}`,
    // The final watch's own guard (#1704): no pull or upload line beside a cut already in.
    "Nothing is posted to an ad account; the video stays on its page.",
  ];
}

export const ITEMS_PATH = "/api/v2/workflow/items";


export interface ClipWord {
  w: string;
  s: number;
  e: number;
  lineId?: string;
}


/** An already-paid alternate take kept on the scene's clip artifact. MIRROR of
 *  the server's availableTakes entry; exodus compiles standalone. */
export interface StoredTake {
  storageId: string;
  videoUrl?: string;
  durationSec?: number;
  words?: ClipWord[];
  wordsStatus: "available" | "unavailable";
  wordsDescribe: "this-file" | "original-performance";
  approved: boolean;
}


/** #1716: what happened about neighbours on ONE take. MIRROR of
 *  QcTakeNeighbours in convex/lib/workflow/qcTakes.ts — exodus compiles
 *  standalone (tsconfig rootDir ".") and cannot import the canonical type. */
export type ClipQcTakeNeighbours =
  | { state: "not-applicable" }
  | { state: "not-attached" }
  | { state: "none-accepted" }
  | { state: "attached"; scenes: number[] };


/** #1716: one take of a clip. MIRROR of QcTake in
 *  convex/lib/workflow/qcTakes.ts. `kind` stays a plain string union of what
 *  the server sends today; an older CLI reading a newer record is why every
 *  field here is read, never re-derived. */
export interface ClipQcTake {
  kind: "take" | "soft-retry";
  failCodes: string[];
  warnCodes: string[];
  neighbours: ClipQcTakeNeighbours;
  /** The checker's own words. Admin-only, exactly like ClipFinding.judgeDetail
   *  (#1784), and never written into a pull manifest. */
  judgeWording?: { code: string; wording: string }[];
  /** #2520: what the transcript heard on a take whose words failed. Admin-only
   *  like `judgeWording`, and never written into a pull manifest. */
  heardText?: string;
}


export interface ClipQc {
  verdict: "pass" | "fail";
  attempts: number;
  /** #1711/#1714: the accepted neighbour scenes this take was judged against
   *  for continuity. Absent on a scene that is never compared (a cutaway, a
   *  demo scene, a run with no locked set); empty when it is compared and
   *  nothing was attached to the shipped take. */
  neighbours?: number[];
  /** #1716: every take, first take first, `takes.length === attempts`. Absent
   *  on a clip recorded before that ticket — which reads as "no history
   *  recorded for this clip", never as an empty list. */
  takes?: ClipQcTake[];
}


export interface ClipFinding {
  check: string;
  code: string;
  severity: "fail" | "warn";
  detail: string;
  /** #1784: the checker's own words, and the severity it gave before the
   *  identity rule forced a fail. Admin-only: shown by `status`, never written
   *  into a pull manifest. */
  judgeDetail?: string;
  judgeSeverity?: "fail" | "warn";
  speechIssue?: SpeechSummary["issues"][number];
}


/** #3955: the idea a re-planned B-roll clip was made from. A module run withholds the prompts. */
export interface ReplannedIdea {
  framePrompt?: string;
  videoPrompt?: string;
  imageUrl: string;
}


/** A SUBSET of the server's artifact union (convex/tables/workflowNodeArtifact.ts): exodus compiles
 *  standalone (tsconfig rootDir ".") and cannot import the canonical type. */
export type ArtifactSubset =
  | { type: "storyboard"; storyboard?: unknown; storyboardJson?: string }
  | { type: "frames"; frames?: Array<{ sceneIndex: number; imageUrl?: string }> }
  | {
      type: "image";
      imageUrl?: string;
      storageId?: string;
      anchor?: "set-plate" | "product-sheet" | "filled-plate" | "product-plate" | "layout-plate" | "animal-plate";
      /** #2868: a filled plate's objects, as their lines read. */
      holds?: string[];
      /** #3080: a filled plate drawn with its holder's lid closed. */
      lid?: "closed";
      /** COP-6: a layout plate's camera: "wide" or "seat:<characterId>". */
      camera?: string;
      /** COP-6: a cast member's view from another angle, on its own row in the cast band. */
      view?: "side" | "back" | "three-quarter";
    }
  | {
      type: "video";
      sceneIndex?: number;
      videoUrl?: string;
      durationSec?: number;
      words?: ClipWord[];
      qc?: ClipQc;
      final?: boolean;
      /** COP-312: on a final cut, the app made it (written only by the worker's attach, scout auto-cut.ts). */
      autoCut?: boolean;
      /** #1708: the cast voice was applied over the generated voice. */
      revoiced?: boolean;
      /** #1708: the clip was trimmed to its spoken words. */
      speechTrimmed?: boolean;
      /** #801: off-script speech was cut from the end of the clip. */
      tailTrimmed?: boolean;
      /** #1858: the generator's own file, kept on record when the voice pass
       *  replaced the clip file. */
      rawStorageId?: string;
      /** #2299: the clip was redone voice first. */
      voiceMode?: "voice-first";
      /** #2534: voice first was asked, but these made-up names kept the redo the usual way. */
      voiceFirstBlockedBy?: string[];
      /** #2692: the finished take's median speaking pitch (Hz) and how it was read. */
      voicePitchHz?: number;
      voicePitchMethod?: string;
      /** #3955: a re-planned B-roll shot: the idea and picture this clip was made from. */
      replannedIdea?: ReplannedIdea;
      /** Kind setting voiceLock: whether each speaker's turn was re-voiced into their pinned voice
       *  (video/lib/voiceLock.ts VoiceLockRecord). Absent unless the kind turns voiceLock on. */
      voiceLock?: unknown;
      /** COP-273 P4f: the clip is one video call of one to three sung lines: the call's first scene, where this
       *  scene's lines start in the call's stretch of the song and how long they last (s). Absent on every other clip. */
      songCall?: SongCallInPoint;
      /** Already-paid alternate takes of this scene the run kept on file. Absent on older runs. */
      availableTakes?: StoredTake[];
      /** COP-383: a One-take take's face, as parts of its frame (video/lib/faceBox.ts). Absent: none found or looked for. */
      faceBox?: FaceBox;
    }
  | {
      type: "audio";
      sceneIndex?: number;
      audioUrl?: string;
      durationSec?: number;
      /** #1689: narration word timings, seconds from the start of this track. */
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
    }
  | { type: "text" | "primer" | "session" | "document" };


/**
 * #1902: the record of what happened to a storyboard step that failed, as the
 * server composed it (convex/lib/workflow/planFailure.ts). `lines` is the
 * member-facing copy, authored THERE and printed verbatim here, because the run
 * page prints the same strings — that is how the two surfaces cannot word one
 * failure differently.
 *
 * Every field but `lines` is tolerant: `kind` stays a plain string so a new kind
 * the server starts sending does not break a CLI that shipped before it, and the
 * counts are optional so an older or fuller record still parses. Absent on a
 * step that did not fail, and on every backend older than this field.
 */
export interface PlanFailureRecord {
  kind: string;
  partsTotal?: number;
  acceptedParts?: number;
  acceptedScenes?: number;
  failedPart?: number;
  /** The contract violations, which are the tail of `lines` on a "rejected" record. */
  reasons?: string[];
  lines: string[];
}


export interface VideoRunNode {
  nodeId: string;
  kind: string;
  status: "idle" | "running" | "done" | "failed" | "skipped" | "out-of-scope";
  error?: string;
  /** A member-safe note on a step that still finished (the dashboard shows it on the step). */
  warning?: string;
  /** #1902: what happened when this step failed, in words a member can read. */
  planFailure?: PlanFailureRecord;
  /**
   * COP-295: the failed step's own mark (scout member-stop.ts, workflowNodeRuns.memberStop): the sentence a member
   * reads, and whether a retry can help. Absent on a step that did not mark its stop, and from older servers.
   */
  memberStop?: MemberStopMark;
  /** #1902: there is a rejected draft on file that this caller may read. The
   *  server sends it to entitled callers only, and sends NOTHING otherwise — an
   *  absence here is a plain absence, never "there is something you may not
   *  see". */
  hasRejectedDraft?: boolean;
  outputs?: ArtifactSubset[];
  /** #2266: scenes of this step with nothing delivered, read by the server off
   *  the same ledger and outputs its warning is built from. `pictureRefused`
   *  marks a scene whose picture the video service refused, which a clip redo
   *  alone cannot fix. Absent when none are missing, and on older backends. */
  missingScenes?: MissingScene[];
  /** #2616: scenes the app is still redoing on its own: the automatic word,
   *  picture and missing-scene redos, and a redo a customer asked for. Absent
   *  when none are, and on older backends. */
  autoRedoScenes?: number[];
  /** #3088: why each of those scenes is being redone, as a clause that reads
   *  after "because". Absent alongside `autoRedoScenes`, and on older backends. */
  autoRedoReasons?: AutoRedoReason[];
}


/** COP-295: a failed step's member sentence, and whether a retry of that step can go another way. */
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


/** The park vocabulary of BUILDER checkpoints. A video gate is none of them, so
 *  the presence of any one of these rules a video gate out. */
export type BuilderPauseReason = "taste" | "repair" | "slots" | "call" | "checkpoint";


export interface PullCastLockMember {
  characterId: string;
  name: string;
  look?: string;
  /** The front still first; COP-6: then the member's views from other angles, each naming its view. */
  identityRefs?: Array<{ storageId?: string; imageUrl?: string; view?: string }>;
}


export interface PullCastLock {
  mintedAt: number;
  styleSlug?: string;
  cast: PullCastLockMember[];
}


/** COP-273 P3: what the stop after a sung video's first part says (convex/lib/workflow/pilotStop.ts SongPartStop). */
export interface SongPartStop {
  scenes: number[];
  firstSec: number;
  untilSec?: number;
  rest: { aboutUsd: number; mostUsd: number } | null;
  /** The first part's rough cut, its clips with the song under them (the worker's, no paid call). Its stored file's
   * address, which the CLI never prints (COP-375): classifyRun turns it into previewReady. */
  previewUrl?: string;
  /** The rough cut is ready on the video's page. */
  previewReady?: true;
  /** The worker could not make the rough cut: the clips are there, each without the song. */
  previewFailed?: true;
  /** What this video has cost so far, from its own books: checks and text calls included, not the member's bill. */
  spentUsd?: number;
  /** The rough cut on record is of other clips (a redo at the stop made a new clip): it is not offered. */
  previewStale?: true;
}


export interface VideoRun {
  _id: string;
  launchDoor?: "template";
  status: string;
  isTerminal: boolean;
  error?: string;
  /** #1081/#1857: what the run has spent, the server's own roll-up (a live run's is summed from its rows at read time);
   *  absent when nothing is recorded. `costScope` says whether it is the last word or the figure so far. */
  costUsd?: number;
  costScope?: "soFar" | "final";
  /** #4582: the estimate shown before the paid start; absent on a run that kept none (older runs, One-take, templates). */
  estimateUsd?: number;
  /** #4582: the stop at the estimate (spendAskLines). Absent from older servers. */
  spendAsk?: { sentence: string };
  spendWentOn?: { sentence: string };
  spendStopped?: { at: number; sentence?: string };
  /** Stop 4: "pilot" is the pilot clip's park, on the final-watch Video step but not the final watch. */
  pauseReason?: BuilderPauseReason | "pilot";
  pausedNodeId?: string;
  /** Stop 4: the scenes the pilot clip made, and its approval. Absent on every run without a pilot. */
  pilot?: { sceneIndexes?: number[]; approvedAt?: number };
  /**
   * COP-273 P3: parked after the first part of a sung video (convex/lib/workflow/pilotStop.ts songPartStopOf): its
   * scenes, where it ends on the song, and the rest's price that the approve must carry. Absent at every other stop.
   */
  songPartStop?: SongPartStop;
  /**
   * COP-273 P7 stage 3 fix (M1): present only on a run that films one video call for one to three sung lines
   * (convex/workflows.ts getRun, songCallsOfRunView: Luke's picture flow and a frozen price that covers calls, the same
   * gate on which the server refuses a clip's redo, songCallSceneRedoRefused). Read only for whether it is there.
   */
  songCalls?: object;
  /** A prepared paid operation is waiting for an exact-request approval, not a final-cut upload. */
  requestQuotePending?: boolean;
  templateAudition?: TemplateAudition;
  /** The run's frozen sourceEditMap setting: its first cut keeps a measured map, and its pull reads the lineage. */
  sourceEditMap?: true;
  /** The run's frozen blockingMap setting: its storyboard stop shows the floor plan as a map (exodus video map). */
  blockingMap?: true;
  nodes: VideoRunNode[];
  /** #1883: the approval stop a still-running run is headed for. Server-decided. */
  pauseAhead?: WorkflowRun["pauseAhead"];
  /**
   * COP-393 (convex videoRunView.ts endCardForCli): `endCardAsked`, the run's lock asks for an end card; `endCard`, at
   * the storyboard stop, the card the board drew, or why none was drawn, or that it was dropped, as the member's view
   * carries it; `endCardAfter`, once the video is cut, the one line about it. Each absent when the lock asks for no
   * card, and from older servers.
   */
  endCardAsked?: true;
  endCard?: StopEndCard;
  endCardAfter?: { state: string; line: string };
  /** B-roll, inserts and overlays: at the storyboard stop, the plan's list and its code (videoRunView.cutawaysForCli). */
  cutaways?: StopCutaways;
  /** In place of `cutaways`: the one sentence of a plan that cannot be read. */
  cutawaysUnread?: string;
  /**
   * B-roll, inserts and overlays (convex videoRunView.ts cutawayLinesForCli): once the video is cut, the film record's
   * lines of the run's plan, the same the member's view carries. Absent on a run that froze no plan, and from older
   * servers.
   */
  cutawayLines?: FilmCutawayLines;
  castLock?: PullCastLock | null;
  /**
   * #1869: whose saved format rules this run followed (`runProvenance`). Read
   * as-is and written straight into the pull manifest — it is names, ids and a
   * version, never the rules themselves. Absent on a run that followed none and
   * on every backend older than #1869.
   */
  provenance?: RunProvenance;
  /**
   * #2247: whether this run has a music bed, as the run itself reports it.
   * Absent on every backend older than #2247 and on runs started before it —
   * and an absence is "nobody recorded it", never "off". A run that predates
   * the field had a bed whenever its Show said so, which is not knowable here.
   */
  musicBed?: boolean;
  /**
   * #5059: a run whose saved sheet has a Music row (One-take's): the row, and once the app's cut is the run's film,
   * whether that film holds the music (video/lib/sheetFinish.ts sheetMusicOfRun). The app's cut makes and lays this
   * music itself, so it is never the bed above. Absent on every other run and on backends older than #5059.
   */
  sheetMusic?: SheetMusicState;
  /** #2282: the video model and voice mode a paste-a-script run used. Absent on
   *  every other run and on backends older than #2282. */
  videoChoice?: RunVideoChoice;
  /** Frozen song voice ownership, exposed without the server-only format payload. */
  songAsVoice?: true;
  /** Actual selected/kept song master, not merely the format's song intent. */
  heldSong?: true;
  /** COP-273 S5: a sung run (songAsVoice) that holds no song; the worker does not cut it, a member's own cut may. */
  songMissing?: true;
  /** Explicit template ambience selection; absent on historical/non-template runs. */
  roomTone?: boolean;
  /** #3304: the Frame and Pacing a paste-a-script run asked for. Absent means
   *  Single frame and Natural, and on backends older than #3304. */
  shots?: RunShots;
  /** #2587: the app's one-time verdict on approving a paste-a-script run's
   *  storyboard itself. Absent on a run the member chose to review by hand, on
   *  every other kind of run, and on backends older than #2587. */
  storyboardAutoApproval?: { outcome: "approved" | "held"; at: number; reason?: string };
  /** The saved workflow this run executed (`projectRun`, convex/workflows.ts). */
  workflowId?: string;
  /**
   * #4257: the scenes the app's final cut is held for at the final watch, each
   * waiting on a keep or a remake. Absent otherwise, and from older backends.
   */
  cutHeldScenes?: number[];
  /**
   * COP-312: where the app's own cut of this run stands while it is parked at its final watch (convex workflows.ts
   * getRun, lib/video/autoCut.ts appCutOf): "making" while the app joins the takes, or waits on a redo first;
   * "needs-person" when its cut gave up or a scene has no clip. Absent on a run whose cut its member makes, on any other
   * stop, once the app's cut waits for its member's sign-off, and from older backends.
   */
  appCut?: "making" | "needs-person";
  /**
   * COP-312: the run was started One-shot (convex workflows.ts projectRun). A cut attached to such a run signs it off by
   * itself (deliverAtFinalWatch "auto"), unless the sign-off is refused, and then the run stays at its final watch.
   */
  storyboardAutoApprove?: boolean;
  /** The module the run's workflow belongs to ("script-video" for the Video page, a swipe and a beta tester's run). */
  moduleKey?: string;
  /**
   * #4573: the app's last cut was refused and nothing answered it: why, in the member's words (convex workflows.ts
   * getRun). Absent otherwise, and from older backends.
   */
  cutFailure?: { sentence: string };
  /**
   * COP-300: the app's cut's check against its own sound, in the server's sentences (convex workflows.ts getRun).
   * Absent when the cut made none, and from older backends.
   */
  cutCheck?: string[];
  /** #1851: set only when the run's workflow row is module-owned, which is what
   *  a Show ad run is. The CLI is never told the `showId`, so this is the only
   *  thing here that tells a Show ad apart from a member's own workflow run. */
  moduleOwned?: boolean;
  /** #2598: the director's panel (`projectDirector`, convex/lib/director.ts).
   *  Absent on non-video runs and on backends older than #2598. */
  director?: RunDirector;
}


export interface RunDirector {
  on: boolean;
  /** This run's own switch. null follows the brand's setting. */
  runSetting: boolean | null;
  workspaceOn: boolean;
  status: "reviewing" | "waiting" | "done" | "stopped" | null;
  redosUsed: number;
  redoCap: number;
  spendUsd: number;
  spendCapUsd: number;
  log: { at: number; phase: "storyboard" | "final-watch"; text: string }[];
}


export function asVideoRun(data: unknown): VideoRun {
  const run = (data ?? {}) as VideoRun;
  return { ...run, nodes: Array.isArray(run.nodes) ? run.nodes : [] };
}


export interface NodeItem {
  nodeId: string;
  sceneIndex: number;
  itemKind: string;
  status: string;
  error?: string;
  attempt?: number;
  flagged?: boolean;
  /** COP-312: a person kept this clip as it is (exodus video keep, or the page's Keep it); it holds nothing since. */
  acceptedAsIs?: { at: number };
  findings?: ClipFinding[];
  speech?: SpeechSummary;
  /** #1870: the server's own verdict that this row has been "running" so long
   *  its worker must be dead. The threshold lives there and only there, because
   *  this package ships on its own release schedule. Absent on older backends,
   *  and absent means a running row is a running row. */
  staleClaim?: boolean;
  /** #1855: what this row's last redo did. `label` is the finished sentence,
   *  composed by the server and printed VERBATIM, because the run page prints
   *  the same string — that is how the two surfaces cannot word it differently.
   *  `outcome` stays a plain string on purpose: a new outcome the server starts
   *  sending must not break a CLI that shipped before it. Absent on a row never
   *  redone, and on every backend older than this field. */
  lastRedo?: {
    take: number;
    outcome: string;
    label: string;
    /** #2309: why a redo that errored failed. Absent on older backends. */
    reason?: string;
    /** #2535: a turned-down voice-first ask kept on the run's lane, and the names that kept it there. */
    voiceFirstBlockedBy?: string[];
    displacedHistory?: { title: string; lines: string[] };
  };
  /** Optional resolved media from listNodeItems (ledger clips + cast identity stills). */
  artifact?: ArtifactSubset;
}


export type RunStop =
  // #2616: `autoRedoScenes` is a final watch the app's own redo has not
  // finished with, so it is not ready to watch yet.
  | { at: "running"; stage: string; autoRedoScenes?: number[]; autoRedoReasons?: AutoRedoReason[] }
  // #1908: `showAd` is optional so a run snapshot taken before this shipped
  // still parses, and reads as the reduced block rather than crashing.
  | {
      at: "storyboard-gate";
      nodeId?: string;
      framesNodeId?: string;
      showAd?: true;
      /** #2587: why the app would not approve its own storyboard, as the
       *  server wrote it for the member. */
      heldReason?: string;
      /** The run's format shows the floor plan as a map at this stop. */
      blockingMap?: true;
      /**
       * COP-337: a Video-page run parked at its board itself with no pictures step (a One-take run's), so no picture is
       * drawn before this approval: what waits for the yes is the script and the voice. Read off the run's steps.
       */
      noPictureBeforeApproval?: true;
      /**
       * COP-351: on such a stop, the picture of the place its board drew before it, read by resolveStop off the board's
       * row: its address, or null when it didn't come out. Absent when the board drew none (a run from before) or the
       * rows were not read.
       */
      place?: { imageUrl: string | null; check?: { line: string } };
      /**
       * COP-273 P7 stage 4: a sung run filmed in calls, its run answer's `songCalls` as sent (convex/workflows.ts getRun):
       * no scene picture is drawn and none is redrawn on its own, so no frame redo is offered at this stop.
       */
      songCalls?: unknown;
      /**
       * COP-380: the face photo (when the sheet picked no face) and the product cut-out (when the product has a photo) its
       * board drew with the place, each read the same way off its own row of the board. COP-380 (C6): each with the line
       * its check left, read off its check row (`check`), absent when there is nothing to say.
       */
      face?: { imageUrl: string | null; check?: { line: string } };
      cutout?: { imageUrl: string | null; check?: { line: string } };
      /** COP-393: the end card the run's lock asked for, as the run read carries it (VideoRun.endCard). */
      endCard?: StopEndCard;
      /** B-roll, inserts and overlays: the plan's list and its code (VideoRun.cutaways); `--json` carries it here. */
      cutaways?: StopCutaways;
      /** In place of `cutaways`: the one sentence of a plan that cannot be read. */
      cutawaysUnread?: string;
    }
  // #2266: `missingScenes` is absent when every scene has a clip. `framesNodeId`
  // is the step whose stills a refused picture is redrawn on.
  // COP-312: `appMakesCut` is the server's word that the app is making this run's cut now (`appCut: "making"`).
  // `appCutOnRun`, filled by resolveStop from the rows, says the cut on the run is the app's own. `appOutdatesCut` says
  // the server's "making" also means any cut on the run is not one to keep (a script-video run, see appCutOutdates).
  // `redoingScenes`, filled by status from the rows (scenesBeingRedone), are the scenes being made again before that cut.
  // P7 stage 4 fix (S5): `songCalls`, a sung run filmed in calls (its run answer's `songCalls`), whose server refuses a
  // scene's clip or picture made again on its own.
  | { at: "final-watch"; missingScenes?: MissingScene[]; framesNodeId?: string; heldScenes?: number[]; heldTakes?: HeldTake[]; redoFaultScenes?: number[]; cutFailure?: string; appMakesCut?: true; appCutOnRun?: true; appOutdatesCut?: true; redoingScenes?: number[]; fromTemplate?: true; songCalls?: true }
  // Stop 4: the run stopped at its pilot clip and waits before the other clips.
  // `silentScenes` are pilot scenes the board gives no spoken line. `checks` is
  // filled by resolveStop from the scene rows; absent when they were not read.
  | { at: "pilot"; nodeId?: string; sceneIndexes: number[]; silentScenes?: number[]; checks?: PilotCheck[]; songPart?: SongPartStop; songCalls?: true }
  | { at: "request-quote" }
  | { at: "audition"; audition: NonNullable<VideoRun["templateAudition"]> }
  // Stop 2: parked at the picks box, waiting for the member's picks.
  | { at: "picks"; nodeId: string }
  | { at: "paused"; nodeId?: string; reason?: string }
  // #1687: a "repair" park rides the FAILED arm rather than a new one of its
  // own. A run parked for repair has a dead step in it — `wait` must exit
  // nonzero, `status` must say failed, and a retry is what fixes it. Every
  // consumer already treats `at: "failed"` that way, so the honest reading is
  // the default one; a separate arm would let any consumer that forgot about
  // it quietly call a dead run a success. `repair` only adds the detail that
  // this failure is a repair park, and `step`/`nodeId` name which step died.
  // #2168: `step` is therefore what makes the park retryable. Named ⇒ that step
  // died and `exodus workflow repair <run> retry` redoes it; absent ⇒ no step
  // in the list failed, the server refuses that retry, and only a fresh run
  // moves this ad on.
  // #3820: `workerStopped` is the one repair park with no dead step that the
  // retry still carries on: the worker went silent, and retry continues the
  // run from its first unfinished step.
  | {
      at: "failed";
      error?: string;
      repair?: true;
      nodeId?: string;
      step?: string;
      workerStopped?: true;
      /** COP-295: the dead step's own mark; `retry: false` means `exodus workflow repair <run> retry` cannot pass. */
      memberStop?: MemberStopMark;
    }
  | { at: "finished"; status: string };


/**
 * #1704: a stop with everything its wording needs. The final watch is the one
 * stop whose next step does not follow from the run alone — it depends on
 * whether a cut is already attached, and only the ledger knows that. So
 * `classifyRun` leaves that arm incomplete, `resolveStop` completes it, and
 * `stopLines` takes THIS type. A caller cannot render a final watch without
 * first saying which of its THREE states the run is in.
 *
 * `cutAttached: null` is "we could not find out" — the ledger read failed. It
 * is its own state on purpose: folding it into `false` is what made a run whose
 * cut IS uploaded tell the member to pull the pieces and upload a cut, which is
 * the exact contradiction this ticket exists to remove.
 */
export type ResolvedStop =
  | Exclude<RunStop, { at: "final-watch" }>
  | (Extract<RunStop, { at: "final-watch" }> & { cutAttached: boolean | null });


/** Stop 4: what one pilot scene's checks found, in the words `status` prints. */
export interface PilotCheck {
  sceneIndex: number;
  /** "made", "failed" (no clip to watch, `error` says why), or "making" (a redo is on its way). */
  clip: "made" | "failed" | "making";
  error?: string;
  /**
   * On a made clip, the word check: "no problem found", what it heard wrong, or why nothing was checked. Never "match":
   * a route that does not transcribe leaves no finding either, so an empty list proves no match.
   */
  words?: string;
  /** Each other check that failed on the clip, in its own words. Empty when none did. */
  failed: string[];
  /** Each check that could not run on the clip, in its own words. Empty when every check ran. */
  skipped: string[];
}


/** The clip checks' word findings, all named "speech-…" by the clip check. */
const SPEECH_CODE = /^speech-/;

/** A check that could not run on the clip (clip-qc.ts *_CHECK_SKIPPED_WARN). */
const SKIPPED_CODE = /-check-skipped$/;


/**
 * Stop 4: one pilot scene's check results, read off its clip row. `hasLine` is false for a scene the board gives no
 * spoken line, where the word check has nothing to hear; unknown when the board was not read.
 */
export function pilotCheck(sceneIndex: number, row: NodeItem | undefined, hasLine?: boolean): PilotCheck {
  if (!row) return { sceneIndex, clip: "failed", error: "No clip was made for this scene", failed: [], skipped: [] };
  if (row.status === "failed") {
    return { sceneIndex, clip: "failed", ...(row.error ? { error: row.error } : {}), failed: [], skipped: [] };
  }
  if (row.status !== "done") return { sceneIndex, clip: "making", failed: [], skipped: [] };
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


/** Stop 4: the pilot scenes the run's board gives no spoken line. Empty when the board can't be read. */
function pilotScenesWithoutLine(run: VideoRun, scenes: number[]): number[] {
  const artifact = run.nodes
    .flatMap((n) => n.outputs ?? [])
    .find((a): a is Extract<ArtifactSubset, { type: "storyboard" }> => a.type === "storyboard");
  let board: unknown = artifact?.storyboard;
  if (board === undefined && typeof artifact?.storyboardJson === "string") {
    try {
      board = JSON.parse(artifact.storyboardJson);
    } catch {
      return [];
    }
  }
  const boardScenes = (board as { scenes?: unknown } | undefined)?.scenes;
  if (!Array.isArray(boardScenes)) return [];
  return scenes.filter((n) => {
    const scene = (boardScenes as GateSceneCard[]).find((b) => b.sceneIndex === n);
    return scene !== undefined && !(scene.dialogue ?? []).some((d) => (d.line ?? "").trim().length > 0);
  });
}


/** Stop 4: the pilot's scenes, from the run's record, else from the clips its parked step settled with. */
function pilotScenesOf(run: VideoRun): number[] {
  if (run.pilot?.sceneIndexes?.length) return [...run.pilot.sceneIndexes].sort((a, b) => a - b);
  const parked = run.nodes.find((n) => n.nodeId === run.pausedNodeId);
  const scenes = (parked?.outputs ?? []).flatMap((o) =>
    o.type === "video" && typeof o.sceneIndex === "number" ? [o.sceneIndex] : [],
  );
  return [...new Set(scenes)].sort((a, b) => a - b);
}


const GATE_NODE_KINDS = new Set(["scene-frames", "storyboard"]);


function isAwaitingApproval(status: string): boolean {
  return status === "awaiting-approval" || status === "awaiting-review";
}


function parkedByBuilderCheckpoint(run: VideoRun): boolean {
  return run.pauseReason !== undefined;
}


function parkedAtStoryboardGate(run: VideoRun, pausedNode: VideoRunNode): boolean {
  return !parkedByBuilderCheckpoint(run) && GATE_NODE_KINDS.has(pausedNode.kind);
}


/**
 * COP-337: a Video-page run (its workflow is the Video page's module) parked at the board itself, with no pictures step
 * to run (every step of a run's graph has a row from its start, convex workflows.ts createRunRows), so nothing is drawn
 * before this approval. A board the check before pictures held, or a run parked before its pause point moved, still has
 * its pictures step and reads as before; so does a workflow of the builder, whose step is its Storyboard.
 */
function noPictureBeforeApproval(run: VideoRun, pausedNode: VideoRunNode): boolean {
  return (
    run.moduleKey === "script-video" &&
    pausedNode.kind === "storyboard" &&
    !run.nodes.some((n) => n.kind === "scene-frames" && n.status !== "out-of-scope")
  );
}


function parkedAtFinalWatch(run: VideoRun): boolean {
  return (
    !parkedByBuilderCheckpoint(run) &&
    run.nodes.some((n) => n.kind === "video" && n.status === "done")
  );
}


function heldReason(run: VideoRun): string | undefined {
  const verdict = run.storyboardAutoApproval;
  if (verdict?.outcome !== "held") return undefined;
  const reason =
    verdict.reason?.trim() ||
    "The app didn't approve this storyboard by itself because its checks found a problem.";
  // Judged once: a picture redone after this time is not counted in it.
  return `${reason} (checked ${new Date(verdict.at).toISOString()})`;
}


export function classifyRun(run: VideoRun): RunStop {
  if (run.status === "failed") return { at: "failed", error: run.error };
  if (run.isTerminal) return { at: "finished", status: run.status };
  if (isAwaitingApproval(run.status)) {
    // #3820: the sweep's park for a silent worker has no dead step to name.
    if (isWorkerStoppedPark(run)) return { at: "failed", repair: true, workerStopped: true };
    // #1687: a "repair" park is a FAILURE wearing a park's clothes. The
    // storyboard node died, its siblings were skipped, and the run stalled on
    // the collector waiting for someone to retry or skip — so the run status
    // says awaiting-approval and `pausedNodeId` points at the collector, which
    // made nothing and explains nothing. Read the dead step out of the node
    // list instead, and report the failure it actually is.
    if (run.pauseReason === "repair") {
      // COP-295: a step that said a retry cannot pass speaks for the run, whichever step failed first.
      const deadNode =
        run.nodes.find((n) => n.status === "failed" && n.memberStop?.retry === false) ?? run.nodes.find((n) => n.status === "failed");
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
    // Stop 4: ahead of the builder-checkpoint reading below, which would call it
    // a park that waits on someone and name no command.
    if (run.pauseReason === "pilot") {
      const sceneIndexes = pilotScenesOf(run);
      const silentScenes = pilotScenesWithoutLine(run, sceneIndexes);
      return {
        at: "pilot",
        ...(run.pausedNodeId ? { nodeId: run.pausedNodeId } : {}),
        sceneIndexes,
        ...(silentScenes.length ? { silentScenes } : {}),
        // Landing #5000 (COP-406): the rough cut's stored file address stays out of --json too.
        ...(run.songPartStop ? { songPart: songPartWithoutAddress(run.songPartStop) } : {}),
        ...(run.songCalls ? { songCalls: true as const } : {}),
      };
    }
    if (run.requestQuotePending === true) return { at: "request-quote" };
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
        ...(run.blockingMap === true ? { blockingMap: true as const } : {}),
        ...(noPictureBeforeApproval(run, pausedNode) ? { noPictureBeforeApproval: true as const } : {}),
        ...(run.songCalls ? { songCalls: run.songCalls } : {}),
        ...(run.endCard ? { endCard: run.endCard } : {}),
        // B-roll, inserts and overlays: the stop's list and its code (the run read's `cutaways`); absent with no plan.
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
        ...(run.appCut === "making" ? { appMakesCut: true as const } : {}),
        ...(appCutOutdates(run) ? { appOutdatesCut: true as const } : {}),
        // COP-344: a run from a template does not say its approve can't be undone (finalApproveLines).
        ...(run.launchDoor === "template" ? { fromTemplate: true as const } : {}),
        ...(run.songCalls ? { songCalls: true as const } : {}),
      };
    }
    return { at: "paused", nodeId: run.pausedNodeId, reason: run.pauseReason };
  }
  const active = run.nodes.find((n) => n.status === "running");
  return { at: "running", stage: active?.kind ?? "starting" };
}


/**
 * #1704: the ONE definition of "a cut is attached". The final-watch guidance,
 * the final-cut footer and the `hasFinal` field all read it, and `retry-clip`'s
 * "your uploaded cut will not include this" warning reads it too, so no surface
 * can decide a run has a cut by a rule of its own.
 */
export function hasAttachedCut(items: NodeItem[]): boolean {
  return items.some((i) => i.itemKind === "final" && i.status === "done");
}


/**
 * COP-277: a held scene that is a One-take take kept and held for its words, with the sentence its finding says. Such
 * a take is kept with `exodus video keep`; it cannot be made again on its own.
 */
export interface HeldTake {
  sceneIndex: number;
  sentence: string;
}


/**
 * COP-277: the held scenes whose clip carries a One-take hold finding (ONE_TAKE_HOLD_CODES), each with its sentence:
 * every hold finding's words, in the order the video step wrote them (a take kept after its second order failed may
 * also have left out words). Only the scene's latest clip row is read (highest attempt), as the server's
 * cutHeldScenesOf reads it, so an older row's finding never turns a drawing-fault hold into a take.
 */
export function heldTakesOf(scenes: readonly number[] | undefined, items: readonly NodeItem[] | null | undefined): HeldTake[] {
  if (!scenes?.length || !items) return [];
  return scenes.flatMap((sceneIndex) => {
    const said = holdSentenceOf(latestClipRow(items, sceneIndex));
    return said !== null ? [{ sceneIndex, sentence: said }] : [];
  });
}


/** The finding the cut's hold puts on a clip whose drawing fault outlived its one redo (scout artifact-check.ts). */
const FAULT_AFTER_REDO_CODE = "fault-after-redo";


/** COP-277: a scene's latest clip row (highest attempt), as the server's cutHeldScenesOf reads it. */
function latestClipRow(items: readonly NodeItem[], sceneIndex: number): NodeItem | undefined {
  return items
    .filter((i) => i.itemKind === "clip" && i.sceneIndex === sceneIndex)
    .reduce<NodeItem | undefined>((best, i) => (!best || (i.attempt ?? 0) >= (best.attempt ?? 0) ? i : best), undefined);
}


/** COP-277: every One-take hold finding's words on a clip row, in the order the video step wrote them; null with none. */
function holdSentenceOf(row: NodeItem | undefined): string | null {
  const said = (row?.findings ?? [])
    .filter((f) => ONE_TAKE_HOLD_CODES.includes(f.code) && f.detail.trim())
    .map((f) => f.detail.trim());
  return said.length > 0 ? said.join(" ") : null;
}


/**
 * COP-312: the One-take takes held by their own clip rows: the scene's latest clip row is made, flagged, not kept as it
 * is, and carries a hold finding. The video step writes that finding with the take, seconds before the app's cut task
 * writes `cutHeldScenes`, and the worker's assembly gate holds the app's cut for exactly these rows (scout auto-cut.ts
 * oneTakeHolds). A keep clears `flagged` (convex videoModule.ts keepFlaggedSceneAsIs), so a kept take is not one.
 */
export function flaggedHeldTakesOf(items: readonly NodeItem[] | null | undefined): HeldTake[] {
  if (!items) return [];
  const scenes = [...new Set(items.filter((i) => i.itemKind === "clip" && isPullSceneIndex(i.sceneIndex)).map((i) => i.sceneIndex))];
  return scenes
    .sort((a, b) => a - b)
    .flatMap((sceneIndex) => {
      const latest = latestClipRow(items, sceneIndex);
      if (!latest || latest.status !== "done" || latest.flagged !== true || latest.acceptedAsIs) return [];
      const said = holdSentenceOf(latest);
      return said !== null ? [{ sceneIndex, sentence: said }] : [];
    });
}


/** #1704: fill in the one fact `classifyRun` cannot see. `cutAttached` comes
 *  from `hasAttachedCut`, or is null when the ledger could not be read.
 *  COP-277: the scene rows also say which held scenes are One-take takes.
 *  COP-312: and, while no cut is on the run, which takes their own rows hold before the cut task names them. A hold
 *  holds only the app's cut, so with a cut on the run the rows name no held take of their own. */
export function resolveStop(
  stop: RunStop,
  cutAttached: boolean | null,
  items?: NodeItem[] | null,
): ResolvedStop {
  // Stop 4: the pilot's checks, off the same scene rows the grid prints.
  if (stop.at === "pilot") {
    if (!items) return stop;
    const clipOf = (sceneIndex: number) =>
      items.find(
        (i) => i.itemKind === "clip" && i.sceneIndex === sceneIndex && (!stop.nodeId || i.nodeId === stop.nodeId),
      );
    const hasLine = (n: number) => (stop.silentScenes?.includes(n) ? false : undefined);
    return { ...stop, checks: stop.sceneIndexes.map((n) => pilotCheck(n, clipOf(n), hasLine(n))) };
  }
  // COP-351: the picture of the place a One-take board drew before its stop, off the board's own row. COP-380: and the
  // face photo and the cut-out it drew with it, each off its own row.
  if (stop.at === "storyboard-gate") {
    if (!stop.noPictureBeforeApproval) return stop;
    const place = pictureAtStop(items, stop.nodeId, ONE_TAKE_BOARD_PLACE_LEDGER_INDEX, ONE_TAKE_BOARD_PLACE_CHECK_LEDGER_INDEX, ONE_TAKE_BOARD_PLACE_REDRAW_LEDGER_INDEX);
    const face = pictureAtStop(items, stop.nodeId, ONE_TAKE_BOARD_FACE_LEDGER_INDEX, ONE_TAKE_BOARD_FACE_CHECK_LEDGER_INDEX, ONE_TAKE_BOARD_FACE_REDRAW_LEDGER_INDEX);
    const cutout = pictureAtStop(items, stop.nodeId, ONE_TAKE_BOARD_CUTOUT_LEDGER_INDEX, ONE_TAKE_BOARD_CUTOUT_CHECK_LEDGER_INDEX, ONE_TAKE_BOARD_CUTOUT_REDRAW_LEDGER_INDEX);
    return { ...stop, ...(place ? { place } : {}), ...(face ? { face } : {}), ...(cutout ? { cutout } : {}) };
  }
  if (stop.at !== "final-watch") return stop;
  const named = heldTakesOf(stop.heldScenes, items);
  const fromRows = cutAttached === false
    ? flaggedHeldTakesOf(items).filter((t) => !(stop.heldScenes ?? []).includes(t.sceneIndex))
    : [];
  const heldTakes = fromRows.length > 0 ? [...named, ...fromRows].sort((a, b) => a.sceneIndex - b.sceneIndex) : named;
  const heldScenes = fromRows.length > 0
    ? [...(stop.heldScenes ?? []), ...fromRows.map((t) => t.sceneIndex)].sort((a, b) => a - b)
    : stop.heldScenes;
  // #4721: which held scenes still carry the drawing fault their one redo left in; a scene whose clip row says otherwise
  // is held for the check it failed. A scene with no row read is left as the hold names it.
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
    ...(items && hasAppCut(items) ? { appCutOnRun: true as const } : {}),
  };
}


/**
 * COP-351: the picture of the place on the board's own row (the worker's ONE_TAKE_BOARD_PLACE_LEDGER_INDEX on the
 * parked storyboard step): its address when it was drawn, null when it didn't come out, undefined when the board has no
 * such row (it drew none: a run from before) or the rows were not read. COP-380: the face photo's and the cut-out's,
 * on their own rows (ONE_TAKE_BOARD_FACE_LEDGER_INDEX, ONE_TAKE_BOARD_CUTOUT_LEDGER_INDEX), read the same way.
 * COP-380 (C6): a drawn picture with the line its check left on its check row (`checkRow`, the worker's
 * ONE_TAKE_BOARD_CHECK_ROWS): the row's one warning with ONE_TAKE_PICTURE_CHECK_CODE, whose detail is the line the
 * run's page shows, word for word. None when the check left nothing to say, or there was no check. COP-380 landing: a
 * redraw that came out (`redrawRow`, the worker's ONE_TAKE_BOARD_REDRAW_ROWS) is the picture the board kept and the
 * check's line speaks of, so its address is the one given, when the line says it was drawn twice.
 */
function pictureAtStop(
  items: readonly NodeItem[] | null | undefined,
  boardNodeId: string | undefined,
  row: number,
  checkRow: number,
  redrawRow: number,
): { imageUrl: string | null; check?: { line: string } } | undefined {
  const drawnOn = (sceneIndex: number) => {
    const at = items?.find((i) => i.nodeId === boardNodeId && i.itemKind === "frame" && i.sceneIndex === sceneIndex);
    return at?.status === "done" && at.artifact?.type === "image" && at.artifact.imageUrl ? at.artifact.imageUrl : undefined;
  };
  const at = items?.find((i) => i.nodeId === boardNodeId && i.itemKind === "frame" && i.sceneIndex === row);
  const first = drawnOn(row);
  if (first) {
    const checked = items?.find((i) => i.nodeId === boardNodeId && i.itemKind === "recording" && i.sceneIndex === checkRow);
    const line = checked?.findings?.find((finding) => finding.code === ONE_TAKE_PICTURE_CHECK_CODE)?.detail?.trim();
    // The board kept the redraw only when the check's line says the picture was drawn twice (a redraw worse than the
    // first is not kept, and its line speaks of the first).
    const kept = line?.startsWith(ONE_TAKE_PICTURE_REDRAWN_WORDS) ? drawnOn(redrawRow) : undefined;
    return { imageUrl: kept ?? first, ...(line ? { check: { line } } : {}) };
  }
  if (at?.status === "failed") return { imageUrl: null };
  return undefined;
}


/**
 * COP-380 (C6): the code of the warning a picture's check row carries with the line the run's page shows under it. A
 * copy of video/lib/oneTakePictureChecks.ts ONE_TAKE_PICTURE_CHECK_FINDING_CODE: this package cannot import video/lib.
 */
export const ONE_TAKE_PICTURE_CHECK_CODE = "one-take-picture-check";


/**
 * COP-380 landing: how the line of a check whose picture the board kept from its redraw begins (oneTakePictureChecks.ts
 * oneTakePictureCheckLine), a copy for the same reason as the code above.
 */
export const ONE_TAKE_PICTURE_REDRAWN_WORDS = "Drawn twice";


/**
 * #4589 landing review: the app is making this run's cut, and so no cut on the run is one to keep: a cut on it is one a
 * redo outdated. The server's "making" says that only of a script-video run (convex lib/video/autoCut.ts appCutOf, which
 * returns early on a cut to keep only where customerSignsOffCut holds); on a member's own workflow launched from a form it
 * reads "making" even beside the app's fresh cut, which waits there for its approve, so such a run keeps its approve.
 */
export function appCutOutdates(run: Pick<VideoRun, "appCut" | "moduleKey">): boolean {
  return run.appCut === "making" && run.moduleKey === "script-video";
}


/** COP-312: a made final cut on the run is the app's own (`autoCut`, written only by the worker's attach). */
export function hasAppCut(items: readonly NodeItem[]): boolean {
  return items.some((i) => i.itemKind === "final" && i.status === "done" && i.artifact?.type === "video" && i.artifact.autoCut === true);
}


/**
 * COP-312: the app is making this run's cut now (`appCut` "making") and nothing else is named first: no scene is missing,
 * no take or scene is held, no refused cut, and the ledger was read. The run has no cut, or only the app's own, which a
 * redo outdated (the server no longer counts it as one to keep, and refuses its approve). A person's own upload is not
 * one: it waits for its approve. Status says the app makes the cut, and wait keeps waiting.
 */
export function appIsCutting(stop: ResolvedStop): boolean {
  return (
    stop.at === "final-watch" &&
    stop.appMakesCut === true &&
    !stop.missingScenes?.length &&
    !stop.heldScenes?.length &&
    !stop.cutFailure &&
    stop.cutAttached !== null &&
    (!stop.cutAttached || (stop.appCutOnRun === true && stop.appOutdatesCut === true))
  );
}


/**
 * #1704: the same resolution for a surface that polls the run and nothing else.
 * It reads the ledger ONCE, at the moment it has actually parked at the final
 * watch — not on every poll, and not at all for any other stop. A ledger read
 * that FAILS resolves to null, not false: these surfaces know the run is parked
 * and nothing else, and "waiting for a cut" is a claim, not a fallback.
 */
export async function resolveStopAtPark(
  stop: RunStop,
  runId: string,
  deps: Pick<VideoDeps, "get">,
): Promise<ResolvedStop> {
  if (stop.at !== "final-watch" && stop.at !== "pilot") return stop;
  const res = await deps.get(`${ITEMS_PATH}?runId=${encodeURIComponent(runId)}`);
  if (!res.ok) return resolveStop(stop, null);
  const items = (res.data as { items?: NodeItem[] }).items ?? [];
  return resolveStop(stop, hasAttachedCut(items), items);
}


const STAGE_WORDS: Record<string, string> = {
  brief: "reading the script",
  storyboard: "writing the storyboard",
  reference: "drawing the reference still",
  "scene-frames": "drawing one picture per scene",
  voiceover: "recording the voices",
  video: "rendering the clips",
  starting: "starting up",
};


export function stageWord(stage: string): string {
  return STAGE_WORDS[stage] ?? stage;
}


/** #1687: the same steps STAGE_WORDS names, as the SUBJECT of a sentence —
 *  "The storyboard failed", not "The writing the storyboard failed". */
const STEP_NAMES: Record<string, string> = {
  brief: "The script read",
  storyboard: "The storyboard",
  reference: "The reference still",
  "scene-frames": "The scene pictures",
  voiceover: "The voices",
  video: "The clips",
};


export function stepName(kind: string | undefined): string {
  if (!kind) return "A step in this run";
  return STEP_NAMES[kind] ?? `The ${kind} step`;
}


/** #1908: `exodus video flag` is refused on any run whose row carries no
 *  `showId` (`prepareStoryboardFlag`, convex/videoModule.ts). The CLI is never
 *  told showId, and `moduleOwned` is all it gets. At a storyboard gate the two
 *  facts agree. The only module-owned workflows that reach that gate are the
 *  Show ones (show-ad, and the show-setup founding ad), and both stamp showId
 *  at creation. copy-face, meme-rig and the organic moves have no storyboard or
 *  scene-frames node to park on. An absent marker means "not a Show ad", on
 *  purpose. */
export function isShowAd(run: Pick<VideoRun, "moduleOwned">): boolean {
  return run.moduleOwned === true;
}


/**
 * #1851, #2352: the ONE place the CLI composes a link to a run's review page.
 * It never links the /video page. A paste-a-script run is module-owned but has
 * no Show, and /video ignores `?ad=` while Shows are switched off, so that link
 * landed members on an empty page. Every run opens on its own workflow run page,
 * or on the canonical /runs/<id> forwarder when all the caller holds is a run id.
 */
export function reviewUrl(
  dashboardUrl: string,
  run: Pick<VideoRun, "_id" | "workflowId">,
): string {
  if (run.workflowId) return `${dashboardUrl}/workflows/${run.workflowId}/runs/${run._id}`;
  return `${dashboardUrl}/runs/${run._id}`;
}


/** "scene 3" / "scenes 3 and 5" / "scenes 1, 3 and 5". */
function scenesPhrase(scenes: number[]): string {
  if (scenes.length === 1) return `scene ${scenes[0]}`;
  return `scenes ${scenes.slice(0, -1).join(", ")} and ${scenes[scenes.length - 1]}`;
}


/**
 * #2266: the final-watch park while scenes have no clip. A scene whose picture
 * the video service refused gets the frame redraw first, because a clip redo
 * alone resends the picture that was refused.
 */
function missingSceneLines(
  missing: MissingScene[],
  framesNodeId: string | undefined,
  runId: string,
  runUrl: string,
  /** P7 stage 4 fix (S5): a run filmed in calls, whose server refuses a scene's clip or picture made again on its own. */
  songCalls = false,
): string[] {
  const scenes = missing.map((m) => m.sceneIndex);
  const lines = [
    `Parked: ${scenesPhrase(scenes)} ${scenes.length === 1 ? "has" : "have"} no clip yet, so the ad isn't complete.`,
  ];
  if (songCalls) lines.push(SONG_CALL_NO_ONE_SCENE);
  for (const { sceneIndex, pictureRefused } of songCalls ? [] : missing) {
    if (!pictureRefused) {
      lines.push(`Redo clip ${sceneIndex}:     exodus video retry-clip ${runId} --scene ${sceneIndex}`);
      continue;
    }
    lines.push(
      `Scene ${sceneIndex}'s picture was refused by the video service as too close to an existing character, so redraw it before redoing the clip.`,
    );
    lines.push(
      framesNodeId
        ? `Redraw frame ${sceneIndex}:  exodus video retry-frame ${runId} --node ${framesNodeId} --scene ${sceneIndex} --note "<what to change>"`
        : `Redraw frame ${sceneIndex}:  on the run page, ${runUrl}`,
    );
    lines.push(`Then redo clip ${sceneIndex}: exodus video retry-clip ${runId} --scene ${sceneIndex}`);
  }
  lines.push(
    "The ad can't be approved until every scene has a clip.",
    `Watch it here:   ${runUrl}`,
  );
  return lines;
}


/**
 * #4257: the app's cut is held for scenes whose drawing fault outlived its
 * redo. Keeping a clip as it is happens on the video's page only.
 * COP-277: a One-take take held for its words says its own sentence and is kept with `exodus video keep`; it is
 * never called a drawing fault and never offered `retry-clip`, which its run refuses.
 */
function heldSceneLines(
  scenes: number[],
  runId: string,
  videoPage: string,
  heldTakes: HeldTake[] = [],
  /** #4721: the held scenes whose one redo left a drawing fault in. Undefined (the rows were not read): all of them. */
  redoFaultScenes?: number[],
  /** P7 stage 4 fix (S5): a run filmed in calls: no scene is remade on its own (the keep stays). */
  songCalls = false,
): string[] {
  const takes = scenes.filter((scene) => heldTakes.some((t) => t.sceneIndex === scene));
  const faults = scenes.filter((scene) => !takes.includes(scene));
  return [...heldTakeLines(takes, heldTakes, runId, videoPage), ...(faults.length > 0 ? drawingFaultLines(faults, runId, videoPage, redoFaultScenes, songCalls) : [])];
}


/** COP-277: the One-take takes held for their words: each one's sentence, its keep, and where to watch it first. */
function heldTakeLines(takes: number[], heldTakes: HeldTake[], runId: string, videoPage: string): string[] {
  if (takes.length === 0) return [];
  const one = takes.length === 1;
  const phrase = scenesPhrase(takes).replace(/^scenes?/, (word) => (word === "scene" ? "take" : "takes"));
  return [
    `Held: ${phrase} ${one ? "was" : "were"} kept for you to watch, so the final video wasn't made.`,
    ...takes.map((scene) => heldTakes.find((t) => t.sceneIndex === scene)!.sentence),
    ...takes.map((scene) =>
      one
        ? `Keep it as it is: exodus video keep ${runId} --scene ${scene}`
        : `Keep take ${scene} as it is: exodus video keep ${runId} --scene ${scene}`,
    ),
    `${one ? "Watch it first:  " : "Watch them first:"} ${videoPage}`,
  ];
}


function drawingFaultLines(scenes: number[], runId: string, videoPage: string, redoFaultScenes?: number[], songCalls = false): string[] {
  const one = scenes.length === 1;
  // #4721: only a scene whose one redo left its fault in was made again; any other was held for the check it failed.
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
      : scenes.map((scene) =>
          one
            ? `Remake it:        exodus video retry-clip ${runId} --scene ${scene}`
            : `Remake scene ${scene}:   exodus video retry-clip ${runId} --scene ${scene}`,
        )),
    // COP-277: the keep the page's "Use as-is" makes, from here.
    ...scenes.map((scene) =>
      one ? `Keep it as it is: exodus video keep ${runId} --scene ${scene}` : `Keep scene ${scene} as it is: exodus video keep ${runId} --scene ${scene}`,
    ),
    `Or on the video's page: ${videoPage}`,
  ];
}


/**
 * Stop 4: the pilot's lines, in section-3 order: what was made, where to watch, what each check found, the two
 * commands. A failed pilot says so and names its scene in the redo. Every failed or skipped check prints, so nothing
 * about the clip is approved unseen.
 */
function pilotLines(stop: Extract<RunStop, { at: "pilot" }>, runId: string, runUrl: string): string[] {
  if (stop.songPart) return songPartLines(stop, stop.songPart, runId, runUrl);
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
  const label = (name: string, sceneIndex: number) =>
    one ? `${name}:`.padEnd(22) : `${name}, scene ${sceneIndex}: `;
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
    for (const detail of c.failed) lines.push(`${label("Check failed", c.sceneIndex)}${detail}`);
    for (const detail of c.skipped) lines.push(`${label("Check skipped", c.sceneIndex)}${detail}`);
  }
  const redoScene = failedScenes[0] ?? scenes[0];
  lines.push(
    `Redo it:              exodus video retry-clip ${runId} --scene ${redoScene ?? "<n>"} --note "<what is wrong>"`,
    `Make the other clips: exodus video approve ${runId}`,
  );
  return lines;
}


/** COP-273 P3: said at the stop after a first part, both sentences true whatever was made (the lead's ruling 9). */
export const SONG_PART_NOT_NOW =
  "Not now: nothing more is made or paid until you say yes. The song, the look and characters, the pictures and the first part's clips are paid.";

export const SONG_PART_LATER =
  "You can make the rest later from this video at the price it shows then, or start a new video, which pays again from the start.";

export const SONG_CALL_FIRST_PART_NOT_MADE =
  `A clip of this video's first part was not made, and a clip of this video can't be filmed again on its own, so the rest will not be filmed. ${SONG_CALL_NEW_VIDEO}`;


/** A first part's stop as --json prints it: whether its rough cut is ready, never the stored file's address. */
function songPartWithoutAddress(part: SongPartStop): SongPartStop {
  const { previewUrl, ...rest } = part;
  return { ...rest, ...(previewUrl ? { previewReady: true as const } : {}) };
}


/**
 * COP-273 P3: the stop after a sung video's first part, in section-3 order: what was made and where to watch it, each
 * clip's failed or skipped check (a sung clip has no spoken line, so no word check is printed), the rest's price, the
 * commands, and what "not now" means.
 */
function songPartLines(stop: Extract<RunStop, { at: "pilot" }>, part: SongPartStop, runId: string, runUrl: string): string[] {
  const checks = stop.checks ?? [];
  const failedScenes = checks.filter((c) => c.clip === "failed").map((c) => c.sceneIndex);
  const n = part.scenes.length;
  const until = part.untilSec !== undefined ? `the song's first ${Math.round(part.untilSec)} s` : "the song's first part";
  const lines = [
    failedScenes.length
      ? `Run ${runId}'s first part has a clip that was not made (${scenesPhrase(failedScenes)}) and is waiting for you.`
      : `Run ${runId} made the first part: ${n === 1 ? "1 clip" : `${n} clips`}, ${until} (${scenesPhrase(part.scenes)}), and is waiting for you.`,
    // Landing #5000 (COP-406): the page, never the rough cut's stored file address (COP-375's rule).
    `Watch it here:        ${runUrl}`,
    ...(part.previewReady
      // Landing #5003: the run page does not draw the first part's stop or its rough cut yet (#5002's COP-406), so the
      // line never says it does.
      ? ["Its rough cut with the song is made, but the dashboard does not show it yet."]
      // COP-273 P4f cut (C3): the worker makes the rough cut only of every first-part clip, never with one missing.
      : failedScenes.length
        ? ["There is no rough cut with the song: it is made only when every clip of the first part is made."]
        : part.previewStale
        ? ["There is no rough cut of the first part's clips as they are now: each clip is made without the song, which is laid under them in the cut."]
        : part.previewFailed
          ? ["Its rough cut with the song could not be made: each clip is made without the song, which is laid under them in the cut."]
          : ["Each clip is made without the song: the song is laid under them in the cut."]),
  ];
  for (const c of checks) {
    if (c.clip === "failed") lines.push(`Clip failed, scene ${c.sceneIndex}: ${c.error ?? "no clip was made"}`);
    else if (c.clip === "making") lines.push(`Clip, scene ${c.sceneIndex}: still being made, not checked yet`);
    else {
      for (const detail of c.failed) lines.push(`Check failed, scene ${c.sceneIndex}: ${detail}`);
      for (const detail of c.skipped) lines.push(`Check skipped, scene ${c.sceneIndex}: ${detail}`);
    }
  }
  const redoScene = failedScenes[0] ?? part.scenes[0];
  // P7 stage 3 fix (M1): a run filmed in calls has no redo of one clip (convex/workflows.ts retry, songCallSceneRedoRefused),
  // and with a clip of its first part not made its rest is refused (the approve, SONG_CALL_FIRST_PART_NOT_MADE): the
  // server's own sentence then stands for the rest, the redo and "later".
  if (stop.songCalls && failedScenes.length > 0) {
    lines.push(SONG_CALL_FIRST_PART_NOT_MADE, SONG_PART_NOT_NOW);
  } else {
    lines.push(
      part.rest
        ? `The rest:             about $${part.rest.aboutUsd.toFixed(2)}, at most $${part.rest.mostUsd.toFixed(2)}, paid only when you say yes to it.`
        : "The rest:             its price can't be worked out, so it can't be made: start a new video with the whole song.",
      stop.songCalls
        ? `A clip of this video can't be filmed again on its own. ${SONG_CALL_NEW_VIDEO}`
        : `Redo a clip:          exodus video retry-clip ${runId} --scene ${redoScene ?? "<n>"} --note "<what is wrong>"`,
      ...(part.rest ? [`Make the rest:        exodus video approve ${runId} --max-usd ${part.rest.mostUsd.toFixed(2)}`] : []),
      SONG_PART_NOT_NOW,
      SONG_PART_LATER,
    );
  }
  lines.push(
    // Fix round 2: what the run's own books hold, said apart from the rest's price: not the member's bill.
    ...(part.spentUsd !== undefined ? [`So far this video has cost $${part.spentUsd.toFixed(2)} to make, checks and text calls included.`] : []),
  );
  return lines;
}


/** `videoPage` is the run's page under Video (customerRunPage), where a held clip is kept as it is. */
export function stopLines(stop: ResolvedStop, runId: string, runUrl: string, videoPage: string): string[] {
  if (stop.at === "picks") {
    return [
      "Parked: the run is waiting for your picks. Nothing is planned or filmed until every slot has one.",
      `See them:   exodus video picks ${runId}`,
      `Pick:       exodus video pick ${runId} --face <who>=<n> --voice <who>=<n> --room <place>=<n>`,
      `Watch it here:   ${runUrl}`,
    ];
  }
  if (stop.at === "pilot") return pilotLines(stop, runId, runUrl);
  if (stop.at === "request-quote") return [
    "Parked: final provider requests are prepared; the unapproved paid operations have not been sent.",
    `Review the exact requests and prices: exodus video quote ${runId}`,
    `Approve the reviewed identities: exodus video approve ${runId} --request-quote <reviewSha256>`,
  ];
  if (stop.at === "audition") return [
    `Planned audition scenes: ${stop.audition.sceneIndexes.join(", ")}. Watch on ${runUrl}; the remaining batch is held.`,
    stop.audition.invalidated ? "The inputs changed. Start a new run; the old audition cannot approve new inputs."
      : stop.audition.retryBlocked ? AUDITION_RESTART_REASON
      : stop.audition.ready ? `Accept after watching: exodus video approve ${runId} --audition ${stop.audition.digest}`
      : `Approve another paid attempt for failed audition takes only: exodus video approve ${runId}. Completed takes are kept; the remaining batch stays held.`,
  ];
  if (stop.at === "storyboard-gate") {
    // COP-375: the video's page shows the pictures drawn before the stop (run-storyboard.tsx); their own addresses are
    // never printed.
    const pictures = stop.noPictureBeforeApproval ? stopPictureLines(stop, videoPage || runUrl) : [];
    // COP-393: the end card the lock asked for, named among what waits only when one is shown, and its lines.
    const card = stop.endCard?.state === "ready" ? ["the end card"] : [];
    // COP-470 part 14: the team's CLI keeps the card's check line; a member's has none.
    const cardLines = endCardLines(stop.endCard, runId, videoPage || runUrl, { check: true });
    // B-roll, inserts and overlays: with a plan, the stop's list, its code and the approve that carries it, as the
    // storyboard prints it (cutawayLines), in place of the plain approve, which the server refuses without the code.
    const plan = stop.cutaways;
    // A plan that cannot be read: the server's one sentence, and the plain approve (the server asks no code then).
    const planned = (approve: string) => (plan ? cutawayLines(plan, runId, { approve }) : [...cutawayUnreadLines(stop), approve]);
    const lines = [
      ...(stop.heldReason ? [stop.heldReason] : []),
      // COP-337: the CLI cannot tell whether a person was picked on the sheet (the run read does not say), so it names
      // the script and the voice; the run page shows the picked person. COP-351: and the place, with the picture its board
      // drew before the stop, read off the board's row; a run from before reads as COP-337 left it. COP-380: and the face
      // photo and the cut-out the board drew with it, each off its own row.
      ...(pictures.length > 0
        ? [
            `Parked: ${listedWords(["the script", ...pictures.map((picture) => `the ${picture.noun}`), ...card, "the voice"])} are waiting for your yes. No take is filmed before you approve.`,
            // COP-380 (C6): each picture with its check's line.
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
    // P7 stage 4: a sung run filmed in calls drew no scene picture and the server refuses one scene's redo
    // (convex/lib/workflow/songCallsView.ts songCallSceneRedoRefused): its calls' pictures in place of the redo.
    if (stop.songCalls) {
      // COP-375: the pictures by what they are, then the video's page that draws them (as the place's picture above).
      lines.push(...songCallStopLines(stop.songCalls, videoPage || runUrl));
    } else if (stop.framesNodeId) {
      lines.push(
        `Redo one frame: exodus video retry-frame ${runId} --node ${stop.framesNodeId} --scene <n>`,
      );
    }
    if (stop.blockingMap) lines.push(`See the rooms: exodus video map ${runId}`);
    return lines;
  }
  if (stop.at === "final-watch") {
    // #2266: a scene with no clip outranks every cut state below. "Every piece
    // is made" would be false, and the server refuses the approval anyway.
    if (stop.missingScenes?.length) {
      return missingSceneLines(stop.missingScenes, stop.framesNodeId, runId, runUrl, stop.songCalls === true);
    }
    if (stop.heldScenes?.length) return heldSceneLines(stop.heldScenes, runId, videoPage, stop.heldTakes, stop.redoFaultScenes, stop.songCalls === true);
    // #4573: the app's cut was refused and nothing has cut it since, so the run is not waiting on anything. Every attach
    // clears the refusal, so a cut still on the run is older than it: one a redo outdated, not one to approve.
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
    // #1704: the ledger read failed, so every command below would be a guess —
    // "upload a cut" to someone who already has one, or "approve" to someone
    // who has nothing to approve. Say what IS known, and name the one command
    // that looks again.
    if (stop.cutAttached === null) {
      return [
        "Parked: every piece is made.",
        `Couldn't check whether a cut is already uploaded. See where it stands: exodus video status ${runId}`,
        `Watch it here:   ${runUrl}`,
      ];
    }
    // COP-312: the app makes this run's cut now (the server's `appCut`), or makes it again after a redo outdated its own
    // cut, so there is nothing to pull, cut, upload or approve. Read status again in a minute.
    if (appIsCutting(stop)) {
      // #4589 landing review: a scene the app waits on is still being made, so not every piece is made yet.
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
    // #1704: the cut is in, so the next step is the approval — not the pull and
    // upload the member has already done. The redo road stays open in one line,
    // because the common case is that the cut is right. Nothing here promises
    // the approval will be allowed; the server decides that (#1856).
    if (stop.cutAttached) {
      // COP-319: the app's own cut is not the member's upload; a redo has the app make it again.
      if (stop.appCutOnRun) {
        return [
          "Parked: the app's cut is made and waiting for your approval.",
          `Approve it:      exodus video approve ${runId}`,
          // COP-344: what the final approve does, as under the uploaded cut's approve below.
          ...finalApproveLines(stop.fromTemplate === true),
          `Watch it here:   ${runUrl}`,
          // COP-319 review: a one-take take's redo is refused on the server (convex workflows.ts oneTakeSceneRedoRefused).
          "Changed your mind? A clip redo, where the run allows one, has the app make the cut again; a one-take take is filmed again only by a new run.",
        ];
      }
      return [
        "Parked: your cut is uploaded and waiting for your approval.",
        `Approve it:      exodus video approve ${runId}`,
        // COP-344: what the final approve does, under the command that does it.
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
    // #1687: a repair park names the step that died and offers the retry,
    // instead of the old "waiting on someone (repair)" — nobody was waiting,
    // and there was nothing to wait for.
    if (stop.workerStopped) {
      return [
        "The worker making this ad stopped partway. Finished steps are kept.",
        `Carry on from where it stopped: exodus workflow repair ${runId} retry`,
        `Or open the run:                ${runUrl}`,
      ];
    }
    if (stop.repair) {
      // #2168: the retry redoes the steps that FAILED, and the server refuses
      // it outright when none did. With no step named there is nothing to
      // retry, so say so plainly rather than offer a command that throws.
      if (!stop.step) {
        return [
          "This run stopped at a step that can't be picked back up from here.",
          "Start a fresh run to get this ad made.",
          `Open the run:        ${runUrl}`,
        ];
      }
      // COP-295: a step that marked its stop says why in the member's words, and a retry it said cannot pass is
      // never offered: the server would run it and stop the same way.
      if (stop.memberStop) {
        const lines = [`${stepName(stop.step)} stopped: ${stop.memberStop.sentence}`];
        if (stop.error && stop.error !== stop.memberStop.sentence) lines.push(`What the step said: ${withoutLinks(stop.error)}`);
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
  if (stop.autoRedoScenes?.length) return [autoRedoLine(stop.autoRedoScenes, stop.autoRedoReasons)];
  return [`Working: ${stageWord(stop.stage)}.`];
}


/**
 * #3088: scenes grouped by why they are being redone, each group placed by its
 * lowest scene. A scene the backend gave no reason for (an older backend)
 * gets no "because" rather than a guessed one.
 */
function autoRedoLine(scenes: number[], reasons: AutoRedoReason[] = []): string {
  const reasonOf = new Map(reasons.map((r) => [r.sceneIndex, r.reason]));
  const groups = new Map<string | undefined, number[]>();
  for (const scene of [...scenes].sort((a, b) => a - b)) {
    const reason = reasonOf.get(scene);
    groups.set(reason, [...(groups.get(reason) ?? []), scene]);
  }
  const one = scenes.length === 1;
  const clauses = [...groups].map(([reason, group], i) => {
    const own = i === 0 ? ` on ${group.length === 1 ? "its" : "their"} own` : "";
    return `${scenesPhrase(group)}${own}${reason ? ` because ${reason}` : ""}`;
  });
  const listed =
    clauses.length === 1
      ? clauses[0]
      : `${clauses.slice(0, -1).join(", ")}, and ${clauses[clauses.length - 1]}`;
  return (
    `Working: the app is redoing ${listed}. ` +
    `The ad isn't ready to watch until ${one ? "it lands" : "they land"}.`
  );
}


export interface RunVideoChoice {
  videoModel: string;
  videoModelLabel: string;
  voiceMode: string;
  voiceModeLabel: string;
}


/** #3304: the run's Frame ("pov") and Pacing ("jump-cuts", "long-take", "montage"). */
export interface RunShots {
  frame?: string;
  pacing?: string;
}


export function isPullSceneIndex(sceneIndex: number): boolean {
  return sceneIndex >= 0 && sceneIndex < HELPER_LEDGER_BASE;
}


export function scenePrefix(sceneIndex: number): string {
  return `scene-${String(sceneIndex).padStart(2, "0")}`;
}


/**
 * COP-273 P4f: where a scene sits in the one clip a video call made for one to three sung lines (scout clips.ts writes
 * it on the clip artifact of every scene the call covers): the call's first scene, where the scene's lines start in the
 * call's stretch of the song and how long they last, seconds (the cut fits the call's whole clip to that stretch).
 */
export interface SongCallInPoint {
  sceneIndex: number;
  fromSec: number;
  seconds: number;
  /** P4f cut fix 2 (S3): the seconds the call's clip was ordered at, when the clip says them; the cut fits from them. */
  orderedSec?: number;
}


/**
 * COP-375 landing: an error's text with every web link in it said as "a file's link". A download's or a step's error can
 * carry the address it failed on (fetch's "Failed to parse URL from …", a provider's message), and that address opens for
 * anyone who holds it.
 */
export function withoutLinks(text: string): string {
  // A sentence's own mark after a link (a colon, a full stop) stays the sentence's.
  return text.replace(/\b(?:https?|wss?):\/\/[^\s"'<>)\]]+/gi, (link) => `a file's link${/[.,:;!?]+$/.exec(link)?.[0] ?? ""}`);
}


interface GateSceneCard {
  sceneIndex: number;
  kind?: string;
  dialogue?: { speaker?: string; line?: string }[];
  voText?: string;
  durationSec?: number;
  frame?: { status?: string; imageUrl?: string; attempt?: number } | null;
}


/** What `--set`, `--clear` and `--from` add up to: the map the route wants. */
export type VoiceMap = Record<string, string | { voiceId: string; label?: string } | null>;


/** #5059: the CLI's copy of video/lib/sheetFinish.ts SheetMusicState (this package cannot import video/lib). */
export interface SheetMusicState {
  row: "off" | "on";
  /** Absent until the app's cut is the run's film. */
  inAppCut?: boolean;
}
