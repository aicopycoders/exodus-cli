import { AUDITION_RESTART_REASON, auditionPending, type TemplateAudition } from "../lib/template-audition.js";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { apiGet, apiPost, getDashboardUrl, type ApiResponse } from "../lib/client.js";
import { displayRunStatus, formatApiError } from "../lib/format.js";
import { isWorkerStoppedPark } from "../lib/runStatus.js";
import { missingRouteLine } from "../lib/route-support.js";
import { probeDurationSec } from "../lib/preflight.js";
import { findWorkspaceRoot } from "../lib/state.js";
import type { FlagOccurrence } from "../lib/args.js";
import { composeTemplateBrief } from "../lib/templateBrief.js";
import { scriptApprovalExpiresAt, scriptApprovalNeedsReview } from "../lib/script-approval.js";
import {
  ASSET_UPLOAD_POLICY,
  boardDrawsThePlaceFirst,
  pauseAheadLine,
  parseVoicesFlag,
  type RunProvenance,
  type WorkflowRun,
} from "./workflow.js";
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
  SET_OPTION_LEDGER_BASE,
} from "../lib/helperLedgerBase.js";
import { ONE_TAKE_HOLD_CODES } from "../lib/oneTakeHolds.js";
import { faceBoxOf, type FaceBox } from "../lib/faceBox.js";
import {
  customerAnswer,
  customerRunPage,
  listedWords,
  endCardLines,
  type StopEndCard,
  stopPictureLines,
  stopPictureText,
  customerStageIsWorking,
  finalApproveLines,
  finalApprovedLines,
  customerCutHeld,
  approveWaitingLines,
  waitingSceneLines,
  customerStageLines,
  customerStatusLines,
  customerStoryboardLines,
  cutawayLines,
  cutawayUnreadLines,
  filmCutawayLines,
  type FilmCutawayLines,
  openingLines,
  withItemsCode,
  type StopCutaways,
  customerVoicesLines,
  speechSummaryLines,
  type SpeechSummary,
  type CustomerFinal,
  type CustomerItem,
  type CustomerItems,
  type CustomerOk,
  type CustomerRun,
  type CustomerStart,
  type CustomerStoryboard,
  type StoryboardOpening,
  type CustomerVoices,
  type ScriptTidied,
  spendAskLines,
  onOwnDashboard,
  songCallStopLines,
  songCallsProblem,
  SONG_CALL_NEW_VIDEO,
  SONG_CALL_NO_ONE_SCENE,
  SONG_CALL_NO_SCENE_PICTURES,
  VOICE_RETRY_COST,
} from "./video-customer.js";
import { planSwipeCommand, runSwipePlan } from "./video-swipe.js";
import { runTemplateCommand } from "./video-template.js";
import { runTemplateReviewCommand } from "./video-template-review.js";
import { checksFlow } from "./video-checks.js";
import { isJobVerb, runJobCommand } from "./video-job.js";

const VOICE_MODES = ["native", "voice-first"] as const;
type VoiceMode = (typeof VOICE_MODES)[number];

function joinedOr(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} or ${items[items.length - 1]}`;
}

function joinedAnd(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** The kinds and looks `GET /api/v2/video/script-runs` hands the CLI. */
export type ScriptRunOptions = {
  conceits: { key: string; label: string; style?: { slug: string; label: string } }[];
  styles: { slug: string; label: string }[];
  /** #4852: kinds retired for this account, each with the server's own refusal of a start by its name. */
  retired?: { key: string; refusal: string }[];
};

/**
 * A usage line when `conceit` or `style` is not one the server offered, or
 * null when both are. The conceit is judged first. The words are the server's,
 * in the order it sent them.
 */
export function scriptRunPickProblem(
  options: ScriptRunOptions,
  conceit: string,
  style: string,
): string | null {
  const keys = options.conceits.map((row) => row.key);
  if (!keys.includes(conceit)) {
    const retired = options.retired?.find((row) => row.key === conceit);
    if (retired) return retired.refusal;
    return keys.length === 0
      ? "This Exodus server offers no kinds of ad yet."
      : `video start --conceit must be one of ${joinedOr(keys)}.`;
  }
  const slugs = options.styles.map((row) => row.slug);
  if (!slugs.includes(style)) {
    return slugs.length === 0
      ? "This Exodus server offers no looks yet."
      : `video start --style must be one of ${joinedOr(slugs)}.`;
  }
  return null;
}

function cantSayNames(names: readonly string[]): string {
  return `the recorded voice can't say ${joinedOr(names.map((n) => `"${n}"`))}`;
}

export const helpText = `
exodus video — make a video ad from a saved workflow, pull every piece, upload your cut

The dashboard makes the PIECES of an ad: the storyboard, one picture per scene,
one voice track per scene, one video clip per scene, and a music bed if you
asked for one with --music. It does
not make the finished ad. You pull the pieces to a folder, cut them together
with whatever editing tools you like, and upload the cut back.

The whole loop, in order:

  1. exodus workflow list
     Which workflows this brand has saved. A video workflow is one that makes
     ads.

  2. exodus workflow describe <workflowId|name>
     What that workflow needs before it can run, and what it gives back.

  3. exodus workflow run <workflowId|name> --input <field>=@script.txt --wait
     Starts the ad on your script and waits. It stops when the storyboard
     needs your yes. "describe" names the field your script goes in. You can
     also settle the voices here, at the launch, instead of at step 5 — the
     launch flags all live in: exodus workflow --help

     A format with a picks stop stops first, before anything is planned:
     exodus video picks <runId> [--out ./picks-<runId>]
       The faces, voices and rooms it drew for each person and place, by
       number and name. --out saves each as a file in that folder.
     exodus video pick <runId> --face <who>=<n> --voice <who>=<n> --room <place>=<n>
       Nothing is planned until every slot has a pick. A pick that leaves one
       open is saved and starts nothing.
     exodus video picks <runId> --redo face:<who> --note "<what to change>"
       Four new paid pictures for one face or room.

  4. exodus video storyboard <runId>
     The scene cards: what each scene says and whether its picture is drawn.
     The pictures are on the run's page, which it names. On a One-take run
     with the hook on, it also lists take 1's openings, numbered.

  5. exodus video voices <runId>
     Who is in the ad, which voice each one has, how the voices get applied
     and who pays. Add --set to give someone a voice, before any clip is made.

  6. exodus video approve <runId>          (looks right — keep going)
     Guided runs only. A One-shot run approves its own storyboard and stops
     here only when its checks find a problem.
     exodus video approve <runId> --opening <n> --openings <code>
       A One-take storyboard that lists openings: take 1 starts with
       opening n. Copy the line the storyboard prints, code and all.
       Without --opening, opening 1.
     exodus video approve <runId> --items <code>
       A storyboard that lists b-roll, inserts and overlays (in
       development, untested): the code it prints under them, so the yes
       is for the plan you read. Copy the line it prints.
     exodus video retry-frame <runId> --node <nodeId> --scene <n>
       Redo ONE still at the pixel gate. Neighbours stay. The gate holds.
     exodus video broll <runId>
       On a run started with --broll: the B-roll shots and the script lines.
       Add a shot on a line, move one, or remove one while the storyboard
       waits. Each change redraws only the pictures it changes, and every
       other picture stays as it was. Wait for it before you approve.
     exodus video quote <runId> [--private]
       A format that quotes its video requests stops before a prepared paid
       request, even on a One-shot run. Review its exact requests and prices here,
       then approve those same requests with --request-quote <reviewSha256>.
     exodus video approve <runId> --audition <digest>
       Native templates may hold the batch after filming planned audition takes.
       Watch those clips on the member page, then accept the digest printed by
       status. If the audition failed, plain approve authorizes another paid
       attempt only for unfinished audition takes; completed takes are kept.

     A format with a pilot clip makes one clip after this approval and stops
     again before the others. status prints the pilot's scene, whether its
     clip was made, and every check that failed or could not run. Redo it
     with retry-clip; approve again to make the other clips.
     A One-shot run makes every clip without stopping.

  7. exodus video status <runId>
     Where the run is and how each scene's clip turned out. If the storyboard
     failed, it also says which parts of it were accepted and why the next one
     was turned down.

     exodus video status <runId> --rejected-draft
       Prints the storyboard draft that was turned down. A record of what
       happened, thrown away by the system — never something to act on.

     exodus video checks <runId>
       How many checks ran on the video and how many passed, and what is
       wrong, was kept, fixed or noted, in plain words. An admin's key
       prints every saved answer whole.

  8. exodus video pull <runId> --out ./ad
     Writes every piece to that folder plus a manifest.json index.

     exodus video review <runId> --file ./cut.mp4 --accept | --reject
       [--resolve "<findingKey>|accepted-as-is|<why>" ...] [--disagree "<findingKey>|<your words>" ...]
       Record YOUR review of the final cut as it is now. It binds to that exact
       local file's bytes and filename; its hash must match the stored final cut.
       A different cut needs a new review. Give every critical finding a note; a
       finding still on the cut cannot be called fixed, and your disagreement is
       kept as you wrote it.
       --heard "<scene>|<observed speaker>|<term>|<what you heard>|accept|reject"
       records your own listen against the selected take's actual bytes. Repeat
       per watched term. The script's speaker and ASR are never a human listen.
       --heard-final "<observed speaker>|<term>|<what you heard>|accept|reject"
       listens to the exact final file instead, including its narration or Song.
       A scene-take listen is never reinterpreted as a final-file listen.

     exodus video song <runId>
       The Song master to listen to: its sha256s, lyric, coverage, and whether
       it can be approved at all. Never the audio bytes.
     exodus video song approve <runId> --master <masterSha256>
       Approve exactly the master you listened to (a changed one is refused).
     exodus video song import <runId> --file song.mp3 --lyric @lyric.txt --rights "<who owns it and consents>" [--from <s> --to <s>]
       Use your own recording as the Song. The rights statement is kept
       verbatim; the lyric is one line per scene, and a lyric line nobody can
       hear on the recording keeps it from being approved.

     exodus video retry-clip <runId> --scene <n>
       Redo ONE finished clip while the run waits for the cut, or redo the
       pilot clip while the run waits after it. Everything
       else stays. A --note steers the motion, never the words. Add
       --voice-first when the words came out wrong: the line is recorded in
       the character's own voice first, then the clip is made to match it.

     exodus video revoice <runId> --all
       Redo only the VOICE on clips that kept the video model's own voice
       (for example, the run had no ElevenLabs key when they were made). The
       picture stays, no new video is made, and a clip whose voice pass
       cannot finish is kept as it was. Use --scene <n> for one clip.

     exodus video keep <runId> --scene <n>
       Keep a held scene's clip as it is, as "Use scene N as-is" on the
       video's page does. It orders nothing. Once no scene is held, the app's
       own cut goes on and makes the final video.

     exodus video drop-shot <runId> --shot <n>
       Drop one of the extra shots a One-take storyboard planned, while it
       waits for the yes (status lists them), as "Drop" on the video's page
       does. It orders nothing; the shot is neither made nor cut in.

     exodus video drop-card <runId>
       Drop the end card a One-take storyboard drew, while it waits for the
       yes (status shows it), as "Drop" on the video's page does. It orders
       and refunds nothing; the video ends on the last word.

     exodus video drop-item <runId> --item <n> --items <code>
       Drop item n of the b-roll, inserts and overlays a storyboard
       planned (in development, untested), by its number and the code
       exodus video storyboard prints, while it waits for the yes. It
       orders and refunds nothing; the item is neither made nor laid.

     exodus video keep-going <runId>
     exodus video stop-here <runId>
       A video that reached the estimate it showed before the start stops
       and waits ("Waiting for you:" in status). Run one of these only on
       the member's own answer: keep-going films on (it asks again at the
       next whole estimate); stop-here orders nothing more.

  9. Make your cut from those files.

  10. exodus video upload <runId> --file cut.mp4
      Attaches your cut to the run and prints the page to watch it on. On a
      One-shot run the upload delivers the ad and you are done.

  11. Guided runs only: exodus video approve <runId>
      Or click Approve on the page from step 10. If you redid a clip after
      uploading, this stops and says which scenes changed. Upload a fresh cut,
      or add --approve-stale-cut to deliver the cut you already uploaded.

Usage:
  exodus video status <runId> [--rejected-draft] [--json]
  exodus video checks <runId> [--json]
  exodus video wait <runId> [--json]
  exodus video review <runId> (--accept | --reject) [--resolve "<key>|<accepted-as-is|waived>|<why>"] [--disagree "<key>|<words>"] [--grade <v>] [--media <v>] [--json]
  exodus video song <runId> [--out <dir>] [--json]
  exodus video song approve <runId> --master <masterSha256> [--json]
  exodus video song import <runId> --file <audio> --lyric <text|@file> --rights "<statement>" [--from <s> --to <s>] [--json]
  exodus video picks <runId> [--out <dir>] [--redo face:<who>|room:<place>] [--note "..."] [--json]
  exodus video pick <runId> [--face <who>=<n>] [--voice <who>=<n|name|id>] [--room <place>=<n>] [--style <key>] [--move <who>=<x>,<y>] [--note "..."] [--json]
  exodus video storyboard <runId> [--json]
  exodus video map <runId> [--place <place>] [--json]
  exodus video move <runId> --move <who>=<x>,<y> [--move ...] [--place <place>] [--note "..."] [--json]
  exodus video approve <runId> [--opening <n> --openings <code>] [--approve-stale-cut] [--json] [--items <code>]
  exodus video approve <runId> --max-usd <n> [--json]
  exodus video retry-frame <runId> [--node <nodeId>] --scene <n> [--note "..."] [--json]
  exodus video broll <runId> [--json]
  exodus video broll add <runId> --line <id> [--note "..."] [--json]
  exodus video broll move <runId> --scene <n> --line <id> [--note "..."] [--json]
  exodus video broll remove <runId> --scene <n> [--json]
  exodus video retry-clip <runId> --scene <n> [--node <nodeId>] [--note "..."] [--voice-first] [--json]
  exodus video revoice <runId> (--scene <n> | --all) [--node <nodeId>] [--json]
  exodus video keep <runId> --scene <n> [--json]
  exodus video drop-shot <runId> --shot <n> [--json]
  exodus video drop-card <runId> [--json]
  exodus video drop-item <runId> --item <n> --items <code> [--json]
  exodus video keep-going <runId> [--json]
  exodus video stop-here <runId> [--json]
  exodus video voices <runId> [--set <character>=<voice>] [--clear <character>] [--from <file.json>] [--json]
  exodus video voices [<runId>] --catalog [--json]
  exodus video pull <runId> --out <dir> [--json]
  exodus video upload <runId> --file <cut.mp4> [--duration <sec>] [--json]
  exodus video start --script <file> --conceit <kind> --style <look> [--direction "<note>"] [--frame pov] [--pacing <jump-cuts|long-take|montage>] [--voice-path <path>] [--video-model <id>] [--voice <native|voice-first>] [--source-record <file.json>] [--adaptation-plan <file|original>] [--music] [--broll] [--one-shot] [--director] [--yes --max-usd <n>] [--wait] [--json]
    Template starts also accept: [--requested-seconds <seconds>] [--pictures-per-scene <1|3>] [--product <brandProductId>] [--elements <json|@file>] [--voices <json|@file>] [--resume-script <saved-stop-response.json>]
    With --describe: [--product-context <text>] [--audience <text>] [--offer <text>] [--mechanism <text>]
  exodus video start --input-options [--conceit <template>] [--voice <native|voice-first>] [--voice-path <path>] [--video-model <id>] [--json]
  exodus video director <runId> <on|off|follow> [--json]
  exodus video swipe --file <ad.mp4> | --url <link> | --ad <swipeAdId> [--yes] [--wait] [--json]
  exodus video swipe status <breakdownId> [--wait] [--full] [--json]
  exodus video swipe template <breakdownId> [--yes] [--json]
  exodus video swipe products [--json]
  exodus video swipe write <breakdownId> --product <id> [--mode whole-ad|hook-only|their-format|new-look] [--closeness <1-5|mirror|close|same-beats|same-arc|pattern-only>] [--look <slug>] [--script <file>] [--kind <kind>] [--yes [--people-max-usd <n>]] [--no-people] [--json]
  exodus video swipe show <swipeId> [--json]
  exodus video swipe list [--json]
  exodus video swipe find [--brand "<name>"] [--limit <n>] [--json]
  exodus video swipe start <swipeId> [--style <look>] [--title "<name>"] [--music] [--one-shot] [--again] [--max-usd <n>] [--yes] [--wait] [--json]
  exodus video swipe run --sheet <file> [--status] [--persona <name>] [--yes] [--retry-refused] [--wait] [--json]
  exodus video swipe sheet <swipeId> [--json]
  exodus video swipe sheet set <swipeId> <row>=<value> [<row>=<value> ...] [--json]
  exodus video swipe sheet set <swipeId> <row>=<value> --yes --people-max-usd <n> [--json]
  exodus video swipe sheet price <swipeId> [--json]
  exodus video swipe sheet people <swipeId> [--count <n>] [--yes --max-usd <n>] [--wait] [--json]
  exodus video swipe sheet voices <swipeId> [--json]
  exodus video swipe sheet samples <swipeId> [--sounds <code,...> | --count <n>] [--yes --max-usd <n>] [--wait] [--json]
  exodus video swipe sheet cast <swipeId> [--yes --max-usd <n>] [--wait] [--json]
  exodus video swipe sheet lyric <swipeId> [--yes --max-usd <n>] [--json]
  exodus video swipe new --kind <kind> --product <id> --script <file> [--yes] [--json]

Door 2 template sheets (not the separate top-level exodus template pipeline):
  exodus video template list [--json]
  exodus video template sheet list [--json]
  exodus video template sheet create <templateId> [--draft-id UUID] [--json]
  exodus video template sheet get <sheetId> [--json]
  exodus video template sheet set <sheetId> row=value ... [--revision N] [--values file.json] [--json]
  exodus video template sheet clear <sheetId> <row>... [--revision N] [--json]
  exodus video template price <sheetId> [--phase script|production] [--operation write|rewrite|reapprove] [--json]
  exodus video template script <sheetId> --operation write|rewrite|reapprove [--yes --max-usd N] [--json]
  exodus video template start <sheetId> [--yes --max-usd N --attempt-id UUID --request-id UUID] [--wait] [--json]
  exodus video template review <runId> [--json]
  exodus video template select-person <runId> <personId> [--json]
  exodus video template approve <runId> --checkpoint ID [--json]
  exodus video template approve-song <runId> --checkpoint ID --master-sha SHA --lyric-sha SHA --track N --storage-id ID [--json]
  exodus video template redo-picture <runId> <pictureId> [--note text] [--yes --max-usd N] [--json]
  Script/start/redo without --yes only read the sheet/review and pure price.
  --dry-run overrides --yes: no prepare, script, start or provider calls.
  Sheet create/set/clear --dry-run previews locally without saving.
  String lists use commas; pronunciations use word=say,word=say. Structured
  people, voice and location arrays use inline JSON or --values file.json
  (an object keyed by row ID). place.location accepts at most one saved location;
  finish.cards is true or false, not a string list.
  Revision conflicts are never retried. A lost response requires readback.
  --attempt-id identifies a video: reuse it to recover, use a new UUID for a new video.
  --request-id is a separate transport identity, retained through prepare and start.
  --max-usd is the exact accepted cap for script/start, never above the prepared quote.
  A smaller cap may hold before completion and is never topped up. Read sheet get for
  acceptedCap (null means not accepted), reservedUsd (already includes settled actual),
  settledActualUsd and unresolvedCount; never add settledActualUsd to reservedUsd.

Options:
  --out <dir>          Folder to write the pulled pieces into (pull), the
                       faces, voice samples and rooms to pick from (picks), or
                       the Song master (song)
  --file <cut.mp4>     Your finished cut (upload). MP4, MOV or WebM, up to 200MB
  --duration <sec>     How long your cut is, in seconds. Only needed when the
                       length can't be read off the file itself
  --note "<text>"      How to steer one redo (retry-frame, retry-clip, picks
                       --redo), what a B-roll shot should show (broll add,
                       broll move), or a note saved with your picks (pick)
  --line <id>          The script line a B-roll shot goes on (broll add,
                       broll move). exodus video broll <runId> lists the ids
  --node <nodeId>      Which scene-frames node holds the still (retry-frame;
                       admins pass it, beta testers leave it off).
                       Which video step holds the clip, when a scene has one on
                       more than one step (retry-clip, revoice)
  --scene <n>          Which scene to redo. One scene only, a whole number
                       (retry-frame, retry-clip, revoice), or to keep as it is
                       (keep). Which B-roll shot
                       to move or remove (broll move, broll remove)
  --all                Every finished clip that kept the video model's voice
                       (revoice)
  --voice-first        Record the scene's line in the character's own voice,
                       then make the clip to match it (retry-clip). For a clip
                       whose words came out wrong
  --approve-stale-cut  Deliver the cut you uploaded even though a clip changed
                       after you uploaded it (approve). Without it, approving
                       stops and names the scenes that changed
  --accept-findings    Go on past the check's findings on a storyboard it
                       stopped (approve). Without it, approving that
                       storyboard stops and says why
  --max-usd <n>        The most a price showed, which a yes is held to: on
                       swipe start, on swipe sheet people, samples, cast and
                       lyric with --yes, and on approve at the stop after a
                       sung video's first part. A yes that would now cost
                       more is refused
  --opening <n>        Which opening take 1 starts with, by its number in
                       exodus video storyboard (approve, a One-take
                       storyboard that lists openings). Without it, opening 1
  --openings <code>    With --opening: the code exodus video storyboard prints
                       with the openings, so the pick is of those openings. If
                       the storyboard was made again since, nothing is approved
  --items <code>       The code exodus video storyboard prints under the b-roll,
                       inserts and overlays it lists (approve, drop-item). If
                       the plan changed since, nothing is approved or dropped
  --item <n>           Which item to drop, by its number in that list (drop-item)
  --set <who>=<voice>  Give a character a voice (voices). The voice is a
                       catalog voice's name, like George, or an ElevenLabs
                       voice ID. Name the character by its ID or by the name
                       your script uses. Repeat it once per character
  --clear <who>        Take a character's voice off again (voices). Repeatable
  --from <file.json>   A file of characters and voices, by name or ID (voices).
                       --set and --clear win over the same name in the file
  --face <who>=<n>     The face to keep for a person (pick). <who> is the name
                       the script uses, <n> the option picks printed. Repeat
                       it once per person
  --voice <who>=<v>    The voice for a person (pick): an option number, a
                       catalog voice's name or an ElevenLabs voice ID.
                       Repeatable
  --room <place>=<n>   The room to keep for a place (pick). Repeatable
  --style <key>        The director style (pick), when the run offers one
  --move <who>=<x>,<y> Where a person stands on the blocking map, in metres
                       (move). Repeatable. At the picks stop (pick) it is
                       refused: the map comes with the storyboard
  --redo <slot>        Four new paid pictures for face:<who> or room:<place>
                       (picks). The second redo of the same slot needs --note
  --place <place>      One room of the blocking map, as the map names it (map,
                       move)
  --catalog            List the voices you can pick by name (voices). No run
                       needed. With a run, also the best few for each
                       character who speaks
  --rejected-draft     Print the storyboard draft the system turned down
                       (status). It was thrown away — a record only
  --script <file>      Text file of what the ad says (start). Anything works:
                       a plain transcript, a rough draft, or a description of
                       the ad. With --conceit, the server lays it out in the
                       format the video needs without changing a spoken word,
                       and says what it did. A description gets a script
                       written from it, printed, and the run starts on it. If
                       the server can't tell who says a line, it asks and
                       starts nothing. If a description is too thin to write
                       from, it says what is missing and starts nothing
  --describe          Template: explicitly write from the brief in --script.
                       Review the returned script before preparing a storyboard.
                       Cannot be combined with --adapt or --resume-script
  --adapt <intent>    Template: adapt the exact pasted text in --script to the
                       selected structure. State what may change; no new claims,
                       identities or consent are inferred. Review original and
                       changed text before continuing. Not --adaptation-plan
  --keep-original     With --adapt, intentionally review the exact original
                       instead of generating changes. Guards and billable checks
                       still require a quote; no adaptation is claimed
  --input-mode <automatic|manual|hybrid>
                       Template INPUT assistance only, never --one-shot.
                       Explicit selections survive every mode. In Hybrid, blank
                       supported fields resolve automatically; locks still apply
  --structure <key>   A supported structure published for the selected template.
                       Unknown or incompatible structures are refused
  --reference <key>   A template's reference-ad inspiration, not a production
                       element, actor identity, soundtrack or voice permission
  --subject <product|service|non-product>
                       Explicit subject, never guessed from the absence of
                       --product. Service/non-product cannot select a saved product
  --template-brief <json|@file>
                       Template creative pins: { "cards": { "<layer>": "<card>" },
                       "settings": { "<name>": "<value>" } }. Discover supported
                       controls first; the server validates capabilities and locks
  --song-controls <json|@file>
  --mechanism-plan <json|@file>
                       Supported template song/story controls. JSON objects only;
                       server schema, capabilities and locks remain authoritative
                       Song controls require published songControls:true support;
                       {} or all-blank text controls explicitly clear saved Song pins
  --quote-preparation  Request only the current script or storyboard phase quote.
                       No writer/audio/image/video work. Save --json and review
                       estimatedUsd (approximate), maximumUsd (phase bound), scope
                       and expiry; this is not a whole-video price
  --authorize-preparation <saved-quote.json>
                       Explicitly accept that quote's maximumUsd for its exact
                       phase/input. Never upgrades input Automatic to paid consent.
                       Keep the same file for recovery; no silent new quote/retry
  --source-record <file.json>
                       A real ad's source record (start, with --conceit), for
                       a kind of ad that copies an ad shot for shot. Without
                       one such a kind plans its own scenes; any other kind
                       refuses it
  --adaptation-plan <file|original>
                       A swipe's adaptation plan JSON (start, with --conceit),
                       for a template that keeps its source's roles and beats,
                       or "original" for a brief with no source ad. Any other
                       kind refuses it
  --stop-at-script     Print the script the run would start on, and start no
                       storyboard/video run (start, with --conceit). Preparation
                       may still be paid. For templates, use
                       --json to save the approval, source and choices; edit only
                       a separate script file, then continue with --resume-script
  --resume-script <saved-stop-response.json>
                       Continue a template's saved --stop-at-script --json
                       response with --script <edited.txt>, --conceit and
                       --style. Keep the server-issued approval, approved source,
                       brief, product, selected video model, signed references and voice map.
                       V2 also retains input intent/subject/structure/reference,
                       direction, sound/story choices and declared source/adaptation
                       records; material edits need a new quoted script review.
                       Explicit length, picture, --voice, --voice-path and
                       --video-model flags override their matching saved choices.
                       Changed or cleared --elements and --voices require
                       explicit --stop-at-script --json with
                       --resume-script to check the edited script and issue a new
                       approval; then resume that returned response to start.
                       Keep your original description and edited script files.
                       A different product still needs fresh writing and approval
                       without --resume-script.
                       Not for --show
  --renew-script-approval
                       Optional. Every --resume-script --stop-at-script review
                       already re-checks the --script edits against the saved
                       source and issues a new 24-hour approval, also when the
                       saved one expired; it never writes a fresh script. This
                       flag sends nothing extra: it only refuses the line
                       without --resume-script --stop-at-script, or with
                       --rewrite-to-fit or --show
  --input-options     List your templates: Golden Six first, then more templates.
                       Add --conceit <template> for structures, capabilities,
                       identity locks, references and account voices.
                       GET only: writes, quotes and starts nothing. Optional
                       --voice, --voice-path and --video-model require --conceit.
                       Reports unsupported, unavailable and empty separately;
                       use the returned IDs with --elements and --voices
  --elements <json|@file>
                       Template saved references: [{"handle":"host","elementId":"<id>"}].
                       Only authorized saved character/location IDs are supported;
                       this does not upload images. [] means no saved references
  --voices <json|@file>
                       Template voices keyed by canonical SCRIPT speaker name:
                       {"HOST":"<voiceId>","NARRATOR":{"voiceId":"<id>","label":"Name"},"GUEST":null}.
                       A string pins, an object pins with an optional label,
                       null clears that speaker. {} means no selected voices.
                       Repeated --elements or --voices: last value wins.
                       Empty selections are omitted; the server checks IDs,
                       template support and approval again before starting.
                       --voice and --voice-path keep their existing meanings
  --rewrite-to-fit     If the script doesn't fit the kind of ad (more speakers
                       than it takes, or a rule it has), write a new script for
                       it from yours, print it, and start on it (start, with
                       --conceit). That can change every line and the names.
                       A script that fits starts as it is. With
                       --stop-at-script, it prints the new script and starts
                       nothing
  --conceit <kind>     Kind of ad (start)
  --style <look>       Look (start)
                       The server lists the kinds and looks it offers. An unknown word prints them.
  --product-context <text>
                       Product facts for a template's --describe brief.
                       This is text, not the saved-product ID used by --product.
  --audience <text>   Audience for a template's --describe brief
  --offer <text>      Approved offer for a template's --describe brief
  --mechanism <text>  Supported mechanism for a template's --describe brief.
                       Brief fields combine with --script file text, not with
                       --adapt, --keep-original, --resume-script or non-template starts.
  --requested-seconds <seconds>
                       Requested template length: a positive finite number,
                       including fractional seconds. Sent as requested, not
                       clamped to a preset. The server may refuse an unsupported
                       length before starting. Not an upload's --duration
  --pictures-per-scene <1|3>
                       Template scene-picture candidates: 1 (default) or 3
  --product <brandProductId>
                       Existing product from this brand for a template start.
                       Uses its authorized product photos as references, never
                       a URL, image-ad reference, actor identity or style pick.
                       These three options do not work with --show
  --direction "<note>" Note for the whole ad (start)
  --frame pov          Camera-as-character POV: the camera is a person in the
                       scene (start, with --conceit). Leave it off for a
                       single frame. Conversation ads only
  --pacing <pace>      jump-cuts, long-take or montage (start, with
                       --conceit). Leave it off for natural pacing. Presenter
                       ads only
  --voice-path <path>  How the voices are made (start)
  --video-model <id>   Which video model films this ad, instead of the kind of
                       ad's own default (start, with --conceit)
  --voice <mode>       voice-first (the default): the lines are recorded
                       first. native: the video model speaks the lines
                       (start, with --conceit)
  --music              Put a music bed under the ad (start). An ad has no music
                       unless you ask for it here
  --no-music           Leave the music bed off (start), which it already is
  --broll              Cut away to B-roll shots in the ad (start, with
                       --conceit). Only for accounts with B-roll switched on
  --one-shot           Make the whole video in one go (start, with
                       --conceit). The app approves its own storyboard when
                       its checks pass and goes straight on to the clips,
                       which is the part that costs. When a check finds a
                       problem it stops at the storyboard for you. Without it
                       the run is Guided: it stops at the storyboard for your yes
  --review-storyboard  Stop at the storyboard so you can approve it yourself
                       (start, with --conceit). This is the default, so the
                       flag changes nothing. Kept for scripts that pass it
  --director           Turn the trial director on for this ad (start, with
                       --conceit). Admins only. To switch it on or off later:
                       exodus video director <runId> on|off|follow, where
                       follow goes back to the brand's own setting
  --wait               Wait until the run needs you (start): at the
                       storyboard, or once every piece is made
  --json               Machine-readable output
  --help, -h           Print this help

Swiping a competitor's video ad (swipe), as the dashboard's Swipe a video does:
break the ad down, match it to a kind of ad and a look (the template), write
the brand's version, then start the video on the kind the swipe wrote. Four
steps cost money: swipe (the breakdown, on the team's keys), swipe template
and swipe write (on your own Anthropic or OpenRouter key) and swipe start (the
run's storyboard and pictures). Without --yes each one sends nothing and says
what it buys and who pays. The CLI prints no price for any of them, but for
the people swipe write makes and swipe start of a kind whose saved sheet has
one.
  --file <ad.mp4>      The ad as a video file: MP4, MOV, M4V or WebM, up to
                       300 MB (swipe)
  --url <link>         A link to the ad: Meta Ad Library, TikTok, Instagram or
                       YouTube (swipe). A link this brand broke down before is
                       used again, and costs nothing
  --ad <swipeAdId>     An ad in the brand's swipe library (swipe). An ad
                       broken down before costs nothing. swipe find lists
                       the library's video ads and their ids
  --yes                The member said yes to this paid step (swipe, swipe
                       template, swipe write, swipe start, and a beta tester's
                       start: without it the start says the price and starts
                       nothing; with it, --max-usd <the price it said>), or to
                       every paid step of the sheet (swipe run)
  --product <id>       The product the swipe is for (swipe write). exodus
                       video swipe products lists them
  --mode <mode>        What to swipe (swipe write). whole-ad if left off:
                         whole-ad      Whole ad
                                       Every part of their ad, rewritten for your brand.
                         hook-only     Hook only
                                       Their opening hook. The rest is new, written for your product.
                         their-format  Their format, my script
                                       Your own words, made the way their ad is made.
                         new-look      Their script, a new look
                                       Their ad rewritten for your brand, in a look you pick.
  --closeness <step>   How close the brand's script stays to theirs (swipe
                       write), 1 to 5 or the step's name. 2 if left off.
                       their-format takes none:
                         1 mirror        Mirror
                                         Same lines in the same order. Only your brand, product and claims change.
                         2 close         Close
                                         Same parts in the same order, with the same kind of line in each, in new words.
                         3 same-beats    Same beats
                                         Same job for each part, in the same order. New words and new examples.
                         4 same-arc      Same arc
                                         Same kind of hook and the same story arc. Parts can join, split or move to suit your product.
                         5 pattern-only  Pattern only
                                         Same format and structure, with a new story.
  --full               What the breakdown read from the ad (swipe status): each
                       shot with its cut times, a-roll or cutaway, framing,
                       camera and description; the script with who says each
                       line; the cast; and how it is filmed. No pictures
  --look <slug>        The new look (swipe write --mode new-look)
  --script <file>      Your own script (swipe write --mode their-format). Its
                       words stay as they are; the write adds the direction.
                       For a kind that sings (pixar-song), one plain line for
                       each sung line, naming no speaker and with no CAST: block
  --kind <kind>        A kind of ad in place of the one the template picked
                       (swipe write), by its key; swipe template prints the
                       key it picked. pixar-song is a story one voice sings over
                       animated pictures, in the Pixar look: name it for a song
                       ad, since the template may read a song as spoken. A kind
                       this ad can't be made as is refused, with the kinds it
                       can be made as, before the write is paid. Every other
                       swipe verb refuses it
  --style <look>       A look other than the swipe's own (swipe start)
  --title "<name>"     The ad's name (swipe start). Admin-only
  --again              A second, paid video from a swipe that already has one
                       (swipe start). Without it the server refuses to start a
                       swipe whose video is there, and names that run
  --sheet <file>       The whole swipe in one JSON file (swipe run): the ads
                       (sources, each a url, an ad id or a file), the product,
                       the personas, mode, closeness, look or script, kind, the
                       characters, oneShot, style, title and finish. One video
                       for each ad and persona, each with its run's own cast:
                       one breakdown and template per ad, one write per ad and
                       persona, one run per video. Without --yes it checks the
                       sheet, lists the videos and prints each paid step and
                       who pays, and sends nothing. With --yes it runs them
                       all, ad by ad. It keeps <file>.state.json beside the
                       sheet, so a second run goes on where the first stopped
                       and never buys a step twice
  --status             Each video's state and any cost the server reports
                       (swipe run). Reads only
  --persona <name>     Only that persona's videos (swipe run)
  --retry-refused      Write again an ad the writer refused (swipe run). Paid,
                       so it needs --yes too
  --brand "<name>"     Only that competitor's ads, by a case-blind piece of
                       its name (swipe find)
  --limit <n>          How many ads swipe find shows, 1 to 200. 30 if left off.
                       The counts are of every match
swipe find is free and buys nothing: it looks through up to 200 ads of the
brand's swipe library, shared fairly across its competitors (the whole
library when it holds fewer), keeping the video ads with a file, newest
collected first. Its counts are of the ads it looked through. It holds no
results and no kind, so it ranks by neither; the kind of an ad is known only
after it is read. It takes no other verb's flags.
swipe sheet is free too: the saved sheet, the choices the server keeps for a
written swipe, and the swipe's page on the dashboard, whose Pre-production card
on Your version shows the same sheet. Each row says its value, where it comes
from and why, and which step reads it. swipe sheet set <swipeId>
<row>=<value> changes rows, all or none; <row>= clears one. A choice that buys
something is refused with its price; set it again with --yes --people-max-usd
<n>, the most that price showed. The start copies the saved sheet into the
video; a change after it is for the next video. A kind of ad with no sheet has nothing
to set. swipe sheet price <swipeId> is free: the price of the video at the
sheet's rows and at each size and takes, with the most it can cost. swipe
start --max-usd <n> holds the start to the most a price showed: a start that
can now cost more is refused, and nothing is started.
swipe sheet people is paid, on the member's own keys: new people to pick from
for the person row, each one or two short text calls on their model key and one
face picture on their Kie key. Without --yes it says the price and what it buys
and makes nothing; --yes --max-usd <the price's most> makes them (--count 1 to
8, 4 by default), --wait waits for them. Each is shown by number and name,
then the swipe's page where their faces are; who=<n> picks one, and the video
is then filmed with that person and that face. swipe sheet voices makes one
read of the voice list on the member's ElevenLabs key, and no speech: the
voices that fit the person, best fit first, each with its age and accent when
known, the one the voice row recommends, and the swipe's page where the
samples play; voice=<n> picks one, and the video is filmed in it.
swipe sheet samples is paid (a Suno Pixar Song swipe): the song's opening sung in
up to 4 sounds, four takes a sound in two pairs (two more for a sound when all
its takes but at most one were heard as another kind of music), each heard
once, each sound's opening reworded the way its kind of music sings it;
--sounds names them by code,
else --count of them (4 by default) are chosen for the member. Without --yes it
says the price and makes nothing; --yes --max-usd <the price's most> makes them.
songSample=<n> picks a take, and sets the kind of music, the sound and the
singer with it; the full song is then sung in its style.
swipe sheet cast is paid (a Suno Pixar Song swipe): one text call finds the
song's 1 to 3 main characters, and each is drawn 10 ways (5 regular, 5
caricature). Without --yes it says the price and makes nothing; --yes
--max-usd <the price's most> makes them. cast1=<n> (cast2, cast3) picks a
picture, and the video draws that character from it, never as a new figure.
swipe sheet lyric is paid, on the member's model key, for a swipe of their own
script of a sung kind: their lines written as a song. Without --yes it says the
price and the lyric made so far; --yes --max-usd <the price's most> writes it.
lyric=song sings it in the video; lyric=yours brings their own lines back.
swipe new is free: a swipe of the member's own words with no ad, for a kind of ad
that sings them, while the server's song sheet is on. Without --yes it only checks
the lines; --yes writes it. Then the song's shape, a lyric of the lines (paid, its
price first), the sheet and its price, and the start, as for any swipe with a sheet.
It is set and started from the CLI for now: the dashboard does not open it yet.
swipe write also makes people to pick from for a kind whose sheet has a person,
when the server offers them: without --yes it says their price too, and the
yes line carries their most (--people-max-usd <n>). The write then makes 4 on
the member's own keys once the script is stored, waits a few minutes for them
and shows each, with the one a check of the faces recommends. Inside the same
most it also reads the stored script for an animal it puts in the picture and
draws one picture of it: the sheet's row "The animal" shows it, and swipe sheet
set <swipeId> animal=none takes it out. --yes alone, or --no-people, writes
without them. swipe start waits while people or the animal are being made,
until 5 minutes after they were asked for.
The template picks the kind of ad: swipe template prints it and its look, so
ask the member before the write. A swipe run has no picks stop and no pilot
clip, but for a sung video's first part (songPart=first): it stops after its
clips for the rest's price and a second yes (approve --max-usd). It stops at
the storyboard unless --one-shot. --wait on swipe and swipe
status waits for the breakdown; on swipe start, for the run; on swipe run, for
each run once every ad is started.

Who can use what. Admins get every command here. Beta testers with video
switched on get these, on their own brands: start (--script, --conceit,
--style, --direction, --frame, --pacing, --music, --source-record, --one-shot,
--review-storyboard, --stop-at-script, --rewrite-to-fit), swipe (all of it
but swipe start --title), status, storyboard, approve (the storyboard), voices,
retry-frame --scene <n> (redo one scene's picture while the storyboard waits),
pull (the finished video, each scene's clip and voice, and the music),
upload and keep (a held scene as it is). These stay admin-only: start --video-model / --voice / --voice-path /
--director, swipe start --title, director,
status --rejected-draft, retry-clip, revoice, broll, map and move. start --broll
works for whoever B-roll is switched on for. A stopped step's retry,
exodus workflow repair <runId> retry, needs an admin key today: a beta tester
uses Try again on the video's page.
If a command answers "video isn't enabled for this key", the run id is wrong,
the command is admin-only, or video isn't switched on for your dashboard user.

Examples:
  exodus workflow list
  exodus workflow describe "Video Ad"
  exodus workflow run "Video Ad" --input script=@./script.txt --wait
  exodus video storyboard run_123
  exodus video approve run_123
  exodus video retry-frame run_123 --node frames-1 --scene 2
  exodus video broll run_123
  exodus video broll add run_123 --line L4 --note "close on the jar lid"
  exodus video retry-clip run_123 --scene 3 --note "keep the handshake in frame"
  exodus video retry-clip run_123 --scene 3 --voice-first
  exodus video revoice run_123 --all
  exodus video keep run_123 --scene 2
  exodus video picks run_123
  exodus video pick run_123 --face STRATEGIST=2 --voice STRATEGIST=3 --room OFFICE=4
  exodus video picks run_123 --redo face:STRATEGIST --note "older, greyer"
  exodus video voices run_123
  exodus video voices --catalog
  exodus video voices run_123 --catalog
  exodus video voices run_123 --set C1=George --set "HOST 2=def456voiceid"
  exodus video voices run_123 --from voices.json
  exodus video pull run_123 --out ./ad-run_123
  exodus video upload run_123 --file ./cut.mp4
  exodus video director run_123 on
  exodus video swipe --url "https://www.tiktok.com/@brand/video/123" --yes --wait
  exodus video swipe template bd_123 --yes
  exodus video swipe write bd_123 --product prod_1 --mode hook-only --closeness close --yes
  exodus video swipe start sw_123 --yes --wait
  exodus video swipe find --brand "AG1" --json
`.trim();

const SHOWS_PATH = "/api/v2/shows";
const RUNS_PATH = "/api/v2/video/runs";
const SCRIPT_RUNS_PATH = "/api/v2/video/script-runs";
const DIRECTOR_PATH = "/api/v2/video/director";
export const RUN_PATH = "/api/v2/workflow";
export const ITEMS_PATH = "/api/v2/workflow/items";
// #1902: the rejected planner reply, fetched on demand and never on the poll.
// It is up to 100k chars, so the run read carries only a flag saying one exists.
const REJECTED_DRAFT_PATH = "/api/v2/workflow/rejected-draft";
const REJECTED_DRAFT_NOT_ON_THIS_SERVER =
  "This Exodus server does not keep rejected drafts yet, so there is nothing to read. It arrives " +
  "with the next server update.";
// The run's lineage, kept for a sourceEditMap run.
const LINEAGE_PATH = "/api/v2/video/lineage";
const LINEAGE_NOT_ON_THIS_SERVER =
  "This Exodus server does not keep run lineage yet, so there is nothing to read. It arrives " +
  "with the next server update.";
const REVIEW_PATH = "/api/v2/video/review";
const SONG_PATH = "/api/v2/video/song";
const SONG_APPROVE_PATH = "/api/v2/video/song/approve";
const SONG_IMPORT_PATH = "/api/v2/video/song/import";
const QUOTE_PATH = "/api/v2/video/quote";
const STORYBOARD_PATH = "/api/v2/video/storyboard";
const FLAG_PATH = "/api/v2/video/storyboard/flag";
const BROLL_PATH = "/api/v2/video/storyboard/broll";
const APPROVE_PATH = "/api/v2/workflow/approve";
const SCENE_RETRY_PATH = "/api/v2/workflow/scene/retry";
// #1858: the voice-only redo has its OWN route. /scene/retry drops fields it
// does not know, so asking an older server for a voice redo through it would
// buy a full paid redo of the clip. An older server answers 404 here instead.
const SCENE_REVOICE_PATH = "/api/v2/workflow/scene/revoice";
// #2299: its own route for the same reason as the voice redo's.
const SCENE_VOICE_FIRST_PATH = "/api/v2/workflow/scene/voice-first";
const VOICE_FIRST_NOT_ON_THIS_SERVER =
  "This Exodus server cannot redo a clip voice first yet, so nothing was started and nothing " +
  "was spent. It arrives with the next server update.";
const REVOICE_NOT_ON_THIS_SERVER =
  "This Exodus server does not have the voice redo yet, so nothing was started and nothing " +
  "was spent. It arrives with the next server update.";
export const FINAL_PATH = "/api/v2/video/final";
// COP-277: the run page's "Use scene N as-is", from the command line. An older server answers 404 here.
export const KEEP_SCENE_PATH = "/api/v2/video/keep-scene";
/** COP-384: drop one of the extra shots a One-take board planned, at its stop. */
export const EXTRA_SHOT_PATH = "/api/v2/video/storyboard/extra-shot";
/** COP-393: drop the end card a One-take board drew, at its stop. */
export const END_CARD_PATH = "/api/v2/video/storyboard/end-card";
/** B-roll, inserts and overlays: drop one item of the plan at the storyboard stop, by its key and the plan's code. */
export const CUTAWAY_PATH = "/api/v2/video/storyboard/cutaway";
/** #4582: the member's answer to a video that reached its estimate. */
export const SPEND_ANSWER_PATH = "/api/v2/video/spend-answer";
export const VOICES_PATH = "/api/v2/video/voices";
// Stop 2: the picks a run drew before its storyboard (GET), a pick or a redo (POST).
export const PICKS_PATH = "/api/v2/video/picks";
export const MAP_PATH = "/api/v2/video/map";
export const ASSET_UPLOAD_URL_PATH = "/api/v2/workflows/asset-upload-url";
export const ASSETS_PATH = "/api/v2/workflows/assets";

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

/** #1716: the line a clip with no recorded history reads as. LOCKSTEP with
 *  NO_TAKE_HISTORY_LINE in convex/lib/workflow/qcTakes.ts and with the same
 *  sentence in scripts/video-qa/prove-consistency.sh. */
export const NO_TAKE_HISTORY_LINE = "no history recorded for this clip";

const TAKE_NEIGHBOUR_SENTENCE: {
  [S in ClipQcTakeNeighbours["state"]]: (
    neighbours: Extract<ClipQcTakeNeighbours, { state: S }>,
  ) => string;
} = {
  "not-applicable": () => "never compared",
  "not-attached": () => "no neighbours attached",
  "none-accepted": () => "no accepted neighbours yet",
  attached: ({ scenes }) =>
    `compared against scene${scenes.length === 1 ? "" : "s"} ${scenes.join(", ")}`,
};

/** #1716: the take history as plain lines. LOCKSTEP MIRROR of
 *  renderQcTakeHistory in convex/lib/workflow/qcTakes.ts — the literal lines
 *  are pinned by this package's tests and by that module's, so a wording change
 *  that reaches only one side fails a test. */
export function renderQcTakeHistory(takes: ClipQcTake[] | undefined): string[] {
  if (!takes || takes.length === 0) return [NO_TAKE_HISTORY_LINE];
  const lines: string[] = [];
  takes.forEach((take, index) => {
    const say = TAKE_NEIGHBOUR_SENTENCE[take.neighbours.state] as (
      n: ClipQcTakeNeighbours,
    ) => string;
    const parts = [
      take.failCodes.length ? `failed ${take.failCodes.join(", ")}` : "passed",
      ...(take.warnCodes.length ? [`warned ${take.warnCodes.join(", ")}`] : []),
      say(take.neighbours),
    ];
    const bonus = take.kind === "soft-retry" ? " (bonus take)" : "";
    lines.push(`take ${index + 1}${bonus}: ${parts.join("; ")}`);
    for (const { code, wording } of take.judgeWording ?? []) {
      lines.push(`  checker said (${code}): ${wording}`);
    }
  });
  return lines;
}

function redoLine(lastRedo: { label: string; reason?: string }): string {
  return lastRedo.reason ? `${lastRedo.label}: ${lastRedo.reason}` : lastRedo.label;
}

function printDisplacedHistory(
  lines: string[],
  lastRedo: { displacedHistory?: { title: string; lines: string[] } },
) {
  const history = lastRedo.displacedHistory;
  if (!history) return;
  lines.push(`       ${history.title}`);
  for (const line of history.lines) lines.push(`         ${line}`);
}

/** #3955: the idea a re-planned B-roll clip was made from. A module run withholds the prompts. */
export interface ReplannedIdea {
  framePrompt?: string;
  videoPrompt?: string;
  imageUrl: string;
}

/** A SUBSET of the server's artifact union (convex/schema.ts): exodus compiles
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

/** Every read of a run goes through here. A run whose node list is missing or
 *  malformed reads as a run that has not made anything, never as a crash. */
/** COP-273 S5: the pull's one line for a sung run that holds no song. */
export const SONG_MISSING_PULL_LINE =
  "This video's voice is one song, but the run holds no song, so a cut made from these files uses the lines as they were read.";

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
 * P4f cut (review B-a S6): the team pull of a call run refuses a workspace whose first-cut does not fit the clips. Fix
 * round 2 (S6, the lead's ruling): the refusal stays, and names the free command that mends it as the CLI spells it
 * (update.ts helpText).
 */
export const SONG_CALL_OLD_CUT_SCRIPT =
  "This video fits each clip to its lines, and this workspace's first-cut is older and would cut it another way, so nothing was pulled. Refresh the workspace, which is free and makes nothing again: exodus update. Then pull it again: exodus video pull <runId>";

/** Whether a workspace's first-cut fits a call's clip (it holds the marker); a workspace with none to read cuts nothing. */
export function cutScriptFitsSongCalls(script: string | null): boolean {
  return script === null || script.includes(`export const SONG_CALL_CUT = "${SONG_CALL_CUT}"`);
}

/** The workspace's own first-cut, as `exodus update` last wrote it, or null when there is none to read. */
function workspaceCutScript(): string | null {
  try {
    return fs.readFileSync(path.join(findWorkspaceRoot(), ".claude", "skills", "exodus-video", "scripts", "first-cut.mjs"), "utf-8");
  } catch {
    return null;
  }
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

export interface ShowRow {
  id: string;
  name: string;
  status?: string;
  medium?: string;
  styleSlug?: string;
  ready?: boolean;
  setupProgress?: { set?: boolean; cast?: boolean; voices?: boolean };
}

export interface FlowResult {
  code: number;
  lines: string[];
  /** Set when `lines` is a usage error, printed on stderr the way `usage` does. */
  usage?: true;
}

/**
 * A pulled file is whole: some bytes came, and as many as the server said it sent. A body the server compressed is
 * counted after it is unpacked, so its stated size is not compared.
 */
export function checkDownloadSize(received: number, headers: Pick<Headers, "get">): void {
  if (received === 0) throw new Error("the download was empty");
  const encoding = headers.get("content-encoding");
  if (encoding && encoding !== "identity") return;
  const stated = Number(headers.get("content-length") ?? "");
  if (Number.isFinite(stated) && stated > 0 && stated !== received) {
    throw new Error(`the download came to ${received} bytes, not the ${stated} the server sent`);
  }
}

export interface VideoDeps {
  get: (path: string) => Promise<ApiResponse<unknown>>;
  post: (path: string, body: unknown) => Promise<ApiResponse<unknown>>;
  mkdirp: (dir: string) => void;
  writeFile: (filePath: string, text: string) => void;
  downloadToFile: (url: string, filePath: string) => Promise<void>;
  /**
   * #4589 landing review: the worker's own cut (scout auto-cut.ts) pulls the pieces it cuts from, never a finished
   * video, whatever the run says of its cut.
   */
  piecesOnly?: true;
  readFile: (filePath: string) => string;
  readFileBytes: (filePath: string) => Uint8Array;
  statFile: (filePath: string) => { size: number } | null;
  uploadBytes: (
    uploadUrl: string,
    contentType: string,
    bytes: Uint8Array,
  ) => Promise<{ ok: boolean; status: number; storageId?: string; body?: string }>;
  probeDurationSec: (filePath: string) => number | null;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  dashboardUrl: string;
  /** P4f cut: the workspace's own first-cut script, or null when there is none to read (the worker cuts with its own). */
  cutScriptOf?: () => string | null;
}

export const defaultDeps: VideoDeps = {
  get: (p) => apiGet<unknown>(p),
  post: (p, body) => apiPost<unknown>(p, body),
  mkdirp: (dir) => {
    fs.mkdirSync(dir, { recursive: true });
  },
  writeFile: (filePath, text) => fs.writeFileSync(filePath, text, "utf-8"),
  downloadToFile: async (url, filePath) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    checkDownloadSize(bytes.length, res.headers);
    // Written beside the file first, so a download that fails never leaves part of a file where a whole one was.
    const part = `${filePath}.part`;
    try {
      fs.writeFileSync(part, bytes);
      fs.renameSync(part, filePath);
    } catch (err) {
      fs.rmSync(part, { force: true });
      throw err;
    }
  },
  readFile: (filePath) => fs.readFileSync(filePath, "utf-8"),
  readFileBytes: (filePath) => fs.readFileSync(filePath),
  statFile: (filePath) => {
    try {
      const stat = fs.statSync(filePath);
      return stat.isFile() ? { size: stat.size } : null;
    } catch {
      return null;
    }
  },
  uploadBytes: async (uploadUrl, contentType, bytes) => {
    const res = await fetch(uploadUrl, {
      method: "POST",
      headers: { "Content-Type": contentType },
      body: new Blob([bytes as BlobPart]),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return { ok: false, status: res.status, body };
    }
    const parsed = (await res.json().catch(() => ({}))) as { storageId?: string };
    return { ok: true, status: res.status, storageId: parsed.storageId };
  },
  probeDurationSec,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now(),
  dashboardUrl: getDashboardUrl(),
  cutScriptOf: workspaceCutScript,
};

/** The server's own sentence for a run that isn't the caller's (code RUN_NOT_FOUND), or undefined. */
function runNotYoursMessage(res: ApiResponse<unknown>): string | undefined {
  if (res.status !== 404) return undefined;
  const err = (res.data as { error?: { code?: unknown; message?: unknown } } | null)?.error;
  return err && err.code === "RUN_NOT_FOUND" && typeof err.message === "string" ? err.message : undefined;
}

/** The video gate answers a plain 404 rather than a 403, so a key that may not
 *  use video and a run id that does not exist are the same answer on the wire.
 *  Both causes are named because neither can be ruled out from here. */
export const VIDEO_NOT_FOUND_MESSAGE =
  "video isn't enabled for this key\n" +
  "One of three things: that run id doesn't exist on this brand, this command is for admins only " +
  "(director, status --rejected-draft, retry-clip, revoice, broll), or video isn't " +
  "switched on for your dashboard user on this brand. Check the id first, then ask Brad.";

export function videoApiError(res: ApiResponse<unknown>): string {
  const behind = missingRouteLine(res, "exodus video");
  if (behind) return behind;
  // #4625 proof: a server that knows the key may use video says plainly when the run isn't the caller's.
  const notYours = runNotYoursMessage(res);
  if (notYours) return notYours;
  if (res.status === 404) return VIDEO_NOT_FOUND_MESSAGE;
  return formatApiError(res);
}

function adminOnlyResult(line: string, json: boolean): FlowResult {
  return { code: 1, lines: json ? [JSON.stringify({ ok: false, error: line })] : [line] };
}

function errorResult(res: ApiResponse<unknown>, json: boolean): FlowResult {
  return {
    code: 1,
    lines: json
      ? [JSON.stringify({ ok: false, status: res.status, error: videoApiError(res) })]
      : [videoApiError(res)],
  };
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
function hasAppCut(items: readonly NodeItem[]): boolean {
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
/**
 * P7 stage 3 fix (M1): the server's sentences for a run filmed in calls, copied word for word (video/lib/songCalls.ts
 * SONG_CALL_NEW_VIDEO, SONG_CALL_FIRST_PART_NOT_MADE; the CLI package does not import video/lib). video-pilot.test.ts
 * holds each equal to the server's.
 */
// P7 stage 4: defined once, in video-customer.ts, where the member's stops say it too.
export { SONG_CALL_NEW_VIDEO };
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

/**
 * #1902: the step the failure record belongs to. ONE finder, read by the status
 * block, the --json object and the draft fetch alike, so the three can never
 * disagree about which step is being talked about.
 *
 * Deliberately not routed through `classifyRun`: that one names a dead step only
 * for a repair park or a failed run, and a storyboard can fail on a run that is
 * still running or already parked elsewhere. The record shows wherever it exists.
 */
export function failedStoryboardNode(run: VideoRun): VideoRunNode | undefined {
  return run.nodes.find((n) => n.kind === "storyboard" && n.status === "failed");
}

/**
 * #1902: an entitled reader's storyboard error carries the violations verbatim,
 * which the record below re-renders as a list. A surface that prints BOTH says
 * the same thing twice, the first time with the contract module's prefix on it.
 * Detected by content rather than by that prefix, which is the contract's
 * business — the same test the run page folds the duplicate away by
 * (src/components/run-detail/node-drawer.tsx).
 */
export function errorEchoesReasons(
  error: string | undefined,
  record: PlanFailureRecord | undefined,
): boolean {
  if (!error || record?.kind !== "rejected") return false;
  const reasons = record.reasons ?? [];
  return reasons.length > 0 && reasons.every((reason) => error.includes(reason));
}

/**
 * #1902: the failure record as a block of screen lines, or nothing at all when
 * the server sent no record. Nothing is re-worded here: `lines` is printed as it
 * arrived, indented under a header.
 */
export function planFailureLines(node: VideoRunNode | undefined, runId: string): string[] {
  const record = node?.planFailure;
  if (!record || !Array.isArray(record.lines) || !node) return [];

  // The reasons are the TAIL of `lines` on a rejected record (planFailure.ts
  // pushes them last), which is how they can be set out as a list without this
  // surface deciding which line is a reason.
  const reasons = record.kind === "rejected" ? (record.reasons ?? []) : [];
  const bodyCount = Math.max(0, record.lines.length - reasons.length);

  // #2133: a run can hold two storyboard steps, so the record names its own
  // step rather than leaving "which storyboard?" for the reader to guess.
  const lines = [`What happened to the storyboard step (${node.nodeId}):`];
  record.lines.forEach((line, i) => {
    lines.push(i < bodyCount ? `  ${line}` : `    - ${line}`);
  });
  if (node?.hasRejectedDraft === true) {
    lines.push(
      "  A rejected draft is on file. The system threw it away, so it is a record of what happened and nothing to act on.",
      `  Read it: exodus video status ${runId} --rejected-draft`,
    );
  }
  return lines;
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

export interface RunVideoChoice {
  videoModel: string;
  videoModelLabel: string;
  voiceMode: string;
  voiceModeLabel: string;
}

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

/** #3304: the run's Frame ("pov") and Pacing ("jump-cuts", "long-take", "montage"). */
export interface RunShots {
  frame?: string;
  pacing?: string;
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

function isPullSceneIndex(sceneIndex: number): boolean {
  return sceneIndex >= 0 && sceneIndex < HELPER_LEDGER_BASE;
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

export function scenePrefix(sceneIndex: number): string {
  return `scene-${String(sceneIndex).padStart(2, "0")}`;
}

/** #1716: the QC stamp on a ledger row's clip, when it has one. */
function clipQcOf(item: NodeItem | undefined): ClipQcTake[] | undefined {
  const artifact = item?.artifact;
  return artifact && artifact.type === "video" ? artifact.qc?.takes : undefined;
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

/** A prompt without the look the B-roll planner appends to it (scout's applyCutawayStyleRider). */
function withoutLookRider(prompt: string): string {
  return prompt.replace(/\n\nCUTAWAY STYLE: [\s\S]*$/, "");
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
 * COP-312: the app cuts this run: the server says it is making the cut or its cut waits on a person (`appCut`), or the
 * cut on the run is the app's own. A run still filming says neither, so its pull keeps the upload line.
 */
function appCutsRun(run: Pick<VideoRun, "appCut">, items: readonly NodeItem[]): boolean {
  return run.appCut !== undefined || hasAppCut(items);
}

/** #4589 landing review: the sha-256 of a file already in the pull's folder, null when there is none. */
function fingerprintInFolder(dir: string, file: string | null | undefined, deps: VideoDeps): string | null {
  if (!file || deps.statFile(path.join(dir, file)) === null) return null;
  return createHash("sha256").update(deps.readFileBytes(path.join(dir, file))).digest("hex");
}

/**
 * #4589 landing review: the pull saves the finished video over a file of that name already in the folder (a member's
 * own edit, say), so it says so when the file it found held other bytes. A pull run again over the same film says nothing.
 */
function replacedVideoLines(dir: string, file: string | null | undefined, before: string | null, deps: VideoDeps): string[] {
  if (!file || before === null) return [];
  const after = fingerprintInFolder(dir, file, deps);
  return after !== null && after !== before
    ? [`A different ${file} was already in ${dir}; the pull replaced it with this run's finished video.`]
    : [];
}

/** #4589 landing review: the run ended without finishing: it failed, or someone cancelled it. */
function runStopped(run: Pick<VideoRun, "status">): boolean {
  return run.status === "failed" || run.status === "cancelled" || run.status === "canceled";
}

/** COP-312: the last line of a delivered run's pull: it is delivered, and where its film landed when it did. */
function deliveredLine(dir: string, video: string | null | undefined): string {
  return video ? `This run is delivered. The finished video is ${path.join(dir, video)}.` : "This run is delivered.";
}

export function markPullFailure(manifest: VideoManifest, failure: PullFailure): void {
  manifest.failed.push(failure);
  if (manifest.video === failure.file) manifest.video = null;
  if (manifest.storyboard === failure.file) manifest.storyboard = null;
  if (manifest.reference === failure.file) manifest.reference = null;
  if (manifest.productSheet === failure.file) manifest.productSheet = null;
  if (manifest.setPlate === failure.file) manifest.setPlate = null;
  for (const plate of manifest.filledPlates) {
    if (plate.file === failure.file) plate.file = null;
  }
  if (manifest.music === failure.file) manifest.music = null;
  for (const ref of manifest.cast) {
    if (ref.file === failure.file) ref.file = null;
    for (const view of ref.views ?? []) {
      if (view.file === failure.file) view.file = null;
    }
  }
  if (manifest.narration?.file === failure.file) manifest.narration = null;
  for (const scene of manifest.scenes) {
    // #1689: the word times are relative to ONE file. If that file never
    // landed, the cut would play the other track and read these times against
    // it, so the times go with the file they were measured on.
    const lostWordsSource =
      (scene.clip === failure.file && scene.wordsFrom === "clip") ||
      (scene.voice === failure.file && scene.wordsFrom === "voice");
    if (scene.clip === failure.file) {
      scene.clip = null;
      scene.revoiced = null;
      scene.speechTrimmed = null;
      scene.rawStorageId = null;
      scene.voiceMode = null;
      scene.voiceFirstBlockedBy = null;
      scene.voicePitchHz = null;
      scene.voicePitchMethod = null;
      delete scene.voiceLock;
    }
    if (scene.voice === failure.file) scene.voice = null;
    if (scene.keyframe === failure.file) scene.keyframe = null;
    if (scene.words === failure.file || lostWordsSource) {
      scene.words = null;
      scene.wordsFrom = null;
      scene.wordsDescribe = null;
    }
    // A stored take's words describe its own file: they leave with it, and a
    // take whose clip or words never landed can no longer stand in for the scene.
    for (const take of scene.availableTakes ?? []) {
      const lostClip = take.clip === failure.file;
      if (lostClip) take.clip = null;
      if (lostClip || take.words === failure.file) {
        take.words = null;
        take.wordsFrom = null;
        take.wordsDescribe = null;
        take.wordsStatus = "unavailable";
      }
    }
  }
}

const PULL_CONCURRENCY = 4;

/**
 * COP-375 landing: an error's text with every web link in it said as "a file's link". A download's or a step's error can
 * carry the address it failed on (fetch's "Failed to parse URL from …", a provider's message), and that address opens for
 * anyone who holds it.
 */
export function withoutLinks(text: string): string {
  // A sentence's own mark after a link (a colon, a full stop) stays the sentence's.
  return text.replace(/\b(?:https?|wss?):\/\/[^\s"'<>)\]]+/gi, (link) => `a file's link${/[.,:;!?]+$/.exec(link)?.[0] ?? ""}`);
}

async function runPool<T>(jobs: Array<() => Promise<T>>, size: number): Promise<T[]> {
  const results: T[] = new Array(jobs.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      const index = next++;
      if (index >= jobs.length) return;
      results[index] = await jobs[index]();
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, jobs.length) }, worker));
  return results;
}

const DOWNLOAD_ATTEMPTS = 2;

async function downloadWithRetry(
  download: PullDownload,
  dir: string,
  deps: VideoDeps,
): Promise<PullFailure | null> {
  let lastError = "";
  for (let attempt = 0; attempt < DOWNLOAD_ATTEMPTS; attempt++) {
    try {
      await deps.downloadToFile(download.url, path.join(dir, download.file));
      return null;
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
  }
  return { file: download.file, url: download.url, error: lastError };
}

const SETUP_LABELS: Array<{ key: "set" | "cast" | "voices"; label: string }> = [
  { key: "set", label: "Set" },
  { key: "cast", label: "Cast" },
  { key: "voices", label: "Voices" },
];

export function missingSetupLabels(progress: ShowRow["setupProgress"]): string[] {
  if (!progress) return [];
  return SETUP_LABELS.filter(({ key }) => progress[key] !== true).map(({ label }) => label);
}

export async function showsFlow(json: boolean, deps: VideoDeps): Promise<FlowResult> {
  const res = await deps.get(SHOWS_PATH);
  if (!res.ok) return errorResult(res, json);
  const shows = ((res.data as { shows?: ShowRow[] }).shows ?? []).slice();
  if (json) return { code: 0, lines: [JSON.stringify({ shows })] };
  if (shows.length === 0) {
    return {
      code: 0,
      lines: [
        "No Shows on this brand yet.",
        "A Show is the set, cast and voices your ads reuse. Make one in the dashboard under Video.",
      ],
    };
  }
  const idWidth = Math.max(2, ...shows.map((s) => s.id.length));
  const nameWidth = Math.max(4, ...shows.map((s) => s.name.length));
  const lines = [
    `${"id".padEnd(idWidth)}  ${"name".padEnd(nameWidth)}  state`,
    ...shows.map((show) => {
      const missing = missingSetupLabels(show.setupProgress);
      const state =
        show.ready === true
          ? "ready"
          : missing.length > 0
            ? `not ready — still needs ${missing.join(", ")}`
            : "not ready";
      return `${show.id.padEnd(idWidth)}  ${show.name.padEnd(nameWidth)}  ${state}`;
    }),
    "",
    "Start an ad on a ready Show: exodus video start --show <id> --script script.txt",
  ];
  return { code: 0, lines };
}

export interface StartOptions {
  showId: string;
  scriptFile: string;
  voicePath?: string;
  /** #2247: see `planMusicChoice`. Undefined is "nobody said". */
  music?: boolean;
  wait: boolean;
  json: boolean;
  onProgressLine?: (line: string) => void;
}

export interface ScriptStartOptions {
  scriptFile: string;
  /** #4736: the member said yes to the price a start without it told them (a beta tester's start waits for it). */
  yes?: boolean;
  /** #4736: the price they said yes to (--max-usd): the server refuses a start whose estimate came out higher. */
  maxUsd?: number;
  conceit: string;
  style: string;
  direction?: string;
  voicePath?: string;
  videoModel?: string;
  voiceMode?: VoiceMode;
  /** #2247: see `planMusicChoice`. Undefined is "nobody said". */
  music?: boolean;
  /** #2587: stop at the storyboard for the member. Absent, the app approves
   *  its own storyboard when its checks pass. Set unless --one-shot is given
   *  (Guided is the default since Oct 14, 2026). */
  reviewStoryboard?: true;
  /** #2675: start with the trial director on for this run (admins only). */
  director?: true;
  /** #3909: B-roll cutaways for this run. The server's switch decides who may. */
  broll?: true;
  /** #3304: --frame / --pacing, sent as typed. The server judges them against
   *  the kind of ad and refuses one it can't follow. */
  shots?: RunShots;
  /** COP-47: print the script the run would start on, and start nothing. */
  stopAtScript?: true;
  /** COP-75: a script that doesn't fit the kind of ad is rewritten to fit, and the run starts on that. */
  rewriteToFit?: true;
  /** A real ad's source record file, for a kind that copies an ad shot for shot. */
  sourceRecordFile?: string;
  /** A swipe's adaptation plan file, or "original", for a template that keeps its source's roles and beats. */
  adaptationPlanFile?: string;
  /** Saved template stop response; retain its server approval, source, brief and product. */
  resumeScriptFile?: string;
  renewScriptApproval?: true;
  /** Template-only inputs, validated against the authenticated server's offer. */
  requestedSeconds?: number;
  picturesPerScene?: 1 | 3;
  productId?: string;
  /** Inline JSON or @file; a resume must retain the same signed selection. */
  elementsInput?: string;
  voicesInput?: string;
  /** Input assistance never changes storyboard or spend approval. */
  inputMode?: "automatic" | "manual" | "hybrid";
  structure?: string;
  reference?: string;
  subject?: "product" | "service" | "non-product";
  adaptationIntent?: string;
  describe?: true;
  keepOriginal?: true;
  writerBrief?: { product?: string; audience?: string; offer?: string; mechanism?: string };
  /** Inline JSON or @file; supported cards/settings remain server-owned. */
  templateBriefInput?: string;
  songControlsInput?: string;
  mechanismPlanInput?: string;
  quotePreparation?: true;
  authorizePreparationFile?: string;
  wait: boolean;
  json: boolean;
  onProgressLine?: (line: string) => void;
}

export type VideoStartPlan =
  | { kind: "usage"; line: string }
  | { kind: "show"; opts: StartOptions }
  | { kind: "script"; opts: ScriptStartOptions };

export async function startFlow(opts: StartOptions, deps: VideoDeps): Promise<FlowResult> {
  let script: string;
  try {
    script = deps.readFile(opts.scriptFile);
  } catch (e) {
    return {
      code: 1,
      lines: [
        `Can't read the script file "${opts.scriptFile}": ${e instanceof Error ? e.message : String(e)}`,
      ],
    };
  }
  if (script.trim().length === 0) {
    return { code: 1, lines: [`The script file "${opts.scriptFile}" is empty.`] };
  }

  const res = await deps.post(RUNS_PATH, {
    showId: opts.showId,
    script,
    ...(opts.voicePath ? { voicePath: opts.voicePath } : {}),
    // A Show's own setting is the default here, so both answers have to travel.
    ...(opts.music === undefined ? {} : { music: opts.music }),
  });
  if (!res.ok) return errorResult(res, opts.json);
  const started = res.data as { runId?: string; url?: string };
  if (!started.runId) {
    return { code: 1, lines: ["The server started the ad but did not say which run it is."] };
  }
  const runId = started.runId;
  // COP-319 review: the server's page, on the dashboard this CLI talks to.
  const url = started.url ? onOwnDashboard(started.url, deps.dashboardUrl) : reviewUrl(deps.dashboardUrl, { _id: runId });

  if (!opts.wait) {
    const lines = [
      `Started ad run ${runId}`,
      `Watch it: ${url}`,
      "",
      `Wait for the storyboard here instead: exodus video start … --wait`,
      `Or check in whenever:                exodus video status ${runId}`,
    ];
    return {
      code: 0,
      lines: opts.json ? [JSON.stringify({ runId, url })] : lines,
    };
  }

  return startedThenWait(runId, [`Started ad run ${runId}`, `Watch it: ${url}`], { ...opts, url }, deps);
}

/** #3237: a human --wait prints the start lines and each stage change as they happen. */
export async function startedThenWait(
  runId: string,
  head: string[],
  opts: { json: boolean; url: string; onProgressLine?: (line: string) => void },
  deps: VideoDeps,
): Promise<FlowResult> {
  const stream = opts.json ? undefined : opts.onProgressLine;
  if (stream) for (const line of [...head, ""]) stream(line);
  const waited = await waitFlow(runId, { json: opts.json, url: opts.url, onProgressLine: stream }, deps);
  if (opts.json || stream) return waited;
  return { code: waited.code, lines: [...head, "", ...waited.lines] };
}

function nonBlank(value: string | undefined): string | undefined {
  if (value === undefined || value.trim().length === 0) return undefined;
  return value;
}

function isVoiceMode(value: string): value is VoiceMode {
  return VOICE_MODES.some((mode) => mode === value);
}

export type MusicChoice = { ok: true; music: boolean | undefined } | { ok: false; line: string };

/**
 * #2247: the music answer as one tri-state. `--music` is on, `--no-music` is
 * off, `--music=true|false` and `--music true|false` write the same two answers
 * out, and undefined is "nobody said" — which each door reads as its own
 * default: a Show keeps the Show's setting, a paste-a-script run gets no bed.
 *
 * Read from `occurrences`, not `flags`: #2258 found that `parseArgs` files
 * `--music=false` under the whole key `music=false`, so a reader of `flags`
 * alone sees no music answer at all and quietly starts the run with a bed.
 * Last one typed wins, the rule `flags` already follows.
 */
export function planMusicChoice(occurrences: FlagOccurrence[]): MusicChoice {
  let music: boolean | undefined;
  for (const { flag, value } of occurrences) {
    if (flag === "no-music") {
      music = false;
      continue;
    }
    if (flag !== "music") continue;
    // `parseArgs` records the next word here even when that word is itself a
    // flag, so `--music --wait` is a bare `--music`, not `--music "--wait"`.
    if (value === undefined || value.startsWith("--")) {
      music = true;
      continue;
    }
    const word = value.trim().toLowerCase();
    // Two literal comparisons, not a map lookup: an object map would answer
    // `--music=constructor` from the prototype chain and let it through.
    const literal = word === "true" ? true : word === "false" ? false : undefined;
    if (literal === undefined) {
      return {
        ok: false,
        line: `video start --music takes true or false, or no value at all (got "${value}").`,
      };
    }
    music = literal;
  }
  return { ok: true, music };
}

type ValueFlag = { ok: true; value: string | undefined } | { ok: false; line: string };

/**
 * #2282: a flag that must carry a value, read from `occurrences` so that
 * `--video-model=veo3` counts (parseArgs files it under the whole key) and a
 * bare `--video-model` or `--video-model --wait` is refused. Dropping either
 * would start a paid run on the recipe's default. Last one typed wins.
 */
function planValueFlag(occurrences: FlagOccurrence[], name: string): ValueFlag {
  let value: string | undefined;
  for (const occurrence of occurrences) {
    if (occurrence.flag !== name) continue;
    const given = occurrence.value;
    if (given === undefined || given.startsWith("--") || given.trim().length === 0) {
      return { ok: false, line: `video start --${name} needs a value.` };
    }
    value = given.trim();
  }
  return { ok: true, value };
}

/** A template choice must never silently replace an earlier, conflicting answer. */
function planTemplateValue(occurrences: FlagOccurrence[], name: string, exactText = false): ValueFlag {
  let value: string | undefined;
  for (const occurrence of occurrences) {
    if (occurrence.flag !== name) continue;
    const given = occurrence.value?.trim();
    if (!given || given.startsWith("--")) {
      return { ok: false, line: `video start --${name} needs a value.` };
    }
    const choice = exactText ? occurrence.value! : given;
    if (value !== undefined && value !== choice) {
      return { ok: false, line: `video start --${name} has conflicting values. Pass one choice.` };
    }
    value = choice;
  }
  return { ok: true, value };
}

const TEMPLATE_WRITER_BRIEF_USAGE = "--product-context, --audience, --offer and --mechanism require a template start with --describe; not --adapt, --keep-original or --resume-script.";

export function planVideoStart(
  flags: Record<string, string | boolean>,
  occurrences: FlagOccurrence[],
): VideoStartPlan {
  const showId = nonBlank(flagString(flags, "show"));
  const scriptFile = nonBlank(flagString(flags, "script"));
  const conceit = nonBlank(flagString(flags, "conceit"));
  const style = nonBlank(flagString(flags, "style"));

  if (showId && (conceit || style)) {
    return {
      kind: "usage",
      line: "Pass either --show <id>, or --conceit and --style. Not both.",
    };
  }
  if (!scriptFile) {
    return {
      kind: "usage",
      line: "video start needs --script <file>, a text file of what the ad says.",
    };
  }
  const musicChoice = planMusicChoice(occurrences);
  if (!musicChoice.ok) return { kind: "usage", line: musicChoice.line };
  const videoModelFlag = planValueFlag(occurrences, "video-model");
  if (!videoModelFlag.ok) return { kind: "usage", line: videoModelFlag.line };
  const voiceFlag = planValueFlag(occurrences, "voice");
  if (!voiceFlag.ok) return { kind: "usage", line: voiceFlag.line };
  const frameFlag = planValueFlag(occurrences, "frame");
  if (!frameFlag.ok) return { kind: "usage", line: frameFlag.line };
  const pacingFlag = planValueFlag(occurrences, "pacing");
  if (!pacingFlag.ok) return { kind: "usage", line: pacingFlag.line };
  const recordFlag = planValueFlag(occurrences, "source-record");
  if (!recordFlag.ok) return { kind: "usage", line: recordFlag.line };
  const planFlag = planValueFlag(occurrences, "adaptation-plan");
  if (!planFlag.ok) return { kind: "usage", line: planFlag.line };
  // #4736: the price a beta tester's start said, carried back with --yes.
  const maxUsdFlag = planValueFlag(occurrences, "max-usd");
  if (!maxUsdFlag.ok) return { kind: "usage", line: maxUsdFlag.line };
  if (maxUsdFlag.value !== undefined && !(Number(maxUsdFlag.value) > 0)) {
    return { kind: "usage", line: "video start --max-usd must be the price the start showed, in dollars (e.g. 15.56)." };
  }
  const resumeFlag = planTemplateValue(occurrences, "resume-script");
  if (!resumeFlag.ok) return { kind: "usage", line: resumeFlag.line };
  if (showId && resumeFlag.value !== undefined) {
    return { kind: "usage", line: "--resume-script is a template input, not a --show choice." };
  }
  const secondsFlag = planTemplateValue(occurrences, "requested-seconds");
  if (!secondsFlag.ok) return { kind: "usage", line: secondsFlag.line };
  const picturesFlag = planTemplateValue(occurrences, "pictures-per-scene");
  if (!picturesFlag.ok) return { kind: "usage", line: picturesFlag.line };
  const productFlag = planTemplateValue(occurrences, "product");
  if (!productFlag.ok) return { kind: "usage", line: productFlag.line };
  const elementsFlag = planValueFlag(occurrences, "elements");
  if (!elementsFlag.ok) return { kind: "usage", line: elementsFlag.line };
  const voicesFlag = planValueFlag(occurrences, "voices");
  if (!voicesFlag.ok) return { kind: "usage", line: voicesFlag.line };
  const inputModeFlag = planTemplateValue(occurrences, "input-mode");
  if (!inputModeFlag.ok) return { kind: "usage", line: inputModeFlag.line };
  if (inputModeFlag.value !== undefined
    && inputModeFlag.value !== "automatic" && inputModeFlag.value !== "manual" && inputModeFlag.value !== "hybrid") {
    return { kind: "usage", line: "video start --input-mode must be automatic, manual or hybrid." };
  }
  const structureFlag = planTemplateValue(occurrences, "structure");
  if (!structureFlag.ok) return { kind: "usage", line: structureFlag.line };
  const referenceFlag = planTemplateValue(occurrences, "reference");
  if (!referenceFlag.ok) return { kind: "usage", line: referenceFlag.line };
  const subjectFlag = planTemplateValue(occurrences, "subject");
  if (!subjectFlag.ok) return { kind: "usage", line: subjectFlag.line };
  if (subjectFlag.value !== undefined
    && subjectFlag.value !== "product" && subjectFlag.value !== "service" && subjectFlag.value !== "non-product") {
    return { kind: "usage", line: "video start --subject must be product, service or non-product." };
  }
  const adaptFlag = planTemplateValue(occurrences, "adapt", true);
  if (!adaptFlag.ok) return { kind: "usage", line: adaptFlag.line };
  const briefFlag = planTemplateValue(occurrences, "template-brief");
  if (!briefFlag.ok) return { kind: "usage", line: briefFlag.line };
  const songFlag = planTemplateValue(occurrences, "song-controls");
  if (!songFlag.ok) return { kind: "usage", line: songFlag.line };
  const mechanismFlag = planTemplateValue(occurrences, "mechanism-plan");
  if (!mechanismFlag.ok) return { kind: "usage", line: mechanismFlag.line };
  const authorizationFlag = planTemplateValue(occurrences, "authorize-preparation");
  if (!authorizationFlag.ok) return { kind: "usage", line: authorizationFlag.line };
  const quoteFlags = occurrences.filter(({ flag }) => flag === "quote-preparation");
  if (quoteFlags.some(({ value }) => value !== undefined && !value.startsWith("--"))) {
    return { kind: "usage", line: "--quote-preparation takes no value. It requests a phase quote, not paid preparation." };
  }
  const quotePreparation = quoteFlags.length > 0;
  if (quotePreparation && authorizationFlag.value !== undefined) {
    return { kind: "usage", line: "Pass --quote-preparation to review the quote, or --authorize-preparation <saved-quote.json> to accept that exact quote, not both." };
  }
  const describeFlags = occurrences.filter(({ flag }) => flag === "describe");
  if (describeFlags.some(({ value }) => value !== undefined && !value.startsWith("--"))) {
    return { kind: "usage", line: "--describe takes no value. It writes from the brief in --script." };
  }
  const describe = describeFlags.length > 0;
  const keepFlags = occurrences.filter(({ flag }) => flag === "keep-original");
  if (keepFlags.some(({ value }) => value !== undefined && !value.startsWith("--"))) {
    return { kind: "usage", line: "--keep-original takes no value. It requests guarded review of the exact original, not new adaptation." };
  }
  const keepOriginal = keepFlags.length > 0;
  const writerBrief: NonNullable<ScriptStartOptions["writerBrief"]> = {};
  for (const [flag, field] of [
    ["product-context", "product"], ["audience", "audience"], ["offer", "offer"], ["mechanism", "mechanism"],
  ] as const) {
    const choice = planTemplateValue(occurrences, flag);
    if (!choice.ok) return { kind: "usage", line: choice.line };
    if (choice.value !== undefined) writerBrief[field] = choice.value;
  }
  if (Object.keys(writerBrief).length
    && (!describe || showId || keepOriginal || adaptFlag.value !== undefined || resumeFlag.value !== undefined)) {
    return { kind: "usage", line: TEMPLATE_WRITER_BRIEF_USAGE };
  }
  if (describe && keepOriginal) {
    return { kind: "usage", line: "Pass --describe to write from a brief or --keep-original to review unchanged copy, not both." };
  }
  if (describe && adaptFlag.value !== undefined) {
    return { kind: "usage", line: "Pass --describe to write from a brief or --adapt <intent> to adapt pasted text, not both." };
  }
  if (resumeFlag.value !== undefined && (describe || adaptFlag.value !== undefined)) {
    return { kind: "usage", line: "--resume-script retains the original source and adaptation intent; do not combine it with --describe or --adapt." };
  }
  if (showId && (inputModeFlag.value !== undefined || structureFlag.value !== undefined
    || referenceFlag.value !== undefined || subjectFlag.value !== undefined
    || adaptFlag.value !== undefined || briefFlag.value !== undefined || songFlag.value !== undefined
    || mechanismFlag.value !== undefined || quotePreparation || authorizationFlag.value !== undefined || keepOriginal || describe)) {
    return { kind: "usage", line: "V2 input and preparation flags are template inputs, not --show choices." };
  }
  const requestedSeconds = secondsFlag.value === undefined ? undefined : Number(secondsFlag.value);
  if (requestedSeconds !== undefined && (!Number.isFinite(requestedSeconds) || requestedSeconds <= 0)) {
    return { kind: "usage", line: "video start --requested-seconds must be a positive finite number of seconds." };
  }
  if (picturesFlag.value !== undefined && picturesFlag.value !== "1" && picturesFlag.value !== "3") {
    return { kind: "usage", line: "video start --pictures-per-scene must be 1 or 3." };
  }
  const hasTemplateInputs = requestedSeconds !== undefined || picturesFlag.value !== undefined
    || productFlag.value !== undefined || elementsFlag.value !== undefined || voicesFlag.value !== undefined;
  if (showId && hasTemplateInputs) {
    return { kind: "usage", line: "--requested-seconds, --pictures-per-scene, --product, --elements and --voices are template inputs, not --show choices." };
  }
  const videoModel = videoModelFlag.value;
  const voiceMode = voiceFlag.value;
  // Guided is the default (Luke, Oct 14): the run stops at the storyboard
  // unless --one-shot asks for the whole video in one go. --review-storyboard
  // asks for the default and stays accepted for the scripts that pass it.
  const reviewStoryboardFlag = occurrences.some((o) => o.flag === "review-storyboard");
  const oneShot = occurrences.some((o) => o.flag === "one-shot");
  if (showId && reviewStoryboardFlag) {
    return {
      kind: "usage",
      line: "--review-storyboard works with --conceit, not --show. A Show's ad always stops at the storyboard for you.",
    };
  }
  if (showId && oneShot) {
    return {
      kind: "usage",
      line: "--one-shot works with --conceit, not --show. A Show's ad always stops at the storyboard for you.",
    };
  }
  if (oneShot && reviewStoryboardFlag) {
    return {
      kind: "usage",
      line: "Pass --one-shot or --review-storyboard, not both.",
    };
  }
  if (occurrences.some((o) => o.flag === "one-shot" && o.value !== undefined && !o.value.startsWith("--"))) {
    return {
      kind: "usage",
      line: "--one-shot takes no value. Leave it off to stop at the storyboard.",
    };
  }
  const directorFlags = occurrences.filter((o) => o.flag === "director");
  // #2675: `--director false` must not start a paid review, so any value is refused.
  if (directorFlags.some((o) => o.value !== undefined && !o.value.startsWith("--"))) {
    return {
      kind: "usage",
      line: "--director takes no value. Leave it off to start without the director.",
    };
  }
  const director = directorFlags.length > 0;
  const brollFlags = occurrences.filter((o) => o.flag === "broll");
  if (brollFlags.some((o) => o.value !== undefined && !o.value.startsWith("--"))) {
    return {
      kind: "usage",
      line: "--broll takes no value. Leave it off to start without B-roll.",
    };
  }
  const broll = brollFlags.length > 0;
  const stopFlags = occurrences.filter((o) => o.flag === "stop-at-script");
  if (stopFlags.some((o) => o.value !== undefined && !o.value.startsWith("--"))) {
    return {
      kind: "usage",
      line: "--stop-at-script takes no value. Leave it off to start the run.",
    };
  }
  const stopAtScript = stopFlags.length > 0;
  if (showId && stopAtScript) {
    return {
      kind: "usage",
      line: "--stop-at-script works with --conceit, not --show. A Show's script is read as you wrote it.",
    };
  }
  const refitFlags = occurrences.filter((o) => o.flag === "rewrite-to-fit");
  if (refitFlags.some((o) => o.value !== undefined && !o.value.startsWith("--"))) {
    return {
      kind: "usage",
      line: "--rewrite-to-fit takes no value. Leave it off to start the script as you wrote it.",
    };
  }
  const rewriteToFit = refitFlags.length > 0;
  const renewFlags = occurrences.filter(o => o.flag === "renew-script-approval");
  if (renewFlags.length && (renewFlags.some(o => o.value !== undefined && !o.value.startsWith("--")) ||
    resumeFlag.value === undefined || !stopAtScript || rewriteToFit || showId)) {
    return { kind: "usage", line: "--renew-script-approval takes no value and requires --resume-script --stop-at-script, without --rewrite-to-fit or --show." };
  }
  if (showId && rewriteToFit) {
    return {
      kind: "usage",
      line: "--rewrite-to-fit works with --conceit, not --show. A Show's script is read as you wrote it.",
    };
  }
  if (showId && director) {
    return {
      kind: "usage",
      line: "--director works with --conceit, not --show.",
    };
  }
  if (showId && recordFlag.value) {
    return {
      kind: "usage",
      line: "--source-record works with --conceit, not --show.",
    };
  }
  if (showId && planFlag.value) {
    return {
      kind: "usage",
      line: "--adaptation-plan works with --conceit, not --show.",
    };
  }
  if (showId && broll) {
    return {
      kind: "usage",
      line: "--broll works with --conceit, not --show.",
    };
  }
  if (showId && (frameFlag.value || pacingFlag.value)) {
    return {
      kind: "usage",
      line: "--frame and --pacing work with --conceit, not --show.",
    };
  }
  if (showId && (videoModel || voiceMode)) {
    return {
      kind: "usage",
      line: "--video-model and --voice work with --conceit, not --show. A Show films on its own model.",
    };
  }
  if (voiceMode && !isVoiceMode(voiceMode)) {
    return {
      kind: "usage",
      line: `video start --voice must be native or voice-first (got "${voiceMode}").`,
    };
  }
  if (showId) {
    return {
      kind: "show",
      opts: {
        showId,
        scriptFile,
        voicePath: flagString(flags, "voice-path"),
        music: musicChoice.music,
        wait: flags["wait"] === true,
        json: flags["json"] === true,
      },
    };
  }
  if (!conceit) {
    return {
      kind: "usage",
      line: "video start needs --conceit <kind>.",
    };
  }
  if (!style) {
    return {
      kind: "usage",
      line: "video start needs --style <look>.",
    };
  }

  const direction = nonBlank(flagString(flags, "direction"));
  const voicePath = nonBlank(flagString(flags, "voice-path"));
  const opts: ScriptStartOptions = {
    scriptFile,
    conceit,
    style,
    wait: flags["wait"] === true,
    json: flags["json"] === true,
  };
  if (direction) opts.direction = direction;
  if (voicePath) opts.voicePath = voicePath;
  if (videoModel) opts.videoModel = videoModel;
  if (voiceMode && isVoiceMode(voiceMode)) opts.voiceMode = voiceMode;
  if (musicChoice.music !== undefined) opts.music = musicChoice.music;
  if (!oneShot) opts.reviewStoryboard = true;
  if (occurrences.some((o) => o.flag === "yes")) opts.yes = true;
  if (maxUsdFlag.value !== undefined) opts.maxUsd = Number(maxUsdFlag.value);
  if (director) opts.director = true;
  if (broll) opts.broll = true;
  if (stopAtScript) opts.stopAtScript = true;
  if (rewriteToFit) opts.rewriteToFit = true;
  if (recordFlag.value) opts.sourceRecordFile = recordFlag.value;
  if (planFlag.value) opts.adaptationPlanFile = planFlag.value;
  if (resumeFlag.value) opts.resumeScriptFile = resumeFlag.value;
  if (renewFlags.length) opts.renewScriptApproval = true;
  if (requestedSeconds !== undefined) opts.requestedSeconds = requestedSeconds;
  if (picturesFlag.value !== undefined) opts.picturesPerScene = picturesFlag.value === "3" ? 3 : 1;
  if (productFlag.value !== undefined) opts.productId = productFlag.value;
  if (elementsFlag.value !== undefined) opts.elementsInput = elementsFlag.value;
  if (voicesFlag.value !== undefined) opts.voicesInput = voicesFlag.value;
  if (inputModeFlag.value === "automatic" || inputModeFlag.value === "manual" || inputModeFlag.value === "hybrid") {
    opts.inputMode = inputModeFlag.value;
  }
  if (structureFlag.value !== undefined) opts.structure = structureFlag.value;
  if (referenceFlag.value !== undefined) opts.reference = referenceFlag.value;
  if (subjectFlag.value === "product" || subjectFlag.value === "service" || subjectFlag.value === "non-product") {
    opts.subject = subjectFlag.value;
  }
  if (adaptFlag.value !== undefined) opts.adaptationIntent = adaptFlag.value;
  if (briefFlag.value !== undefined) opts.templateBriefInput = briefFlag.value;
  if (songFlag.value !== undefined) opts.songControlsInput = songFlag.value;
  if (mechanismFlag.value !== undefined) opts.mechanismPlanInput = mechanismFlag.value;
  if (quotePreparation) opts.quotePreparation = true;
  if (authorizationFlag.value !== undefined) opts.authorizePreparationFile = authorizationFlag.value;
  if (describe) opts.describe = true;
  if (keepOriginal) opts.keepOriginal = true;
  if (Object.keys(writerBrief).length) opts.writerBrief = writerBrief;
  if (frameFlag.value || pacingFlag.value) {
    opts.shots = {
      ...(frameFlag.value ? { frame: frameFlag.value } : {}),
      ...(pacingFlag.value ? { pacing: pacingFlag.value } : {}),
    };
  }
  return { kind: "script", opts };
}

interface ResolvedCard {
  conceit: { key: string; label: string };
  family: string;
  wrapper: string | null;
  style: { slug: string; label: string };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Read authorized menus, retaining a template's server-owned default look. */
function scriptRunOptionsOf(data: unknown, door: "script" | "template" = "script"): ScriptRunOptions | null {
  const rows = isRecord(data) ? data[door === "template" ? "templates" : "conceits"] : undefined;
  if (!isRecord(data) || !Array.isArray(rows) || !Array.isArray(data.styles)) {
    return null;
  }
  const conceits: ScriptRunOptions["conceits"] = [];
  for (const row of rows) {
    if (!isRecord(row) || typeof row.key !== "string" || typeof row.label !== "string") return null;
    if (door === "template" && row.style !== undefined) {
      if (!isRecord(row.style) || typeof row.style.slug !== "string" || row.style.slug.trim() === ""
        || typeof row.style.label !== "string") return null;
      conceits.push({ key: row.key, label: row.label, style: { slug: row.style.slug, label: row.style.label } });
    } else {
      conceits.push({ key: row.key, label: row.label });
    }
  }
  const styles: ScriptRunOptions["styles"] = [];
  for (const row of data.styles) {
    if (!isRecord(row) || typeof row.slug !== "string" || typeof row.label !== "string") return null;
    styles.push({ slug: row.slug, label: row.label });
  }
  // #4852: an older server sends no `retired`; a row that can't be read is left out, never a reason to refuse the list.
  const retired = door === "script" && Array.isArray(data.retired)
    ? data.retired.flatMap((row) =>
      isRecord(row) && typeof row.key === "string" && typeof row.refusal === "string" ? [{ key: row.key, refusal: row.refusal }] : [])
    : [];
  return retired.length > 0 ? { conceits, styles, retired } : { conceits, styles };
}

const GOLDEN_TEMPLATE_KEYS = [
  "ugc-template", "authority-yapper-template", "microdrama-template",
  "skeleton-timeline-template", "pixar-song-template", "personification-template",
] as const;

function templateListingResult(menu: ScriptRunOptions, data: unknown, json: boolean): FlowResult {
  const rows = isRecord(data) && Array.isArray(data.templates) ? data.templates : [];
  const templates = menu.conceits.map(({ key, label }) => {
    const row: unknown = rows.find((entry) => isRecord(entry) && entry.key === key);
    const experience = isRecord(row) && isRecord(row.templateExperience) ? row.templateExperience : undefined;
    return {
      key, label,
      description: isRecord(row) && typeof row.description === "string" ? row.description.replace(/\s+/g, " ").trim() : "",
      structureCount: Array.isArray(experience?.structures) ? experience.structures.length : 0,
    };
  });
  const golden = GOLDEN_TEMPLATE_KEYS.flatMap((key) => templates.filter((row) => row.key === key));
  const extras = templates.filter(({ key }) => !GOLDEN_TEMPLATE_KEYS.some((goldenKey) => goldenKey === key));
  if (json) return { code: 0, lines: [JSON.stringify({ templates: [
    ...golden.map((row) => ({ ...row, group: "golden-six" })),
    ...extras.map((row) => ({ ...row, group: "more" })),
  ] })] };
  return { code: 0, lines: templates.length === 0 ? ["No templates are available."] : [
    { label: "Golden Six", templates: golden },
    { label: `${extras.length} more ${extras.length === 1 ? "template" : "templates"}`, templates: extras },
  ].flatMap((group) => group.templates.length ? [
    group.label,
    ...group.templates.map((row) =>
      `  ${row.key} — ${row.label} — ${row.description} — ${row.structureCount} ${row.structureCount === 1 ? "structure" : "structures"}`),
  ] : []) };
}

/** Read the authenticated template catalog without entering any write/start flow. */
async function templateInputOptionsFlow(
  occurrences: FlagOccurrence[],
  json: boolean,
  deps: VideoDeps,
): Promise<FlowResult> {
  const allowed: Record<string, true> = {
    conceit: true, "input-options": true, voice: true, "voice-path": true, "video-model": true, json: true,
  };
  const unsupported = occurrences.find(({ flag }) => !Object.hasOwn(allowed, flag));
  if (unsupported) {
    return { code: 1, usage: true, lines: [`--input-options is read-only; --${unsupported.flag} is not a discovery option.`] };
  }
  if (occurrences.some(({ flag, value }) => flag === "input-options" && value !== undefined && !value.startsWith("--"))) {
    return { code: 1, usage: true, lines: ["--input-options takes no value. Choose the template with --conceit <template>."] };
  }
  const template = planTemplateValue(occurrences, "conceit");
  if (!template.ok) return { code: 1, usage: true, lines: [template.line] };
  if (!template.value && occurrences.some(({ flag }) => flag === "voice" || flag === "voice-path" || flag === "video-model")) {
    return { code: 1, usage: true, lines: ["Choose --conceit <template> to inspect voice and video route options."] };
  }
  const query = new URLSearchParams({ door: "template" });
  if (template.value) query.set("template", template.value);
  for (const [flag, field] of [["voice", "voiceMode"], ["voice-path", "voicePath"], ["video-model", "videoModel"]]) {
    const choice = planValueFlag(occurrences, flag);
    if (!choice.ok) return { code: 1, usage: true, lines: [choice.line] };
    if (choice.value !== undefined) {
      if (flag === "voice" && !isVoiceMode(choice.value)) {
        return { code: 1, usage: true, lines: [`video start --voice must be native or voice-first (got "${choice.value}").`] };
      }
      query.set(field, choice.value);
    }
  }
  const response = await deps.get(`${SCRIPT_RUNS_PATH}?${query}`).catch(() => null);
  if (!response) return adminOnlyResult("Template input options could not be read. Nothing has started.", json);
  if (!response.ok) return errorResult(response, json);
  const menu = scriptRunOptionsOf(response.data, "template");
  if (!menu) return adminOnlyResult("This server did not publish a readable template catalog. Nothing has started.", json);
  if (!template.value) return templateListingResult(menu, response.data, json);
  const options = isRecord(response.data) ? response.data.inputOptions : undefined;
  if (!menu?.conceits.some(({ key }) => key === template.value)
    || !isRecord(options) || !isRecord(options.selectors)
    || typeof options.selectors.elements !== "boolean" || typeof options.selectors.voices !== "boolean"
    || !Array.isArray(options.elements) || !Array.isArray(options.voices)
    || typeof options.voicesUnavailable !== "boolean") {
    return adminOnlyResult("This server did not publish readable input options for that template. Nothing has started.", json);
  }
  const rows = isRecord(response.data) && Array.isArray(response.data.templates) ? response.data.templates : [];
  const selected: unknown = rows.find((row) => isRecord(row) && row.key === template.value);
  const experience = isRecord(selected) && isRecord(selected.templateExperience) ? selected.templateExperience : undefined;
  const capabilities = isRecord(selected) && isRecord(selected.templateCapabilities) ? selected.templateCapabilities : undefined;
  const metadata = {
    ...(experience ? { templateExperience: experience } : {}),
    ...(capabilities ? { templateCapabilities: capabilities } : {}),
  };
  const experienceLines: string[] = [];
  if (experience) {
    if (isRecord(experience.identity)) {
      experienceLines.push(
        `Identity: ${String(experience.identity.summary ?? "")}`,
        ...stringsOf(experience.identity.locks).flatMap((lock) => {
          const lines: string[] = [];
          let remaining = lock.replace(/\s+/g, " ").trim();
          while (remaining.length > 90) {
            const space = remaining.lastIndexOf(" ", 90);
            const end = space > 0 ? space : 90;
            lines.push(`${lines.length ? "          " : "  Locked: "}${remaining.slice(0, end)}`);
            remaining = remaining.slice(end).trimStart();
          }
          lines.push(`${lines.length ? "          " : "  Locked: "}${remaining}`);
          return lines;
        }),
        ...stringsOf(experience.identity.flexible).map((choice) => `  Supported variation: ${choice}`),
      );
    }
    if (Array.isArray(experience.structures)) {
      experienceLines.push("Story structures (select with --structure):");
      let structureNumber = 0;
      for (const structure of experience.structures) {
        if (!isRecord(structure) || typeof structure.key !== "string" || typeof structure.label !== "string") continue;
        experienceLines.push(
          `  ${++structureNumber}. ${structure.label} (${structure.key})${structure.key === experience.defaultStructureKey ? " (template-default)" : ""}`,
          ...(typeof structure.description === "string" ? [`    ${structure.description}`] : []),
          ...(Array.isArray(structure.beats) ? [`    Beats: ${structure.beats
            .filter((beat): beat is Record<string, unknown> & { label: string } => isRecord(beat) && typeof beat.label === "string")
            .map((beat, index) => `${index + 1}. ${beat.label}`).join(" → ")}`] : []),
          ...(typeof structure.exampleScript === "string" ? [
            "    Example:",
            ...structure.exampleScript.split(/\r?\n/).map((line) => `      ${line}`),
          ] : []),
        );
      }
    }
    if (Array.isArray(experience.references)) {
      experienceLines.push("Reference examples — production rights are not granted:");
      for (const reference of experience.references) {
        if (!isRecord(reference) || typeof reference.key !== "string" || typeof reference.label !== "string") continue;
        const playable = reference.availability === "playable" && reference.previewRights !== "restricted"
          && isRecord(reference.media) && reference.media.kind === "video" && typeof reference.media.url === "string"
          && reference.media.url.trim().length > 0;
        const unavailable = reference.previewRights === "restricted" ? "preview restricted"
          : reference.availability === "playable" ? "no video preview"
            : String(reference.availability ?? "unavailable");
        experienceLines.push(
          `  ${reference.label} (${reference.key}): ${playable ? "playable" : `not playable — ${unavailable}`}`,
          ...(typeof reference.unavailableReason === "string" ? [`    ${reference.unavailableReason}`] : []),
          ...(isRecord(reference.source) && typeof reference.source.label === "string" ? [`    Source: ${reference.source.label}`] : []),
          ...(isRecord(reference.source) && typeof reference.source.url === "string" ? [`    URL: ${reference.source.url}`] : []),
        );
      }
    }
  }
  const references: string[] = [];
  for (const row of options.elements) {
    if (!isRecord(row) || typeof row.elementId !== "string" || typeof row.handle !== "string"
      || (row.kind !== "character" && row.kind !== "location")
      || typeof row.name !== "string" || typeof row.look !== "string" || typeof row.imageUrl !== "string") {
      return adminOnlyResult("This server returned unreadable saved references. Nothing has started.", json);
    }
    references.push(
      `  ${row.name} (${row.kind}) — handle: ${row.handle}; elementId: ${row.elementId}`,
      `    Look: ${row.look}`,
      `    Image: ${row.imageUrl}`,
    );
  }
  const voices: string[] = [];
  for (const row of options.voices) {
    if (!isRecord(row) || typeof row.voiceId !== "string" || typeof row.name !== "string"
      || (row.description !== undefined && typeof row.description !== "string")
      || (row.previewUrl !== undefined && typeof row.previewUrl !== "string")) {
      return adminOnlyResult("This server returned unreadable account voices. Nothing has started.", json);
    }
    voices.push(
      `  ${row.name} — voiceId: ${row.voiceId}`,
      ...(row.description ? [`    ${row.description}`] : []),
      ...(row.previewUrl ? [`    Preview: ${row.previewUrl}`] : []),
    );
  }
  if (json) return { code: 0, lines: [JSON.stringify({ ...options, ...metadata })] };
  return {
    code: 0,
    lines: [
      `Template input options: ${template.value}`,
      ...experienceLines,
      ...(capabilities ? [
        "Server-supported creative controls (template-default values are not intelligent automatic choices):",
        JSON.stringify(capabilities, null, 2),
        "Use --template-brief for supported pins. Server locks, dependencies and paid approval still apply.",
      ] : ["V2 creative capabilities are not published by this server; no local catalog or fallback choices are supplied."]),
      ...(!options.selectors.elements
        ? ["Saved references are not supported for this template and selected route."]
        : references.length === 0 ? ["No supported saved references are available."]
          : ["Saved references:", ...references]),
      ...(!options.selectors.voices
        ? ["Account voices are not supported for this template and selected route."]
        : options.voicesUnavailable
          ? ["Account voices are unavailable right now; this is not an empty catalog. No fallback voices are offered."]
          : voices.length === 0 ? ["No account voices are available."]
            : ["Account voices:", ...voices]),
    ],
  };
}

function isResolvedCard(value: unknown): value is ResolvedCard {
  if (!isRecord(value)) return false;
  if (!isRecord(value.conceit) || !isRecord(value.style)) return false;
  if (typeof value.conceit.key !== "string" || typeof value.conceit.label !== "string") return false;
  if (typeof value.family !== "string") return false;
  if (!("wrapper" in value)) return false;
  if (value.wrapper !== null && typeof value.wrapper !== "string") return false;
  if (typeof value.style.slug !== "string" || typeof value.style.label !== "string") return false;
  return true;
}

interface StartedVideoChoice {
  videoModel: string;
  voiceMode: string;
}

function startedVideoChoice(value: unknown): StartedVideoChoice | null {
  if (!isRecord(value)) return null;
  if (typeof value.videoModel !== "string" || typeof value.voiceMode !== "string") return null;
  return { videoModel: value.videoModel, voiceMode: value.voiceMode };
}

function stringsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function isCastNote(value: unknown): value is { name: string; description: string } {
  return isRecord(value) && typeof value.name === "string" && typeof value.description === "string";
}

/** COP-47: the start answer's tidy notes, or null when the server started the script as sent. */
function scriptTidiedOf(value: unknown): ScriptTidied | null {
  if (!isRecord(value)) return null;
  const added = isRecord(value.added) ? value.added : {};
  return {
    setAside: stringsOf(value.setAside),
    added: {
      names: stringsOf(added.names),
      descriptions: Array.isArray(added.descriptions) ? added.descriptions.filter(isCastNote) : [],
    },
  };
}

/** COP-47: what the server's tidy did to the script, in Door 1's words, then a blank line. */
function scriptTidiedHead(tidied: ScriptTidied | null): string[] {
  if (!tidied) return [];
  const { setAside } = tidied;
  const { names, descriptions } = tidied.added;
  return [
    "We laid your script out in the format the video needs. " +
      (setAside.length === 0
        ? "Every spoken word is unchanged."
        : "Every spoken line we kept is word for word what you wrote."),
    ...(names.length === 1 ? [`We called the person your script doesn't name ${names[0]}.`] : []),
    ...(names.length > 1 ? [`We called the people your script doesn't name ${joinedAnd(names)}.`] : []),
    ...(descriptions.length > 0
      ? [
          "We added a short note on who each person is. It's never spoken; it only guides the video:",
          ...descriptions.map(({ name, description }) => `  ${name} — ${description}`),
        ]
      : []),
    ...(setAside.length > 0
      ? [
          "We left out these lines because they don't look like part of the ad:",
          ...setAside.map((line) => `  "${line}"`),
        ]
      : []),
    "",
  ];
}

/** COP-47: a script the server wrote from a description, printed in full. */
function scriptWrittenHead(written: string | null, started: boolean): string[] {
  if (written === null) return [];
  return [
    started
      ? "Your file described the ad, so we wrote this script from it and started the run on it:"
      : "Your file described the ad, so we wrote this script from it:",
    "",
    ...written.split("\n").map((line) => (line ? `  ${line}` : "")),
    "",
  ];
}

function writtenOf(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

/** COP-75: a script the server rewrote to fit the kind of ad (--rewrite-to-fit), printed in full. */
function scriptRewrittenHead(rewritten: string | null, started: boolean): string[] {
  if (rewritten === null) return [];
  return [
    started
      ? "Your script didn't fit this kind of ad, so we wrote a new one from it and started the run on it:"
      : "Your script didn't fit this kind of ad, so we wrote a new one from it:",
    "",
    ...rewritten.split("\n").map((line) => (line ? `  ${line}` : "")),
    "",
  ];
}

/** COP-75: the way out the dashboard offers a script that doesn't fit the kind of ad. */
const REWRITE_OFFER =
  "To have a new script written from yours for this kind of ad, run the same command with --rewrite-to-fit. " +
  "That can change every line and the names.";

/**
 * COP-47: an answer that starts nothing because the script needs the caller
 * first, with the field that says where: a line nobody says (SCRIPT_QUESTION,
 * the lines under `lines`) or, COP-49, a description too thin to write a script
 * from (SCRIPT_TOO_THIN, what it lacks under `missing`). Null for any other
 * refusal.
 */
function scriptNeedsCallerResult(res: ApiResponse<unknown>, json: boolean): FlowResult | null {
  const data = res.data;
  if (!isRecord(data) || !isRecord(data.error)) return null;
  const code = data.error.code;
  const field = code === "SCRIPT_QUESTION" ? "lines" : code === "SCRIPT_TOO_THIN" ? "missing" : null;
  if (field === null) return null;
  const message = formatApiError(res);
  if (json) {
    return {
      code: 1,
      lines: [
        JSON.stringify({ ok: false, status: res.status, code, error: message, [field]: stringsOf(data[field]) }),
      ],
    };
  }
  return { code: 1, lines: [message] };
}

/**
 * COP-47: a start the server refused. When it laid the script out or wrote it
 * first, the notes come ahead of the refusal, since the refusal reads that
 * script, and --json carries it so it can be sent back without a second layout.
 */
function scriptStartRefused(res: ApiResponse<unknown>, json: boolean): FlowResult {
  const data = isRecord(res.data) ? res.data : {};
  const tidied = data.tidied === undefined ? null : scriptTidiedOf(data.tidied);
  const written = writtenOf(data.written);
  const rewritten = writtenOf(data.rewritten);
  // COP-75: the start refused a script that doesn't fit, and a rewrite can fix that.
  const offered = data.rewriteOffered === true;
  if (!tidied && written === null && rewritten === null && !offered) return errorResult(res, json);
  const script = typeof data.script === "string" ? data.script : null;
  const error = videoApiError(res);
  return {
    code: 1,
    lines: json
      ? [
          JSON.stringify({
            ok: false,
            status: res.status,
            error,
            ...(tidied ? { tidied } : {}),
            ...(written !== null ? { written } : {}),
            ...(rewritten !== null ? { rewritten } : {}),
            ...(script !== null ? { script } : {}),
            ...(offered ? { rewriteOffered: true } : {}),
          }),
        ]
      : [
          ...scriptTidiedHead(tidied),
          ...scriptWrittenHead(written, false),
          ...scriptRewrittenHead(rewritten, false),
          error,
          ...(offered ? [REWRITE_OFFER] : []),
        ],
  };
}

function scriptCopyNotes(data: unknown): string[] {
  return isRecord(data) && Array.isArray(data.copyNotes)
    ? data.copyNotes.flatMap(note => isRecord(note) && typeof note.detail === "string" ? [`Copy note: ${note.detail}`] : [])
    : [];
}

/** COP-47: --stop-at-script: the script the run would start on, and nothing started. */
function stoppedAtScriptResult(
  data: Record<string, unknown>,
  json: boolean,
  templateStart: boolean,
  voices: Pick<ScriptStartOptions, "voiceMode" | "voicePath">,
  selections: Pick<ScriptResume, "elements" | "voices">,
  templateIntent?: TemplateIntent,
  context?: Pick<ScriptResume, "templateBrief" | "productId" | "videoModel" | "direction" | "music" | "shots" | "songControls" | "mechanismPlan" | "sourceRecord" | "adaptationPlan">,
  intentResolution?: Record<string, unknown>,
): FlowResult {
  const script = typeof data.script === "string" ? data.script : "";
  const tidied = data.tidied === undefined ? null : scriptTidiedOf(data.tidied);
  const written = writtenOf(data.written);
  const rewritten = writtenOf(data.rewritten);
  if (templateIntent) {
    const retained = scriptResumeOf(data);
    if (!retained?.templateIntent
      || !sameJsonValue(retained.templateIntent, templateIntent)
      || !sameTemplateBrief(retained.templateBrief, context?.templateBrief)
      || retained.productId !== context?.productId || retained.videoModel !== context?.videoModel
      || (data.direction !== undefined && retained.direction !== context?.direction)
      || (data.music !== undefined && retained.music !== context?.music)
      || (data.shots !== undefined && !sameJsonValue(retained.shots, context?.shots))
      || (data.songControls !== undefined && !sameJsonValue(retained.songControls, context?.songControls))
      || (data.mechanismPlan !== undefined && !sameJsonValue(retained.mechanismPlan, context?.mechanismPlan))) {
      return adminOnlyResult(
        "The server did not return a signed script review with the exact original input, mode, structure and adaptation intent. Do not resume this response; request a fresh review.",
        json,
      );
    }
  }
  // These are caller choices, not signed approval or server defaults. Preserve
  // only the two known fields actually selected on this CLI continuation.
  const {
    voiceMode: serverVoiceMode, voicePath: serverVoicePath,
    elements: serverElements, voices: serverVoices, ...templateData
  } = data;
  if (templateStart && (
    (voices.voiceMode !== undefined && serverVoiceMode !== undefined && voices.voiceMode !== serverVoiceMode)
    || (voices.voicePath !== undefined && serverVoicePath !== undefined && voices.voicePath !== serverVoicePath)
  )) {
    return adminOnlyResult(
      "The server returned different voice choices from those selected. Nothing has started. Check the choices and write the script again before resuming.",
      json,
    );
  }
  if (templateStart) {
    const elements = serverElements === undefined ? [] : scriptElementsOf(serverElements);
    const voiceMap = serverVoices === undefined ? {} : scriptVoicesOf(serverVoices);
    if (elements === null || voiceMap === null
      || !sameScriptSelections(selections, { elements, voices: voiceMap })) {
      return adminOnlyResult(
        "The server did not retain the selected references and voices in its script approval response. Nothing has started. Write and approve the script again before resuming.",
        json,
      );
    }
  }
  if (json) {
    return {
      code: 0,
      lines: [
        JSON.stringify({
          ...(templateStart ? {
            ...templateData,
            ...selections,
            ...(voices.voiceMode !== undefined ? { voiceMode: voices.voiceMode } : {}),
            ...(voices.voicePath !== undefined ? { voicePath: voices.voicePath } : {}),
            ...(templateIntent && context?.direction !== undefined ? { direction: context.direction } : {}),
            ...(templateIntent && context?.music !== undefined ? { music: context.music } : {}),
            ...(templateIntent && context?.shots !== undefined ? { shots: context.shots } : {}),
            ...(templateIntent && context?.songControls !== undefined ? { songControls: context.songControls } : {}),
            ...(templateIntent && context?.mechanismPlan !== undefined ? { mechanismPlan: context.mechanismPlan } : {}),
            ...(templateIntent && context?.sourceRecord !== undefined ? { sourceRecord: context.sourceRecord } : {}),
            ...(templateIntent && context?.adaptationPlan !== undefined ? { adaptationPlan: context.adaptationPlan } : {}),
            ...(intentResolution !== undefined ? { intentResolution } : {}),
          } : {}),
          stoppedAtScript: true,
          script,
          ...(tidied ? { tidied } : {}),
          ...(written !== null ? { written } : {}),
          ...(rewritten !== null ? { rewritten } : {}),
          ...(Array.isArray(data.copyNotes) ? { copyNotes: data.copyNotes } : {}),
        }),
      ],
    };
  }
  return {
    code: 0,
    lines: [
      ...scriptTidiedHead(tidied),
      ...scriptCopyNotes(data),
      ...(templateIntent ? [
        `Input assistance: ${templateIntent.mode === "auto" ? "automatic" : templateIntent.mode}`,
        ...(templateIntent.structureKey ? [`Structure: ${templateIntent.structureKey}`] : []),
        ...(templateIntent.referenceKey ? [`Reference inspiration: ${templateIntent.referenceKey} (not production rights)`] : []),
        "",
      ] : []),
      ...(templateIntent ? intentResolution ? [
        "Effective creative brief (server-resolved; raw pins remain separate):",
        JSON.stringify(intentResolution.effectiveBrief, null, 2),
        "Choice provenance (template-default / resolved / pinned):",
        JSON.stringify(intentResolution.provenance, null, 2),
        "",
      ] : ["This server did not publish resolved-choice provenance for this draft.", ""] : []),
      ...(templateIntent?.input.kind === "adapt" ? [
        "Original pasted text (retained exactly in --json):",
        templateIntent.input.originalText,
        "",
        "Adaptation intent:",
        templateIntent.input.adaptationIntent!,
        "",
        templateIntent.input.originalText === script
          ? "No text changed. The original was kept; no adaptation is claimed."
          : "Changed text — compare the original above with the complete resulting script below:",
        "",
      ] : []),
      templateIntent
        ? "Script preparation finished; no storyboard or video run has started. Review this exact resulting script before continuing:"
        : rewritten !== null
          ? "Your script didn't fit this kind of ad, so we wrote a new one from it. Nothing has started."
          : written !== null
            ? "Your file described the ad, so we wrote this script from it. Nothing has started."
            : "This is the script the run would start on. Nothing has started.",
      "",
      ...script.split("\n").map((line) => (line ? `  ${line}` : "")),
      "",
      ...(templateStart ? [
        "Use --stop-at-script --json to save the server-issued approval, original source and template choices as a JSON file.",
        "Edit only a separate script file, then repeat --conceit and --style with --resume-script <saved-stop-response.json> --script <edited.txt>, without --stop-at-script.",
      ] : [
        "To start it, save it to a file and run the same command with --script <that file> and without --stop-at-script.",
      ]),
    ],
  };
}

function scriptStartedLines(
  runId: string,
  url: string,
  card: ResolvedCard | null,
  video: StartedVideoChoice | null,
  director: boolean,
): string[] {
  return [
    `Started ad run ${runId}`,
    ...(card
      ? [
          `Conceit: ${card.conceit.label}`,
          `Family: ${card.family}`,
          `Wrapper: ${card.wrapper ?? ""}`,
          `Style: ${card.style.label}`,
        ]
      : ["The server did not include a resolved card."]),
    ...(video ? [`Video model: ${video.videoModel}`, `Voice: ${video.voiceMode}`] : []),
    ...(director ? ["Director: on for this ad"] : []),
    `Watch it: ${url}`,
  ];
}

/** The start's own facts added to the one JSON answer a --json --wait prints. */
function waitJsonWith(waited: FlowResult, facts: Record<string, unknown>): FlowResult {
  const first = waited.lines[0];
  if (typeof first !== "string") return waited;
  let parsed: unknown;
  try {
    parsed = JSON.parse(first);
  } catch {
    return waited;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return waited;
  return {
    code: waited.code,
    lines: [JSON.stringify({ ...parsed, ...facts })],
  };
}

type ScriptElement = { handle: string; elementId: string };

/** Only the declared saved-reference fields cross the CLI's launch boundary. */
function scriptElementsOf(value: unknown): ScriptElement[] | null {
  if (!Array.isArray(value)) return null;
  const elements: ScriptElement[] = [];
  for (const row of value) {
    if (!isRecord(row) || Object.keys(row).some((key) => key !== "handle" && key !== "elementId")
      || typeof row.handle !== "string" || row.handle.trim() === ""
      || typeof row.elementId !== "string" || row.elementId.trim() === "") return null;
    elements.push({ handle: row.handle, elementId: row.elementId });
  }
  return elements;
}

/**
 * HTTP parseVoiceRequests grammar, kept inside the CLI rootDir. The existing
 * --voices parser owns JSON/@file loading; the server owns speaker/account binding.
 * Empty maps are an intentional no-selection and are omitted from the request.
 */
function scriptVoicesOf(value: unknown): VoiceMap | null {
  if (!isRecord(value)) return null;
  const entries: [string, VoiceMap[string]][] = [];
  for (const [who, choice] of Object.entries(value)) {
    if (choice === null) {
      entries.push([who, null]);
      continue;
    }
    const voiceId = typeof choice === "string" ? choice : isRecord(choice) ? choice.voiceId : undefined;
    if (typeof voiceId !== "string" || voiceId.trim() === "" || /\s/.test(voiceId.trim())) return null;
    entries.push([who, typeof choice === "string" ? choice : {
      voiceId,
      ...(isRecord(choice) && typeof choice.label === "string" ? { label: choice.label } : {}),
    }]);
  }
  return Object.fromEntries(entries);
}

/** Match the signed context: references by handle, parsed voice choices by speaker. */
function sameScriptSelections(
  left: Pick<ScriptResume, "elements" | "voices">,
  right: Pick<ScriptResume, "elements" | "voices">,
): boolean {
  const facts = [left, right].map((selection) => ({
    elements: [...(selection.elements ?? [])].sort((a, b) => a.handle.localeCompare(b.handle)),
    voices: Object.entries(selection.voices ?? {})
      .map(([who, choice]) => {
        const voiceId = typeof choice === "string" ? choice : choice?.voiceId;
        const label = typeof choice === "object" && choice !== null ? choice.label?.trim() : undefined;
        return {
          who: who.trim(),
          choice: voiceId === undefined ? null : {
            voiceId: voiceId.trim(), ...(label ? { label } : {}),
          },
        };
      })
      .sort((a, b) => a.who.localeCompare(b.who)),
  }));
  return JSON.stringify(facts[0]) === JSON.stringify(facts[1]);
}

/** V2 wire mirror: standalone CLI cannot import outside its TypeScript rootDir.
 * Capability resolution, locks and receipt verification remain server-owned. */
type TemplateIntent = {
  mode: "auto" | "manual" | "hybrid";
  structureKey?: string;
  referenceKey?: string;
  input: { kind: "brief" | "adapt"; subject?: "product" | "service" | "non-product"; originalText: string; adaptationIntent?: string };
};

type ScriptTemplateBrief = {
  cards?: Record<string, string>;
  settings?: Record<string, string | number | boolean>;
};

/** Transport shape only; never a second template capability validator. */
function scriptTemplateBriefOf(value: unknown): ScriptTemplateBrief | null {
  if (!isRecord(value) || Object.keys(value).some((key) => key !== "cards" && key !== "settings")) return null;
  if (value.cards !== undefined
    && (!isRecord(value.cards) || !Object.values(value.cards).every((card) => typeof card === "string"))) return null;
  if (value.settings !== undefined
    && (!isRecord(value.settings) || !Object.values(value.settings).every((setting) =>
      typeof setting === "string" || typeof setting === "boolean"
      || (typeof setting === "number" && Number.isFinite(setting))))) return null;
  return value as ScriptTemplateBrief;
}

function withoutBlankTemplatePins<T>(pins: Record<string, T> | undefined): Record<string, T> | undefined {
  if (pins === undefined) return undefined;
  let result = pins;
  for (const [key, value] of Object.entries(pins)) {
    if (typeof value !== "string" || value.trim() !== "") continue;
    if (result === pins) result = { ...pins };
    delete result[key];
  }
  return Object.keys(result).length ? result : undefined;
}

function templateIntentOf(value: unknown): TemplateIntent | null {
  if (!isRecord(value) || Object.keys(value).some((key) => !["mode", "structureKey", "referenceKey", "input"].includes(key))
    || (value.mode !== "auto" && value.mode !== "manual" && value.mode !== "hybrid")) return null;
  for (const field of ["structureKey", "referenceKey"]) {
    if (value[field] !== undefined && (typeof value[field] !== "string" || value[field].trim() === "")) return null;
  }
  const input = value.input;
  if (!isRecord(input) || Object.keys(input).some((key) => !["kind", "subject", "originalText", "adaptationIntent"].includes(key))
    || (input.kind !== "brief" && input.kind !== "adapt")
    || typeof input.originalText !== "string" || input.originalText.trim() === "") return null;
  if (input.subject !== undefined && input.subject !== "product" && input.subject !== "service" && input.subject !== "non-product") return null;
  if (input.kind === "adapt"
    ? typeof input.adaptationIntent !== "string" || input.adaptationIntent.trim() === ""
    : input.adaptationIntent !== undefined) return null;
  return {
    mode: value.mode,
    ...(value.structureKey !== undefined ? { structureKey: value.structureKey as string } : {}),
    ...(value.referenceKey !== undefined ? { referenceKey: value.referenceKey as string } : {}),
    input: {
      kind: input.kind, originalText: input.originalText,
      ...(input.subject !== undefined ? { subject: input.subject as "product" | "service" | "non-product" } : {}),
      ...(input.kind === "adapt" ? { adaptationIntent: input.adaptationIntent as string } : {}),
    },
  };
}
function sameTemplateBrief(left: ScriptTemplateBrief | undefined, right: ScriptTemplateBrief | undefined): boolean {
  for (const field of ["cards", "settings"] as const) {
    const a = left?.[field] ?? {};
    const b = right?.[field] ?? {};
    if (Object.keys(a).length !== Object.keys(b).length
      || Object.entries(a).some(([key, value]) => !Object.hasOwn(b, key) || b[key] !== value)) return false;
  }
  return true;
}

function sameJsonValue(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((value, index) => sameJsonValue(value, right[index]));
  }
  if (!isRecord(left) || !isRecord(right)) return false;
  return Object.keys(left).length === Object.keys(right).length
    && Object.entries(left).every(([key, value]) => Object.hasOwn(right, key) && sameJsonValue(value, right[key]));
}

type PreparationPhase = "script" | "storyboard";
type PreparationQuote = {
  quoteId: string; phase: PreparationPhase; contextHash: string; expiresAt: number;
  estimatedUsd: number | null; maximumUsd: number; scope: string;
};
type SavedPreparationQuote = {
  preparationQuote: PreparationQuote; requestId: string; input: Record<string, unknown>;
  intentResolution?: Record<string, unknown>;
};

function preparationQuoteOf(value: unknown): PreparationQuote | null {
  if (!isRecord(value) || typeof value.quoteId !== "string" || !value.quoteId.trim()
    || (value.phase !== "script" && value.phase !== "storyboard")
    || typeof value.contextHash !== "string" || !value.contextHash.trim()
    || typeof value.expiresAt !== "number" || !Number.isFinite(new Date(value.expiresAt).getTime())
    || (value.estimatedUsd !== null && (typeof value.estimatedUsd !== "number" || !Number.isFinite(value.estimatedUsd) || value.estimatedUsd < 0))
    || typeof value.maximumUsd !== "number" || !Number.isFinite(value.maximumUsd) || value.maximumUsd <= 0
    || typeof value.scope !== "string" || !value.scope.trim()) return null;
  return {
    quoteId: value.quoteId, phase: value.phase, contextHash: value.contextHash, expiresAt: value.expiresAt,
    estimatedUsd: value.estimatedUsd, maximumUsd: value.maximumUsd, scope: value.scope,
  };
}

/** Project the existing HTTP route to its actual Convex preparation args, not
 * to a second validator. Voice-map parsing is already done above; this is only
 * the same declared map-to-array transport that the HTTP route performs. */
function preparationInputOf(body: Record<string, unknown>, phase: PreparationPhase): Record<string, unknown> {
  const input: Record<string, unknown> = {};
  for (const field of [
    "script", "conceit", "style", "templateBrief", "productId", "elements", "voiceMode", "voicePath",
    "videoModel", "scriptApproval", "approvedSource", "adaptationPlan", "direction", "templateIntent",
    "music", "shots", "songControls", "mechanismPlan",
  ]) {
    if (body[field] !== undefined) input[field] = body[field];
  }
  if (body.voices !== undefined) {
    input.voices = Object.entries(body.voices as VoiceMap).map(([who, choice]) => {
      const voiceId = typeof choice === "string" ? choice.trim() : choice?.voiceId.trim();
      const label = typeof choice === "object" && choice !== null ? choice.label?.trim() : undefined;
      return {
        who: who.trim(),
        choice: voiceId === undefined ? { kind: "clear" } : {
          kind: "pin", voiceId, ...(label ? { label } : {}),
        },
      };
    });
  }
  if (phase === "script") {
    input.operation = body.rewriteToFit === true ? "rewrite" : body.describe === true ? "write" : "reapprove";
    if (body.describe !== undefined) input.describe = body.describe;
  } else {
    for (const field of ["reviewStoryboard", "director", "broll", "sourceRecord"]) {
      if (body[field] !== undefined) input[field] = body[field];
    }
    input.launchedVia = "cli";
  }
  return input;
}

async function templateResolutionFlow(
  template: string,
  templateIntent: TemplateIntent,
  templateBrief: ScriptTemplateBrief | undefined,
  route: Pick<ScriptStartOptions, "voiceMode" | "voicePath" | "videoModel" | "json"> & { songControls?: Record<string, unknown> },
  deps: VideoDeps,
): Promise<{ kind: "result"; result: FlowResult } | { kind: "resolution"; value?: Record<string, unknown> }> {
  const query = new URLSearchParams({ door: "template", template, templateIntent: JSON.stringify(templateIntent) });
  if (templateBrief !== undefined) query.set("templateBrief", JSON.stringify(templateBrief));
  for (const field of ["voiceMode", "voicePath", "videoModel"] as const) {
    const value = route[field];
    if (value !== undefined) query.set(field, value);
  }
  const response = await deps.get(`${SCRIPT_RUNS_PATH}?${query}`).catch(() => null);
  const refused = (line: string) => ({ kind: "result" as const, result: adminOnlyResult(line, route.json) });
  if (!response) return refused("Current template input options could not be read. No paid preparation was requested.");
  if (!response.ok) return { kind: "result", result: errorResult(response, route.json) };
  const options = isRecord(response.data) ? response.data.inputOptions : undefined;
  if (!isRecord(options)) return refused("The server did not return selected template input options. No paid preparation was requested.");
  if (route.songControls !== undefined) {
    const rows = isRecord(response.data) && Array.isArray(response.data.templates) ? response.data.templates : [];
    const selected: unknown = rows.find((row) => isRecord(row) && row.key === template);
    const capabilities = isRecord(selected) && isRecord(selected.templateCapabilities) ? selected.templateCapabilities : undefined;
    if (capabilities?.songControls !== true) {
      return refused("The server does not advertise Song controls for this template. Your pins were not discarded. Remove them explicitly with --song-controls '{}' or select a supported template and request fresh review. No paid preparation was requested.");
    }
  }
  if (options.intentResolution === undefined) return { kind: "resolution" };
  const raw = options.intentResolution;
  const intent = isRecord(raw) ? templateIntentOf(raw.intent) : null;
  if (!isRecord(raw) || !intent || !sameJsonValue(intent, templateIntent) || typeof raw.ok !== "boolean"
    || !isRecord(raw.effectiveBrief) || !isRecord(raw.provenance) || !Array.isArray(raw.holds)) {
    return refused("The server returned unreadable or stale template input resolution. No paid preparation was requested.");
  }
  const holds: Array<{ code: string; field: string; message: string }> = [];
  for (const hold of raw.holds) {
    if (!isRecord(hold) || typeof hold.code !== "string" || typeof hold.field !== "string" || typeof hold.message !== "string") {
      return refused("The server returned unreadable template input holds. No paid preparation was requested.");
    }
    holds.push({ code: hold.code, field: hold.field, message: hold.message });
  }
  // Project only the declared safe view; Spec and engine prompts never become CLI output.
  const value: Record<string, unknown> = {
    ok: raw.ok, intent, effectiveBrief: raw.effectiveBrief, provenance: raw.provenance, holds,
    ...(raw.structure !== undefined ? { structure: raw.structure } : {}),
    ...(raw.reference !== undefined ? { reference: raw.reference } : {}),
    ...(raw.capabilities !== undefined ? { capabilities: raw.capabilities } : {}),
  };
  if (!raw.ok || holds.length > 0) {
    const error = holds.length ? holds.map(({ field, message }) => `${field}: ${message}`).join("\n") : "The current template input is held.";
    return {
      kind: "result",
      result: { code: 1, lines: route.json ? [JSON.stringify({ ok: false, error, intentResolution: value })] : [error, "No paid preparation was requested."] },
    };
  }
  return { kind: "resolution", value };
}

async function preparationFlow(
  phase: PreparationPhase,
  input: Record<string, unknown>,
  opts: Pick<ScriptStartOptions, "quotePreparation" | "authorizePreparationFile" | "json">,
  deps: VideoDeps,
  intentResolution?: Record<string, unknown>,
  reviewedControls?: Pick<ScriptResume, "songControls" | "mechanismPlan">,
): Promise<
  | { kind: "result"; result: FlowResult }
  | { kind: "authorized"; authorization: { quoteId: string; maximumUsd: number }; canonicalInput: Record<string, unknown> }
> {
  const result = (line: string) => ({ kind: "result" as const, result: adminOnlyResult(line, opts.json) });
  let saved: SavedPreparationQuote | undefined;
  if (opts.authorizePreparationFile !== undefined) {
    try {
      const value: unknown = JSON.parse(deps.readFile(opts.authorizePreparationFile));
      const quote = isRecord(value) ? preparationQuoteOf(value.preparationQuote) : null;
      if (!isRecord(value) || !quote || typeof value.requestId !== "string" || !value.requestId.trim()
        || !isRecord(value.input)) throw new Error("expected an unchanged --quote-preparation --json response");
      saved = { preparationQuote: quote, requestId: value.requestId, input: value.input };
    } catch (error) {
      return result(`Can't read --authorize-preparation: ${error instanceof Error ? error.message : String(error)}. No paid preparation was requested.`);
    }
    if (saved.preparationQuote.phase !== phase) {
      return result("The saved preparation quote belongs to a different phase or input. Review a new quote for this exact draft; an old quote cannot authorize changed text or context. No paid preparation was requested.");
    }
  } else if (!opts.quotePreparation) {
    return result("Template preparation requires a reviewed phase quote. Repeat this command with --quote-preparation --json, save and review the response, then explicitly accept it with --authorize-preparation <saved-quote.json>. Input mode never approves spending. No paid preparation was requested.");
  }
  // Authorization checks the SAME free quote operation, never a new requestId.
  // This also refuses an old server before its legacy script route can spend.
  const requestId = saved?.requestId ?? randomUUID();
  const response = await deps.post("/api/v2/video/template-preparation", { phase, requestId, input }).catch(() => null);
  if (!response) return result("The preparation quote could not be read. Keep the same saved quote for recovery; no paid preparation was requested.");
  if (!response.ok && response.status === 404) return result("The preparation quote endpoint is unavailable for this key or server. No paid preparation was requested.");
  if (!response.ok && scriptApprovalNeedsReview(videoApiError(response))) {
    return result(`${videoApiError(response)} ${SCRIPT_APPROVAL_RENEWAL}`);
  }
  if (!response.ok) return { kind: "result", result: errorResult(response, opts.json) };
  const quote = preparationQuoteOf(response.data);
  if (!quote || quote.phase !== phase) return result("This server did not return a usable quote for the requested phase. No paid preparation was requested.");
  const canonicalInput = isRecord(response.data) && isRecord(response.data.canonicalInput) ? response.data.canonicalInput : null;
  if (!canonicalInput || canonicalInput.script !== input.script
    || !sameJsonValue(canonicalInput.templateIntent, input.templateIntent)
    || !sameJsonValue(canonicalInput.approvedSource, input.approvedSource)
    || canonicalInput.operation !== input.operation || canonicalInput.describe !== input.describe
    || (canonicalInput.songControls !== undefined && !isRecord(canonicalInput.songControls))
    || (canonicalInput.mechanismPlan !== undefined && !isRecord(canonicalInput.mechanismPlan))) {
    return result("The server did not return canonical preparation input for the same exact source and operation. No paid preparation was requested.");
  }
  if (reviewedControls && (
    !sameJsonValue(canonicalInput.songControls, reviewedControls.songControls)
    || !sameJsonValue(canonicalInput.mechanismPlan, reviewedControls.mechanismPlan)
  )) {
    return result("The script or template context changed after review. Resume with --stop-at-script --json to review the current controls before starting. No paid preparation was requested.");
  }
  if (saved) {
    if (!sameJsonValue(quote, saved.preparationQuote)) {
      return result("The server returned different preparation authority. The saved approval was not replayed and the new quote was not accepted. Review current authority explicitly; no paid preparation was requested.");
    }
    if (!sameJsonValue(canonicalInput, saved.input)) {
      return result("The saved preparation quote belongs to a different phase or input. Review a new quote for this exact draft; an old quote cannot authorize changed text or context. No paid preparation was requested.");
    }
    return { kind: "authorized", authorization: { quoteId: quote.quoteId, maximumUsd: saved.preparationQuote.maximumUsd }, canonicalInput };
  }
  const envelope: SavedPreparationQuote = { preparationQuote: quote, requestId, input: canonicalInput, ...(intentResolution ? { intentResolution } : {}) };
  return {
    kind: "result",
    result: {
      code: 0,
      lines: opts.json ? [JSON.stringify(envelope)] : [
        `${phase === "script" ? "Script" : "Storyboard"} preparation quote (no paid preparation requested)`,
        quote.estimatedUsd === null
          ? "Actual cost unknown; only the maximum allowance is available."
          : `Approximate estimate: $${quote.estimatedUsd}`,
        `Maximum for this phase: $${quote.maximumUsd}`,
        `Scope: ${quote.scope}`,
        `Expires: ${new Date(quote.expiresAt).toISOString()}`,
        ...(intentResolution ? [
          "Effective creative brief and provenance (server):",
          JSON.stringify({ effectiveBrief: intentResolution.effectiveBrief, provenance: intentResolution.provenance }, null, 2),
        ] : ["This server did not publish resolved-choice provenance for this draft."]),
        "This is not a whole-video price or approval.",
        "Save this command's --quote-preparation --json response. After reviewing it, repeat the exact draft with --authorize-preparation <saved-quote.json> instead of --quote-preparation.",
      ],
    },
  };
}

function scriptJsonObjectInput(input: string, deps: Pick<VideoDeps, "readFile">): Record<string, unknown> {
  const raw = input.trim();
  const value: unknown = JSON.parse(raw.startsWith("@") ? deps.readFile(raw.slice(1)) : raw);
  if (!isRecord(value)) throw new Error("expected a JSON object");
  return value;
}


const SCRIPT_APPROVAL_RENEWAL = "Keep your edited --script file and original saved response. Re-run with the same --resume-script plus --stop-at-script --renew-script-approval --quote-preparation --json, review that quote, then replace --quote-preparation with --authorize-preparation <quote.json>. This checks your retained edits; it does not request a fresh write.";

/** HTTP continuation fields; scriptApproval is opaque and only the server can verify it. */
type ScriptResume = {
  reviewedScript: string;
  templateIntent?: TemplateIntent;
  direction?: string;
  music?: boolean;
  shots?: RunShots;
  songControls?: Record<string, unknown>;
  mechanismPlan?: Record<string, unknown>;
  sourceRecord?: unknown;
  adaptationPlan?: unknown;
  scriptApproval: string;
  approvedSource: { mode: "verbatim" | "description"; text: string };
  templateBrief?: ScriptTemplateBrief;
  productId?: string;
  voiceMode?: VoiceMode;
  voicePath?: string;
  videoModel?: string;
  elements?: ScriptElement[];
  voices?: VoiceMap;
};

function scriptResumeOf(value: unknown): ScriptResume | null {
  if (!isRecord(value) || value.stoppedAtScript !== true
    || typeof value.script !== "string" || value.script.trim() === "") return null;
  if (typeof value.scriptApproval !== "string" || value.scriptApproval.trim() === "") return null;
  const source = value.approvedSource;
  if (!isRecord(source) || Object.keys(source).some((key) => key !== "mode" && key !== "text")
    || (source.mode !== "verbatim" && source.mode !== "description")
    || typeof source.text !== "string" || source.text.trim() === "") return null;
  const brief = value.templateBrief === undefined ? undefined : scriptTemplateBriefOf(value.templateBrief);
  if (brief === null) return null;
  const templateIntent = value.templateIntent === undefined ? undefined : templateIntentOf(value.templateIntent);
  if (templateIntent === null) return null;
  if (templateIntent && value.direction !== undefined && typeof value.direction !== "string") return null;
  if (templateIntent) {
    if (value.music !== undefined && typeof value.music !== "boolean") return null;
    if (value.shots !== undefined && (!isRecord(value.shots)
      || Object.keys(value.shots).some((key) => key !== "frame" && key !== "pacing")
      || !Object.values(value.shots).every((field) => typeof field === "string"))) return null;
    if (value.songControls !== undefined && !isRecord(value.songControls)) return null;
    if (value.mechanismPlan !== undefined && !isRecord(value.mechanismPlan)) return null;
  }
  if (value.productId !== undefined
    && (typeof value.productId !== "string" || value.productId.trim() === "")) return null;
  if (value.voiceMode !== undefined
    && (typeof value.voiceMode !== "string" || !isVoiceMode(value.voiceMode))) return null;
  // Path names remain the server's authority, just as for --voice-path.
  if (value.voicePath !== undefined
    && (typeof value.voicePath !== "string" || value.voicePath.trim() === "")) return null;
  // Supported models and their voice compatibility remain the server's authority.
  if (value.videoModel !== undefined
    && (typeof value.videoModel !== "string" || value.videoModel.trim() === "")) return null;
  const elements = value.elements === undefined ? undefined : scriptElementsOf(value.elements);
  const voices = value.voices === undefined ? undefined : scriptVoicesOf(value.voices);
  if (elements === null || voices === null) return null;
  return {
    reviewedScript: value.script,
    ...(templateIntent !== undefined ? { templateIntent } : {}),
    ...(templateIntent && typeof value.direction === "string" ? { direction: value.direction } : {}),
    ...(templateIntent && value.music !== undefined ? { music: value.music as boolean } : {}),
    ...(templateIntent && value.shots !== undefined ? { shots: value.shots as RunShots } : {}),
    ...(templateIntent && value.songControls !== undefined ? { songControls: value.songControls as Record<string, unknown> } : {}),
    ...(templateIntent && value.mechanismPlan !== undefined ? { mechanismPlan: value.mechanismPlan as Record<string, unknown> } : {}),
    ...(templateIntent && value.sourceRecord !== undefined ? { sourceRecord: value.sourceRecord } : {}),
    ...(templateIntent && value.adaptationPlan !== undefined ? { adaptationPlan: value.adaptationPlan } : {}),
    scriptApproval: value.scriptApproval,
    approvedSource: { mode: source.mode, text: source.text },
    ...(brief !== undefined ? { templateBrief: brief as ScriptResume["templateBrief"] } : {}),
    ...(value.productId !== undefined ? { productId: value.productId as string } : {}),
    ...(value.voiceMode !== undefined ? { voiceMode: value.voiceMode as VoiceMode } : {}),
    ...(value.voicePath !== undefined ? { voicePath: value.voicePath as string } : {}),
    ...(value.videoModel !== undefined ? { videoModel: value.videoModel as string } : {}),
    ...(elements !== undefined ? { elements } : {}),
    ...(voices !== undefined ? { voices } : {}),
  };
}

export async function startScriptFlow(
  opts: ScriptStartOptions,
  deps: VideoDeps,
): Promise<FlowResult> {
  let script: string;
  try {
    script = deps.readFile(opts.scriptFile);
  } catch (e) {
    return {
      code: 1,
      lines: [
        `Can't read the script file "${opts.scriptFile}": ${e instanceof Error ? e.message : String(e)}`,
      ],
    };
  }
  if (script.trim().length === 0) {
    return { code: 1, lines: [`The script file "${opts.scriptFile}" is empty.`] };
  }
  if (opts.writerBrief) script = composeTemplateBrief({ ...opts.writerBrief, about: script });
  let resume: ScriptResume | undefined;
  if (opts.resumeScriptFile) {
    let saved: unknown;
    try {
      saved = JSON.parse(deps.readFile(opts.resumeScriptFile));
    } catch (error) {
      return { code: 1, lines: [`Can't read the saved script response "${opts.resumeScriptFile}" as JSON: ${String(error)}`] };
    }
    const parsed = scriptResumeOf(saved);
    if (!parsed) {
      return {
        code: 1,
        lines: ["--resume-script needs a saved stoppedAtScript:true response with a nonempty script and server-issued scriptApproval, approvedSource { mode: \"verbatim\" | \"description\", text }, and valid templateBrief/productId/voiceMode/voicePath/videoModel/elements/voices if supplied. Write and explicitly approve a fresh script with --stop-at-script --json before resuming."],
      };
    }
    resume = parsed;
  }
  if (opts.renewScriptApproval && (!resume || !opts.stopAtScript || opts.rewriteToFit)) {
    return adminOnlyResult("--renew-script-approval requires --resume-script --stop-at-script, without --rewrite-to-fit.", opts.json);
  }
  const approvalExpiry = scriptApprovalExpiresAt(resume?.scriptApproval);
  const deadApproval = approvalExpiry !== undefined && approvalExpiry <= deps.now();
  if (resume && deadApproval && (!opts.stopAtScript || opts.rewriteToFit)) {
    return adminOnlyResult(`This saved script approval is expired or predates member-bound receipts. ${SCRIPT_APPROVAL_RENEWAL} Nothing has started.`, opts.json);
  }
  if (resume && opts.productId !== undefined && opts.productId !== resume.productId) {
    return {
      code: 1,
      lines: ["The selected product differs from the saved script's approved product. Write and explicitly approve a fresh script for that product with --stop-at-script --json, without --resume-script. Nothing has started."],
    };
  }
  const hasIntentInputs = opts.inputMode !== undefined || opts.structure !== undefined || opts.reference !== undefined
    || opts.subject !== undefined || opts.adaptationIntent !== undefined || opts.describe === true || opts.keepOriginal === true
    || opts.templateBriefInput !== undefined || opts.songControlsInput !== undefined || opts.mechanismPlanInput !== undefined;
  const hasPreparationConsent = opts.quotePreparation === true || opts.authorizePreparationFile !== undefined;
  if (resume && resume.templateIntent === undefined && hasIntentInputs) {
    return adminOnlyResult(
      "This saved review has no V2 original-input context. Start a fresh --describe or --adapt review using the original source file, without --resume-script. Nothing has started.",
      opts.json,
    );
  }
  const templateIntent: TemplateIntent | undefined = resume?.templateIntent || hasIntentInputs
    ? {
        mode: opts.inputMode === "automatic" ? "auto" : opts.inputMode ?? resume?.templateIntent?.mode ?? "auto",
        ...(opts.structure !== undefined || resume?.templateIntent?.structureKey !== undefined
          ? { structureKey: opts.structure ?? resume?.templateIntent?.structureKey } : {}),
        ...(opts.reference !== undefined || resume?.templateIntent?.referenceKey !== undefined
          ? { referenceKey: opts.reference ?? resume?.templateIntent?.referenceKey } : {}),
        input: {
          ...(resume?.templateIntent?.input ?? {
            kind: opts.adaptationIntent !== undefined ? "adapt" as const : "brief" as const,
            originalText: script,
            ...(opts.adaptationIntent !== undefined ? { adaptationIntent: opts.adaptationIntent } : {}),
          }),
          ...(opts.subject !== undefined ? { subject: opts.subject } : {}),
        },
      }
    : undefined;
  // Input assistance is never an execution switch. Every new V2 write stops for
  // exact-text review; continuing a saved response still keeps storyboard review.
  let stopAtScript = opts.stopAtScript === true || opts.keepOriginal === true
    || (templateIntent !== undefined && (resume === undefined || opts.rewriteToFit === true));
  if (templateIntent && opts.rewriteToFit && resume === undefined) {
    return adminOnlyResult("A V2 rewrite needs a previously reviewed --resume-script response. For an initial adaptation, use --adapt <intent>; write and review before rewriting. Nothing has started.", opts.json);
  }
  if (opts.keepOriginal && script !== templateIntent?.input.originalText) {
    return adminOnlyResult("--keep-original requires --script to contain the exact original text, not an edited result. Nothing has started.", opts.json);
  }
  if (templateIntent && opts.reviewStoryboard !== true) {
    return adminOnlyResult("V2 template inputs require storyboard review; do not combine them with --one-shot. Nothing has started.", opts.json);
  }
  if (templateIntent && resume === undefined && !opts.describe && opts.adaptationIntent === undefined) {
    return adminOnlyResult(
      "Choose an explicit initial V2 script path: --describe to write from a brief, --adapt <intent> to adapt copy, or --adapt <intent> --keep-original for guarded unchanged review. Input mode alone never rewrites text. No paid preparation was requested.",
      opts.json,
    );
  }
  const music = opts.music ?? (templateIntent ? resume?.music : undefined);
  const shots = templateIntent && (resume?.shots || opts.shots)
    ? { ...resume?.shots, ...opts.shots }
    : opts.shots;
  let songControls = templateIntent ? resume?.songControls : undefined;
  let mechanismPlan = templateIntent ? resume?.mechanismPlan : undefined;
  try {
    if (opts.songControlsInput !== undefined) songControls = withoutBlankTemplatePins(scriptJsonObjectInput(opts.songControlsInput, deps));
    if (opts.mechanismPlanInput !== undefined) mechanismPlan = scriptJsonObjectInput(opts.mechanismPlanInput, deps);
  } catch (error) {
    return adminOnlyResult(`Can't read template sound/story controls: ${error instanceof Error ? error.message : String(error)}`, opts.json);
  }
  let suppliedBrief: ScriptTemplateBrief | undefined;
  if (opts.templateBriefInput !== undefined) {
    try {
      const raw = opts.templateBriefInput.trim();
      const parsed = scriptTemplateBriefOf(JSON.parse(raw.startsWith("@") ? deps.readFile(raw.slice(1)) : raw));
      if (parsed === null) throw new Error("expected { cards?: { layer: card }, settings?: { name: primitive } }");
      suppliedBrief = parsed;
    } catch (error) {
      return adminOnlyResult(`Can't read --template-brief: ${error instanceof Error ? error.message : String(error)}`, opts.json);
    }
  }
  let elements = resume?.elements;
  let selectedVoices = resume?.voices;
  try {
    if (opts.elementsInput !== undefined) {
      let text = opts.elementsInput.trim();
      if (text.startsWith("@")) text = deps.readFile(text.slice(1));
      const parsed = scriptElementsOf(JSON.parse(text));
      if (parsed === null) throw new Error("--elements must be an array of { handle, elementId } with nonempty strings.");
      elements = parsed;
    }
    if (opts.voicesInput !== undefined) {
      const parsed = scriptVoicesOf(parseVoicesFlag([{ flag: "voices", value: opts.voicesInput }], deps.readFile));
      if (parsed === null) throw new Error("--voices must map script speaker names to a nonempty voice ID without spaces, { voiceId, label? }, or null.");
      selectedVoices = parsed;
    }
  } catch (error) {
    return { code: 1, lines: [`Can't read template selections: ${error instanceof Error ? error.message : String(error)}`] };
  }
  if (resume && !opts.stopAtScript && !sameScriptSelections(resume, { elements, voices: selectedVoices })) {
    return {
      code: 1,
      lines: ["The selected references or voices differ from the saved script's approved selections. Keep your original description and edited script files. Use --stop-at-script --json with --resume-script to explicitly check and approve the edited script with these selections, then resume the returned approval response to start. Nothing has started."],
    };
  }
  // The server reads the record and judges it against the kind; here it only has to be JSON.
  let sourceRecord: unknown = templateIntent ? resume?.sourceRecord : undefined;
  if (opts.sourceRecordFile) {
    try {
      sourceRecord = JSON.parse(deps.readFile(opts.sourceRecordFile));
    } catch (e) {
      return {
        code: 1,
        lines: [
          `Can't read the source record "${opts.sourceRecordFile}" as JSON: ${e instanceof Error ? e.message : String(e)}`,
        ],
      };
    }
  }
  let adaptationPlan: unknown = templateIntent ? resume?.adaptationPlan : undefined;
  if (opts.adaptationPlanFile) {
    try {
      adaptationPlan = opts.adaptationPlanFile === "original"
        ? { kind: "original", reason: "Member explicitly selected an original brief." }
        : JSON.parse(deps.readFile(opts.adaptationPlanFile));
    } catch (error) {
      return { code: 1, lines: [`Can't read semantic adaptation JSON: ${String(error)}`] };
    }
  }

  let templateStart = resume !== undefined || opts.requestedSeconds !== undefined
    || opts.picturesPerScene !== undefined || opts.productId !== undefined
    || opts.elementsInput !== undefined || opts.voicesInput !== undefined || templateIntent !== undefined || hasPreparationConsent;
  const templateMenuPath = `${SCRIPT_RUNS_PATH}?door=template`;
  let templateDefaultStyle: string | undefined;
  // Ordinary known conceits retain the existing single optional discovery read.
  // Template inputs require an authorized menu before a writer or launch can spend.
  const listed = await deps.get(templateStart ? templateMenuPath : SCRIPT_RUNS_PATH).catch(() => null);
  if (templateStart && !listed?.ok) {
    return listed
      ? errorResult(listed, opts.json)
      : adminOnlyResult("Template preflight could not be read. Nothing has started.", opts.json);
  }
  if (listed?.ok) {
    let options = scriptRunOptionsOf(listed.data, templateStart ? "template" : "script");
    if (!options) {
      return adminOnlyResult(
        templateStart
          ? "This server did not publish a readable template menu. Nothing has started."
          : "The server's list of kinds and looks could not be read.",
        opts.json,
      );
    }
    if (!templateStart && !options.conceits.some((row) => row.key === opts.conceit)) {
      const templates = await deps.get(templateMenuPath).catch(() => null);
      const offered = templates?.ok ? scriptRunOptionsOf(templates.data, "template") : null;
      if (offered?.conceits.some((row) => row.key === opts.conceit)) {
        options = offered;
        templateStart = true;
      }
    }
    const problem = scriptRunPickProblem(options, opts.conceit, opts.style);
    if (opts.writerBrief && !options.conceits.some((row) => row.key === opts.conceit)) {
      const line = `${TEMPLATE_WRITER_BRIEF_USAGE} ${problem}`;
      return opts.json ? adminOnlyResult(line, true) : { code: 1, usage: true, lines: [line] };
    }
    if (problem) {
      return opts.json ? adminOnlyResult(problem, true) : { code: 1, lines: [problem], usage: true };
    }
    if (templateStart) {
      templateDefaultStyle = options.conceits.find((row) => row.key === opts.conceit)?.style?.slug;
    }
  }
  if (templateStart) {
    if (opts.reviewStoryboard !== true) {
      return adminOnlyResult("Template preparation requires storyboard review; do not combine it with --one-shot. Nothing has started.", opts.json);
    }
    if (opts.rewriteToFit && resume === undefined) {
      return adminOnlyResult("A template rewrite needs a previously reviewed --resume-script response. Review the initial script before quoting a rewrite. Nothing has started.", opts.json);
    }
    // A legacy verbatim template uses the same authority boundary without
    // manufacturing a V2 input intent or requesting description writing.
    stopAtScript ||= resume === undefined || opts.rewriteToFit === true;
  }

  let baseBrief: ScriptTemplateBrief | undefined = suppliedBrief === undefined ? resume?.templateBrief : {
    ...resume?.templateBrief,
    ...(suppliedBrief.cards !== undefined ? { cards: { ...resume?.templateBrief?.cards, ...suppliedBrief.cards } } : {}),
    ...(suppliedBrief.settings !== undefined ? { settings: { ...resume?.templateBrief?.settings, ...suppliedBrief.settings } } : {}),
  };
  if (templateIntent && baseBrief) {
    const cards = withoutBlankTemplatePins(baseBrief.cards);
    const settings = withoutBlankTemplatePins(baseBrief.settings);
    if (cards !== baseBrief.cards || settings !== baseBrief.settings) {
      baseBrief = { ...(cards !== undefined ? { cards } : {}), ...(settings !== undefined ? { settings } : {}) };
    }
  }
  const hasBriefOverrides = opts.requestedSeconds !== undefined || opts.picturesPerScene !== undefined;
  let templateBrief: ScriptResume["templateBrief"] = hasBriefOverrides
    ? {
        ...baseBrief,
        settings: {
          ...baseBrief?.settings,
          ...(opts.requestedSeconds !== undefined ? { planningSeconds: opts.requestedSeconds } : {}),
          ...(opts.picturesPerScene !== undefined ? { sceneFrameCandidates: opts.picturesPerScene } : {}),
        },
      }
    : baseBrief;
  // Keep writer and launch looks aligned without inventing a brief override for
  // an authenticated default: locked formats reject even a same-value style card.
  // A supplied or saved style pin remains explicit and subject to server locks.
  if (templateIntent && (opts.style !== templateDefaultStyle || templateBrief?.cards?.style !== undefined)) {
    templateBrief = { ...templateBrief, cards: { ...templateBrief?.cards, style: opts.style } };
  } else if (templateDefaultStyle !== undefined
    && (opts.style !== templateDefaultStyle || templateBrief?.cards?.style !== undefined)) {
    const cards = { ...templateBrief?.cards };
    delete cards.style;
    if (opts.style !== templateDefaultStyle) cards.style = opts.style;
    templateBrief = {
      ...(Object.keys(cards).length > 0 ? { cards } : {}),
      ...(templateBrief?.settings !== undefined ? { settings: templateBrief.settings } : {}),
    };
    if (Object.keys(templateBrief).length === 0) templateBrief = undefined;
  }
  const productId = opts.productId ?? resume?.productId;
  const videoModel = opts.videoModel ?? resume?.videoModel;
  const voices = {
    voiceMode: opts.voiceMode ?? resume?.voiceMode,
    voicePath: opts.voicePath ?? resume?.voicePath,
  };
  const direction = opts.direction ?? (templateIntent ? resume?.direction : undefined);
  if (resume?.templateIntent && !stopAtScript && (
    script !== resume.reviewedScript
    || !sameJsonValue(templateIntent, resume.templateIntent)
    || !sameTemplateBrief(templateBrief, resume.templateBrief)
    || videoModel !== resume.videoModel || voices.voiceMode !== resume.voiceMode || voices.voicePath !== resume.voicePath
    || direction !== resume.direction
    || music !== resume.music || !sameJsonValue(shots, resume.shots)
    || (!(opts.quotePreparation || opts.authorizePreparationFile)
      && (!sameJsonValue(songControls, resume.songControls) || !sameJsonValue(mechanismPlan, resume.mechanismPlan)))
    || !sameJsonValue(sourceRecord, resume.sourceRecord)
    || !sameJsonValue(adaptationPlan, resume.adaptationPlan)
  )) {
    return adminOnlyResult(
      "The script or template context changed after review. Keep the original source and edited script. Resume with --stop-at-script --json, review the exact returned text and context, then resume that new response without --stop-at-script. Nothing has started.",
      opts.json,
    );
  }

  const selections = {
    ...(elements?.length ? { elements } : {}),
    ...(selectedVoices && Object.keys(selectedVoices).length ? { voices: selectedVoices } : {}),
  };
  const body: Record<string, unknown> = {
    script,
    conceit: opts.conceit,
    style: opts.style,
    ...(direction ? { direction } : {}),
    ...(voices.voicePath !== undefined ? { voicePath: voices.voicePath } : {}),
    ...(videoModel !== undefined ? { videoModel } : {}),
    ...(voices.voiceMode !== undefined ? { voiceMode: voices.voiceMode } : {}),
    // #2247: a paste-a-script run has no bed unless it is asked for, so "off"
    // and "nobody said" are the same request. Only "on" has anything to send.
    ...(templateIntent ? (music !== undefined ? { music } : {}) : music === true ? { music: true } : {}),
    ...(opts.reviewStoryboard ? { reviewStoryboard: true } : {}),
    ...(opts.yes ? { yes: true } : {}),
    ...(opts.maxUsd !== undefined ? { maxUsd: opts.maxUsd } : {}),
    ...(opts.director ? { director: true } : {}),
    ...(opts.broll ? { broll: true } : {}),
    ...(shots ? { shots } : {}),
    ...(templateIntent && songControls !== undefined ? { songControls } : {}),
    ...(templateIntent && mechanismPlan !== undefined ? { mechanismPlan } : {}),
    ...(stopAtScript ? { stopAtScript: true } : {}),
    ...(opts.rewriteToFit ? { rewriteToFit: true } : {}),
    ...(sourceRecord !== undefined ? { sourceRecord } : {}),
    ...(adaptationPlan !== undefined ? { adaptationPlan } : {}),
    ...(resume ? { approvedSource: resume.approvedSource, scriptApproval: resume.scriptApproval } : {}),
    ...(templateIntent !== undefined ? { templateIntent } : {}),
    ...(templateIntent !== undefined && resume === undefined && !opts.keepOriginal
      && (opts.describe || opts.adaptationIntent !== undefined) ? { describe: true } : {}),
    ...(templateStart && templateBrief !== undefined ? { templateBrief } : {}),
    ...(templateStart && productId !== undefined ? { productId } : {}),
    ...selections,
  };
  let intentResolution: Record<string, unknown> | undefined;
  if (templateIntent) {
    const resolution = await templateResolutionFlow(
      opts.conceit, templateIntent, templateBrief, { ...voices, videoModel, json: opts.json, songControls }, deps,
    );
    if (resolution.kind === "result") return resolution.result;
    intentResolution = resolution.value;
  }
  if (templateStart) {
    const preparation = await preparationFlow(
      stopAtScript ? "script" : "storyboard", preparationInputOf(body, stopAtScript ? "script" : "storyboard"), opts, deps, intentResolution,
      resume?.templateIntent && !stopAtScript ? resume : undefined,
    );
    if (preparation.kind === "result") return preparation.result;
    body.preparationAuthorization = preparation.authorization;
    songControls = isRecord(preparation.canonicalInput.songControls) ? preparation.canonicalInput.songControls : undefined;
    mechanismPlan = isRecord(preparation.canonicalInput.mechanismPlan) ? preparation.canonicalInput.mechanismPlan : undefined;
    if (songControls === undefined) delete body.songControls;
    else body.songControls = songControls;
    if (mechanismPlan === undefined) delete body.mechanismPlan;
    else body.mechanismPlan = mechanismPlan;
  }
  const res = await deps.post(SCRIPT_RUNS_PATH, body);
  if (!res.ok) {
    if (resume && scriptApprovalNeedsReview(videoApiError(res))) return adminOnlyResult(`${videoApiError(res)} ${SCRIPT_APPROVAL_RENEWAL}`, opts.json);
    return scriptNeedsCallerResult(res, opts.json) ?? scriptStartRefused(res, opts.json);
  }
  if (isRecord(res.data) && res.data.stoppedAtScript === true) {
    // A server-issued continuation survives even when optional menu discovery failed.
    return stoppedAtScriptResult(
      res.data, opts.json, templateStart || scriptResumeOf(res.data) !== null, voices, selections, templateIntent,
      { templateBrief, productId, videoModel, direction, music, shots, songControls, mechanismPlan, sourceRecord, adaptationPlan },
      intentResolution,
    );
  }
  if (templateStart && stopAtScript) {
    return adminOnlyResult(
      "The server did not return the requested script-review stop. Do not retry automatically; inspect the response/server run before continuing.",
      opts.json,
    );
  }
  const customerStart = customerAnswer<CustomerStart>(res.data);
  if (customerStart) return customerStartedResult(customerStart, opts, deps);
  const started = res.data as {
    runId?: string;
    url?: string;
    card?: unknown;
    videoChoice?: unknown;
    tidied?: unknown;
    written?: unknown;
    rewritten?: unknown;
    copyNotes?: unknown;
  };
  if (!started.runId) {
    return { code: 1, lines: ["The server started the ad but did not say which run it is."] };
  }
  const runId = started.runId;
  // COP-319 review: the server's page, on the dashboard this CLI talks to.
  const url = typeof started.url === "string" ? onOwnDashboard(started.url, deps.dashboardUrl) : "";
  const card = isResolvedCard(started.card) ? started.card : null;
  const video = startedVideoChoice(started.videoChoice);
  const tidied = started.tidied === undefined ? null : scriptTidiedOf(started.tidied);
  const written = writtenOf(started.written);
  const rewritten = writtenOf(started.rewritten);
  const facts = {
    card,
    ...(video ? { videoChoice: video } : {}),
    ...(tidied ? { tidied } : {}),
    ...(written !== null ? { written } : {}),
    ...(rewritten !== null ? { rewritten } : {}),
    ...(Array.isArray(started.copyNotes) ? { copyNotes: started.copyNotes } : {}),
  };
  const head = [
    ...scriptTidiedHead(tidied),
    ...scriptCopyNotes(started),
    ...scriptWrittenHead(written, true),
    ...scriptRewrittenHead(rewritten, true),
  ];

  if (!opts.wait) {
    return {
      code: 0,
      lines: opts.json
        ? [JSON.stringify({ runId, url, ...facts })]
        : [
            ...head,
            ...scriptStartedLines(runId, url, card, video, opts.director === true),
            "",
            ...(opts.reviewStoryboard
              ? ["Wait for the storyboard here instead: exodus video start … --wait"]
              : [
                  "The app approves the storyboard itself if its checks pass. It only stops for you if they find a problem.",
                  "Wait here until it needs you:        exodus video start … --wait",
                ]),
            `Or check in whenever:                exodus video status ${runId}`,
          ],
    };
  }

  const waited = await startedThenWait(
    runId,
    [...head, ...scriptStartedLines(runId, url, card, video, opts.director === true)],
    { ...opts, url },
    deps,
  );
  return opts.json ? waitJsonWith(waited, facts) : waited;
}

async function customerStartedResult(
  started: CustomerStart & { copyNotes?: unknown },
  opts: ScriptStartOptions,
  deps: VideoDeps,
): Promise<FlowResult> {
  // COP-319 review: the video's own page on the dashboard this CLI talks to, not the server's host.
  const { runId } = started;
  const dashboardUrl = customerRunPage(deps.dashboardUrl, runId);
  const tidied = started.tidied === undefined ? null : scriptTidiedOf(started.tidied);
  const written = writtenOf(started.written);
  const rewritten = writtenOf(started.rewritten);
  const head = [
    ...scriptTidiedHead(tidied),
    ...scriptCopyNotes(started),
    ...scriptWrittenHead(written, true),
    ...scriptRewrittenHead(rewritten, true),
    `Started video ${runId}`,
    `Watch it: ${dashboardUrl}`,
  ];
  if (opts.wait) {
    const waited = await startedThenWait(runId, head, { ...opts, url: dashboardUrl }, deps);
    const facts = {
      ...(tidied ? { tidied } : {}),
      ...(written !== null ? { written } : {}),
      ...(rewritten !== null ? { rewritten } : {}),
      ...(Array.isArray(started.copyNotes) ? { copyNotes: started.copyNotes } : {}),
    };
    return opts.json && (tidied || written !== null || rewritten !== null || Array.isArray(started.copyNotes)) ? waitJsonWith(waited, facts) : waited;
  }
  if (opts.json) return { code: 0, lines: [JSON.stringify(started)] };
  return {
    code: 0,
    lines: [
      ...head,
      "",
      opts.reviewStoryboard
        ? "It stops at the storyboard for you to approve."
        : "The app approves the storyboard itself if its checks pass. It only stops for you if they find a problem.",
      `Check in whenever: exodus video status ${runId}`,
    ],
  };
}

const POLL_INTERVAL_MS = 5000;
const MAX_POLLS = 720;
/** COP-319 review: reads in a row that throw or answer 5xx or 429 before a wait stops; each waits the poll's pause. */
const WAIT_MAX_MISSES = 3;
/** The exit code of a wait the server stopped answering: the run goes on, so it is not a failed run's 1. */
export const WAIT_LOST_CODE = 2;

export async function waitFlow(
  runId: string,
  opts: {
    json: boolean;
    url?: string;
    intervalMs?: number;
    maxPolls?: number;
    onProgressLine?: (line: string) => void;
  },
  deps: VideoDeps,
): Promise<FlowResult> {
  const interval = opts.intervalMs ?? POLL_INTERVAL_MS;
  const maxPolls = opts.maxPolls ?? MAX_POLLS;
  const lines: string[] = [];
  let lastProgress: string | null = null;
  // #4761: the scenes waiting on the member last said, apart from the stage line so neither repeats the other.
  let shownWaiting = "";
  let redoSeen = false;
  const say = (line: string): void => {
    if (opts.json) return;
    if (opts.onProgressLine) opts.onProgressLine(line);
    else lines.push(line);
  };
  const progress = (line: string): void => {
    if (line === lastProgress) return;
    lastProgress = line;
    say(line);
  };

  let misses = 0;
  for (let poll = 0; poll < maxPolls; poll++) {
    // One pause before every read but the first, a read tried again after a miss included.
    if (poll > 0 || misses > 0) await deps.sleep(interval);
    // COP-319 review: a dropped connection, a server error or a rate limit says nothing of the run, which goes on.
    const res = await deps.get(`${RUN_PATH}?runId=${encodeURIComponent(runId)}`).catch(() => null);
    if (res === null || res.status >= 500 || res.status === 429) {
      if (++misses < WAIT_MAX_MISSES) {
        poll -= 1;
        continue;
      }
      const lost = `The server did not answer three times in a row, so the wait stopped. The run goes on; look again with: exodus video wait ${runId}`;
      return {
        code: WAIT_LOST_CODE,
        lines: opts.json ? [JSON.stringify({ runId, stop: { at: "running" }, lost: true })] : [...lines, lost],
      };
    }
    misses = 0;
    if (!res.ok) {
      const failed = errorResult(res, opts.json);
      return { code: failed.code, lines: opts.json ? failed.lines : [...lines, ...failed.lines] };
    }
    const customer = customerAnswer<CustomerRun>(res.data);
    if (customer) {
      const page = customerRunPage(deps.dashboardUrl, runId);
      // Landing review: the stop at the estimate keeps the run's working stage ("filming"), so it is asked first, or a
      // wait would read on for its hour while the run waits for the member's answer.
      if (customer.spendAsk) {
        // #4761: a scene already waiting on the member is said beside the question, as status says it.
        // Not again when this wait already said the same list while the scenes filmed.
        const listed = customerCutHeld(customer) ? customerStageLines(customer, page) : waitingSceneLines(customer, page);
        const waiting = !customerCutHeld(customer) && listed.join("\n") === shownWaiting ? [] : listed;
        return {
          code: 0,
          lines: opts.json
            ? [JSON.stringify(customer)]
            : [...lines, ...waiting, ...spendAskLines(customer, runId), `Watch it on the dashboard: ${page}`],
        };
      }
      if (customerStageIsWorking(customer.stage) && !customer.templateApproval?.audition) {
        progress(customerStageLines(customer, page)[0]);
        // #4761: a scene waiting on the member while others film is said once, and again when the list changes.
        const waiting = waitingSceneLines(customer, page);
        if (waiting.join("\n") !== shownWaiting) {
          shownWaiting = waiting.join("\n");
          waiting.forEach(say);
        }
        continue;
      }
      return {
        code: customer.stage === "failed" && !customerCutHeld(customer) ? 1 : 0,
        lines: opts.json
          ? [JSON.stringify(customer)]
          : [...lines, ...customerStageLines(customer, page), `Watch it on the dashboard: ${page}`],
      };
    }
    const run = asVideoRun(res.data);
    const stop = classifyRun(run);
    // Landing review: the stop at the estimate is a park ("spend") that waits for the member's answer, which a plain
    // "waiting on someone" did not name.
    if (run.spendAsk) {
      return {
        code: 0,
        lines: opts.json
          ? [JSON.stringify({ runId, stop, spendAsk: run.spendAsk, status: run.status, url: opts.url })]
          : [...lines, ...spendAskLines(run, runId), `Open it: ${reviewUrl(deps.dashboardUrl, run)}`],
      };
    }
    if (stop.at === "running") {
      progress(
        stop.autoRedoScenes?.length
          ? autoRedoLine(stop.autoRedoScenes, stop.autoRedoReasons)
          : `Working: ${stageWord(stop.stage)}…`,
      );
      continue;
    }
    let items: NodeItem[] | null = null;
    // COP-351: the picture of the place a One-take board drew before its stop is on the board's row.
    if (stop.at === "storyboard-gate" && stop.noPictureBeforeApproval) {
      const itemsRes = await deps.get(`${ITEMS_PATH}?runId=${encodeURIComponent(runId)}`).catch(() => null);
      items = itemsRes?.ok ? ((itemsRes.data as { items?: NodeItem[] }).items ?? []) : null;
    }
    // Stop 4: the pilot's word check is on its scene row.
    if (stop.at === "pilot") {
      const itemsRes = await deps.get(`${ITEMS_PATH}?runId=${encodeURIComponent(runId)}`);
      items = itemsRes.ok ? ((itemsRes.data as { items?: NodeItem[] }).items ?? []) : null;
    }
    if (stop.at === "final-watch") {
      const itemsRes = await deps.get(`${ITEMS_PATH}?runId=${encodeURIComponent(runId)}`);
      items = itemsRes.ok ? ((itemsRes.data as { items?: NodeItem[] }).items ?? []) : null;
      // #2608: a redo someone asked for leaves the run parked at the final
      // watch, so only the scene rows show its clip is still being made. A
      // failed read mid-redo proves nothing finished, so it keeps waiting too.
      if (items === null && redoSeen) continue;
      const redoing = items ? scenesBeingRedone(run, items) : [];
      redoSeen = redoing.length > 0;
      if (redoSeen) {
        progress(`Working: redoing scene${redoing.length === 1 ? "" : "s"} ${redoing.join(", ")}…`);
        continue;
      }
    }
    const resolved = resolveStop(stop, items ? hasAttachedCut(items) : null, items);
    // COP-312: the app is making the cut, so the run is still working, as a beta tester's wait reads its "editing".
    if (appIsCutting(resolved)) {
      progress("Working: the app makes the cut…");
      continue;
    }
    if (opts.json) {
      return {
        code: stop.at === "failed" ? 1 : 0,
        lines: [JSON.stringify({ runId, stop: resolved, status: run.status, url: opts.url })],
      };
    }
    return {
      code: stop.at === "failed" ? 1 : 0,
      lines: [
        ...lines,
        ...stopLines(resolved, runId, reviewUrl(deps.dashboardUrl, run), customerRunPage(deps.dashboardUrl, runId)),
      ],
    };
  }

  const timeoutLine = `Still running after ${Math.round((maxPolls * interval) / 60000)} minutes. Check in with: exodus video status ${runId}`;
  return {
    code: 0,
    lines: opts.json ? [JSON.stringify({ runId, stop: { at: "running" }, timedOut: true })] : [...lines, timeoutLine],
  };
}

const ITEM_STATUS_WORD: Record<string, string> = {
  done: "done",
  failed: "failed",
  running: "working",
  idle: "waiting",
  skipped: "skipped",
  // #3913: a B-roll shot the app left out on purpose.
  rejected: "left out",
};

function itemWord(item: NodeItem | undefined): string {
  if (!item) return "—";
  // #1870: first, because nothing clears `flagged` when a redo dies. A flagged
  // clip whose redo stopped would otherwise still read "flagged", hiding the
  // one thing the member has to act on. The grid has one word per cell, so it
  // says the true one and the redo commands take the scene again.
  if (item.staleClaim === true) return "stopped";
  if (item.flagged === true) return "flagged";
  return ITEM_STATUS_WORD[item.status] ?? item.status;
}

/** COP-319: said under a delivered run's last line when the app made its cut. */
const APP_CUT_SIZE_LINE = "The app's cut is 1080x1920, whatever size the clips were filmed at.";

/**
 * #4618: the choice a held One-take take's words end on (scout ugc-one-take-steps.ts keptTail, with
 * video/lib/ugcOneTakeRedo.ts ONE_TAKE_HELD_CHOICE; a test reads both files). Once the take was kept, or the run
 * delivered its film, the choice is made and the keep it asks for is refused, so status says it was kept.
 */
const HELD_CHOICE_TAIL = "is kept for you to watch: keep it as it is, or start a new run to film it again.";
const KEPT_TAIL = "was kept as it is.";

function heldChoiceMade(text: string): string {
  return text.split(HELD_CHOICE_TAIL).join(KEPT_TAIL);
}

/**
 * COP-319: a step's note that says the ad is as it was meant to be, which status's words leave out. The voiceover's note
 * on an ad whose voices live in its scenes (a One-take run, an acted ad) says it has no narration track and is
 * unaffected: byte for byte convex/lib/workflow/legacyWarnings.ts MODULE_NO_NARRATION_WARNING (a test reads both files).
 */
const BY_DESIGN_WARNINGS: ReadonlySet<string> = new Set([
  "this ad has no narration track — its voices live in the scenes themselves, so there was nothing to voice over. Your ad is unaffected.",
]);

/**
 * The run says by its own status that it has no narration by design, with no kind named: its voiceover step finished
 * done and empty with that note, the one way that step settles on purpose with nothing (scout voiceover.ts, the silent
 * plan; convex workflows.ts EMPTY_ON_PURPOSE_PRODUCER_KINDS counts it as no slot at all).
 */
function byDesign(node: VideoRun["nodes"][number] | undefined): boolean {
  return (
    node !== undefined &&
    node.kind === "voiceover" &&
    node.status === "done" &&
    (node.outputs ?? []).length === 0 &&
    node.warning !== undefined &&
    BY_DESIGN_WARNINGS.has(node.warning)
  );
}

/**
 * #1903: a queued run that has ALREADY worked — an approved gate, a retry, or a
 * long step handing itself to a fresh worker. "Queued" alone reads like nothing
 * has happened yet, which is what made a hand-over look like a loss. Same rule
 * as the run page's queued sentence. COP-319: no "finished" in it, which a
 * member's status watch read as the end of the run.
 */
const CARRYING_ON_LINE =
  "Waiting for a worker to carry on. The run is still going: what it made so far is kept, and it picks up from there by itself.";

function carryingOn(run: VideoRun): boolean {
  return (
    run.status === "queued" &&
    run.nodes.some((n) => n.status !== "idle" && n.status !== "out-of-scope")
  );
}

/**
 * COP-312: a One-shot run (`storyboardAutoApprove`) with a cut, carrying on by itself: the cut's attach signed it off
 * (convex workflows.ts deliverAtFinalWatch "auto"), so it finishes with no approve. A One-shot run whose sign-off was
 * refused stays parked at its final watch and waits for a person, so it is not one.
 */
function cutDeliversItself(run: Pick<VideoRun, "storyboardAutoApprove">, stop: ResolvedStop): boolean {
  return run.storyboardAutoApprove === true && stop.at === "running";
}

export async function statusFlow(
  runId: string,
  json: boolean,
  deps: VideoDeps,
): Promise<FlowResult> {
  const runRes = await deps.get(`${RUN_PATH}?runId=${encodeURIComponent(runId)}`);
  if (!runRes.ok) return errorResult(runRes, json);
  const customer = customerAnswer<CustomerRun>(runRes.data);
  if (customer) {
    return {
      code: 0,
      lines: json ? [JSON.stringify(customer)] : customerStatusLines(customer, deps.dashboardUrl),
    };
  }
  const run = asVideoRun(runRes.data);

  const itemsRes = await deps.get(`${ITEMS_PATH}?runId=${encodeURIComponent(runId)}`);
  if (!itemsRes.ok) return errorResult(itemsRes, json);
  const items = (itemsRes.data as { items?: NodeItem[] }).items ?? [];

  // #1704: one fact, read once, driving the guidance block, the footer and the
  // `hasFinal` field alike — the three used to be able to contradict each other.
  const hasFinal = hasAttachedCut(items);
  const resolved = resolveStop(classifyRun(run), hasFinal, items);
  // #4589 landing review: a redo the app's cut waits on, which wait already reads from the same rows.
  const redoingScenes = resolved.at === "final-watch" ? scenesBeingRedone(run, items) : [];
  const stop: ResolvedStop = resolved.at === "final-watch" && redoingScenes.length > 0 ? { ...resolved, redoingScenes } : resolved;

  // #1902: what happened to a storyboard that failed. Read once, printed below
  // and reported in --json from the one node, so the screen and the machine
  // answer cannot describe different steps.
  const failedStoryboard = failedStoryboardNode(run);

  // This is the one surface that prints the record UNDER the stop, so it is the
  // one that can drop the raw error the record restates. `wait` keeps its error:
  // it prints no record, so there the error is the whole story. The `stop` the
  // --json object carries is untouched either way.
  const guidance = stopLines(
    stop.at === "failed" && errorEchoesReasons(stop.error, failedStoryboard?.planFailure)
      ? { ...stop, error: undefined }
      : stop,
    runId,
    reviewUrl(deps.dashboardUrl, run),
    customerRunPage(deps.dashboardUrl, runId),
  );

  const warnings = run.nodes
    .filter((n) => n.warning)
    .map((n) => ({ nodeId: n.nodeId, step: n.kind, warning: n.warning }));
  // #4618: a held take's choice is made once the run delivered its film, or once every take its words hold was kept.
  const delivered = stop.at === "finished" && !runStopped(run);
  const holdRows = items.filter((i) => i.itemKind === "clip" && i.findings?.some((f) => f.detail.includes(HELD_CHOICE_TAIL)));
  const choiceMade = (row: NodeItem | undefined) => delivered || row?.acceptedAsIs !== undefined;
  const everyHoldKept = delivered || (holdRows.length > 0 && holdRows.every((r) => r.acceptedAsIs !== undefined));
  // COP-319 review: the words leave out a step's by-design note; --json keeps every warning.
  const said = warnings
    .filter((w) => !byDesign(run.nodes.find((n) => n.nodeId === w.nodeId)))
    // P7 stage 4 fix (S1): the scene-frames step's sentence on a run filmed in calls, which the stop's lines say first.
    .filter((w) => !(w.warning === SONG_CALL_NO_SCENE_PICTURES && guidance.includes(SONG_CALL_NO_SCENE_PICTURES)))
    .map((w) => (everyHoldKept && w.warning ? { ...w, warning: heldChoiceMade(w.warning) } : w));

  if (json) {
    return {
      code: 0,
      // #1704: `guidance` is the very array the human render prints below, so a
      // machine reader and a person are told the next step by one derivation.
      lines: [
        JSON.stringify({
          runId,
          status: run.status,
          stop,
          items,
          hasFinal,
          warnings,
          guidance,
          // #2247: whether this run has a bed. Absent when the server said
          // nothing, under the same rule as the two fields below — an absence
          // is "this backend does not say", never "off".
          ...(run.musicBed === undefined ? {} : { musicBed: run.musicBed }),
          // #5059: the sheet's Music row and whether the app's cut holds it; absent when the server sent none.
          ...(run.sheetMusic ? { sheetMusic: run.sheetMusic } : {}),
          // Both fields stay ABSENT when the server sent none. An empty record
          // would read as "nothing happened", and an explicit
          // `hasRejectedDraft: false` would tell an unentitled caller there is
          // something here they may not see.
          ...(failedStoryboard?.planFailure ? { planFailure: failedStoryboard.planFailure } : {}),
          // #2133: which step the failure record belongs to — a run can hold
          // two storyboard steps, and the record must name its own.
          ...(failedStoryboard?.planFailure
            ? { storyboardNodeId: failedStoryboard.nodeId }
            : {}),
          ...(failedStoryboard?.hasRejectedDraft === true ? { hasRejectedDraft: true } : {}),
          ...(run.director ? { director: run.director } : {}),
          // COP-300: absent when the server sent none, as the fields above.
          ...(run.cutCheck?.length ? { cutCheck: run.cutCheck } : {}),
          // COP-393: the end card, absent when the lock asks for none, as the fields above.
          ...(run.endCard ? { endCard: run.endCard } : {}),
          ...(run.endCardAfter ? { endCardAfter: run.endCardAfter } : {}),
          // B-roll, inserts and overlays: absent when the server sent none, as the fields above.
          ...(run.cutawayLines ? { cutawayLines: run.cutawayLines } : {}),
        }),
      ],
    };
  }

  const revoicedByScene = new Set<number>();
  const voiceFirstByScene = new Set<number>();
  const voiceFirstBlockedByScene = new Map<number, string[]>();
  // #1848: a revoiced clip that also carries word times — those times were
  // measured on the take the cast voice replaced, and nothing re-measures them.
  const timedOnOriginalVoice = new Set<number>();
  for (const artifact of outputsOfNodeKind(run, "video")) {
    if (
      artifact.type === "video" &&
      artifact.voiceMode === "voice-first" &&
      typeof artifact.sceneIndex === "number"
    ) {
      voiceFirstByScene.add(artifact.sceneIndex);
    }
    if (
      artifact.type === "video" &&
      artifact.voiceFirstBlockedBy?.length &&
      typeof artifact.sceneIndex === "number"
    ) {
      voiceFirstBlockedByScene.set(artifact.sceneIndex, artifact.voiceFirstBlockedBy);
    }
    if (artifact.type === "video" && artifact.revoiced === true && typeof artifact.sceneIndex === "number") {
      revoicedByScene.add(artifact.sceneIndex);
      if ((artifact.words?.length ?? 0) > 0) timedOnOriginalVoice.add(artifact.sceneIndex);
    }
  }

  const byScene = new Map<number, { clip?: NodeItem; voiceover?: NodeItem; frame?: NodeItem }>();
  const sceneFrameNodeIds = new Set(
    run.nodes.filter((n) => n.kind === "scene-frames").map((n) => n.nodeId),
  );
  for (const item of items) {
    if (item.itemKind !== "clip" && item.itemKind !== "voiceover" && item.itemKind !== "frame") {
      continue;
    }
    // #3834: the frames node's redrawn plates sit in the helper band.
    if (!isPullSceneIndex(item.sceneIndex)) continue;
    if (item.itemKind === "frame" && !sceneFrameNodeIds.has(item.nodeId)) continue;
    const row = byScene.get(item.sceneIndex) ?? {};
    row[item.itemKind] = item;
    byScene.set(item.sceneIndex, row);
  }

  // #1687: a repair park's raw status is still "awaiting-approval", so the
  // headline read "Awaiting approval" over a run whose storyboard was dead.
  // The classification is the honest headline for that one case.
  const headline =
    stop.at === "failed" && stop.workerStopped
      ? `Ad run ${runId} — Stopped, its worker went quiet`
      : stop.at === "failed" && stop.repair
      ? `Ad run ${runId} — Stopped, a step failed`
      : `Ad run ${runId} — ${displayRunStatus(run.status)}`;
  const lines = [
    headline,
    ...(carryingOn(run) ? [CARRYING_ON_LINE] : []),
    ...guidance,
    // #1883: "Working" alone reads like a run going straight through, and a
    // healthy gated run was cancelled over exactly that.
    ...(stop.at === "running" && run.pauseAhead ? [pauseAheadLine(run.pauseAhead, { placeFirst: boardDrawsThePlaceFirst(run), endCard: run.endCardAsked === true })] : []),
    // COP-393: what became of the end card the lock asked for, once the video is cut.
    ...(run.endCardAfter ? [run.endCardAfter.line] : []),
    // B-roll, inserts and overlays: what became of each planned item, and what it cost.
    ...filmCutawayLines(run.cutawayLines),
    ...planFailureLines(failedStoryboard, runId),
    ...said.map((w) => `Heads-up (${w.step}): ${w.warning}`),
    ...(run.director ? ["", ...directorLines(run.director)] : []),
  ];

  if (byScene.size === 0) {
    lines.push("", "No scenes yet — this run hasn't made anything to look at.");
  } else {
    lines.push("", "Scene  Clip      Voice     Picture");
    let allFlippedSaid = false;
    for (const sceneIndex of [...byScene.keys()].sort((a, b) => a - b)) {
      const row = byScene.get(sceneIndex)!;
      lines.push(
        `${String(sceneIndex).padEnd(5)}  ${itemWord(row.clip).padEnd(8)}  ${itemWord(row.voiceover).padEnd(8)}  ${itemWord(row.frame)}`,
      );
      lines.push(...speechSummaryLines(row.clip?.speech).map(line => `       ${line}`));
      // #1855: a redo that fails its checks keeps the original take and leaves
      // the row reading "done", so the grid word alone cannot say whether the
      // member got a new take. The outcome goes first, above the findings that
      // explain it, and names the column it belongs to.
      if (row.clip?.lastRedo) {
        lines.push(`       clip: ${redoLine(row.clip.lastRedo)}`);
        const blocked = row.clip.lastRedo.voiceFirstBlockedBy;
        if (blocked?.length) {
          lines.push(`       clip: asked for voice first, but redone the usual way — ${cantSayNames(blocked)}`);
        }
        printDisplacedHistory(lines, row.clip.lastRedo);
      }
      // #1716: the take history hangs UNDER the redo outcome, so the two read
      // as one record of what this clip went through rather than as two
      // competing ones. Printed only where a reason is already being shown —
      // a flagged clip, or one somebody redid — so an ordinary run grows no
      // noise. A clip from before #1716 says so in as many words.
      if (row.clip?.lastRedo || row.clip?.flagged) {
        for (const line of renderQcTakeHistory(clipQcOf(row.clip))) {
          lines.push(`       ${line}`);
        }
      }
      if (row.voiceover?.lastRedo) {
        lines.push(`       voice: ${redoLine(row.voiceover.lastRedo)}`);
        printDisplacedHistory(lines, row.voiceover.lastRedo);
      }
      if (row.frame?.lastRedo) lines.push(`       picture: ${row.frame.lastRedo.label}`);
      for (const found of row.clip?.findings ?? []) {
        const finding = choiceMade(row.clip) ? { ...found, detail: heldChoiceMade(found.detail) } : found;
        if (finding.code === ONE_TAKE_LABEL_ALL_FLIPPED_CODE) {
          if (allFlippedSaid) continue;
          allFlippedSaid = true;
        }
        // #4817: a finding's own sentence, never its check's code name or level; --json keeps both.
        lines.push(`       ${finding.detail}`);
        // #1784: what the checker itself said, when it adds something.
        if (finding.judgeDetail) lines.push(`         checker said: ${finding.judgeDetail}`);
      }
      if (row.clip?.error) lines.push(`       ${withoutLinks(row.clip.error)}`);
      const usedIdea = row.clip?.artifact?.type === "video" ? row.clip.artifact.replannedIdea : undefined;
      if (usedIdea?.framePrompt) {
        lines.push(`       clip: made from a new idea instead of the approved one. It shows: ${withoutLookRider(usedIdea.framePrompt)}`);
      }
      // #1708: the cast voice applied, and what the picture check found.
      if (revoicedByScene.has(sceneIndex)) lines.push("       voice: cast voice applied");
      if (voiceFirstByScene.has(sceneIndex)) lines.push("       clip: redone voice first");
      const blockedBy = voiceFirstBlockedByScene.get(sceneIndex);
      if (blockedBy) {
        lines.push(`       clip: redone the usual way — ${cantSayNames(blockedBy)}`);
      }
      if (timedOnOriginalVoice.has(sceneIndex)) {
        lines.push("       word timings: measured on the original voice (close, not frame-exact)");
      }
      for (const finding of row.frame?.findings ?? []) {
        lines.push(`       picture: ${finding.detail}`);
      }
    }
    if (outputsOfNodeKind(run, "voiceover").some(isNarrationMaster)) {
      lines.push("Narration  master take");
    }
  }

  if (run.nodes.some((n) => n.kind === "storyboard" && n.status === "done")) {
    lines.push(...(await statusVoiceLines(runId, deps)));
  }

  const cost = runCostLine(run, items);
  lines.push(
    "",
    ...(cost ? [cost] : []),
    // #4582: the price shown before the start, and the stop at it.
    ...(run.estimateUsd !== undefined ? [`Estimate shown before the start: $${run.estimateUsd.toFixed(2)}`] : []),
    ...spendAskLines(run, runId),
    // #4589 landing review: a cancelled or failed run takes no upload and no approve, and was not delivered.
    runStopped(run)
      ? hasFinal ? "Final cut: on the run, which stopped before it was delivered." : "Final cut: none. This run stopped before one was made."
      : hasFinal && stop.at === "finished"
      ? "Final cut: approved and delivered."
      : hasFinal && cutDeliversItself(run, stop)
        ? "Final cut: made. This run delivers it by itself; look again in a minute."
        : hasFinal && appIsCutting(stop)
          ? "Final cut: the app makes it again now; look again in a minute."
          : hasFinal && stop.at === "final-watch" && stop.appCutOnRun
            ? `Final cut: made by the app. Approve it with: exodus video approve ${runId}`
            : hasFinal
              ? `Final cut: uploaded. Approve it with: exodus video approve ${runId}`
              : "Final cut: not uploaded yet.",
    // COP-319: the app cuts every film at 1080x1920 (first-cut.mjs WIDTH, HEIGHT), whatever the takes' size.
    ...(hasFinal && stop.at === "finished" && hasAppCut(items) ? [APP_CUT_SIZE_LINE] : []),
    // #5059: the sheet's Music row, under the cut it is laid in; no line on a run without one.
    // A bed on the run is music too, so a sheet with Music off says nothing there.
    ...(run.sheetMusic && !(run.musicBed === true && run.sheetMusic.row === "off")
      ? [sheetMusicLine(run.sheetMusic, { ownCut: hasFinal && !hasAppCut(items) })]
      : []),
    // COP-300: the cut's check against its own sound, under the cut it was made on.
    ...(run.cutCheck ?? []),
  );
  let finalSpeech: SpeechSummary | undefined;
  for (const item of items) if (item.itemKind === "final" && item.status === "done") finalSpeech = item.speech;
  if (hasFinal && finalSpeech) lines.push("Final speech:", ...speechSummaryLines(finalSpeech));
  return { code: 0, lines };
}

/**
 * COP-308: the finding the One-take video step writes on a take it filmed more than once (scout ugc-one-take-steps.ts;
 * convex/lib/video/customerRunView.ts ONE_TAKE_FILMED_AGAIN_CODE, which the run page reads).
 */
export const ONE_TAKE_FILMED_AGAIN_CODE = "one-take-filmed-again";

/** COP-308: what the run's own cost does not hold, said after it (runCostLine): it is paid on the swipe. */
export const COST_LEAVES_OUT = "Not in it: what was made before the run, such as a swipe's script and people.";

/**
 * COP-308: what the run has cost, in one line: the run's own cost as the server records it (`costUsd` on the run read:
 * its rows and every step's own spend, the text calls and the cut's sounds and listens among them), the same roll-up
 * the dashboard shows, so the CLI and the page give one number for one run. A run's rows alone leave out the step
 * spend (the first cut of this line summed them). No figure is not "nothing spent": with none recorded there is no
 * line (#1857). What was made before the run is paid on the swipe, and the run read carries no sign of a swipe, so
 * "such as" is said for every run.
 *
 * A scene filmed more than once is named only where the One-take video step says so: its clip carries the step's
 * "filmed again" finding and the step's own count of stored takes (`qc.attempts`). The row's `attempt` proves no
 * filming: every redo claim adds one to it, a voice-only redo, a redo that failed and kept its take, and an order the
 * video service failed included (review A).
 */
export function runCostLine(run: Pick<VideoRun, "costUsd" | "costScope" | "isTerminal">, items: readonly NodeItem[]): string | null {
  const total = run.costUsd;
  if (typeof total !== "number" || !Number.isFinite(total) || total <= 0) return null;
  const finished = run.costScope === undefined ? run.isTerminal === true : run.costScope === "final";
  const filmed = new Map<number, number>();
  for (const item of items) {
    if (item.itemKind !== "clip" || !isPullSceneIndex(item.sceneIndex)) continue;
    if (!(item.findings ?? []).some((f) => f.code === ONE_TAKE_FILMED_AGAIN_CODE)) continue;
    const times = item.artifact?.type === "video" ? item.artifact.qc?.attempts : undefined;
    if (typeof times === "number" && Number.isInteger(times)) filmed.set(item.sceneIndex, Math.max(filmed.get(item.sceneIndex) ?? 0, times));
  }
  const again = [...filmed.entries()]
    .filter(([, times]) => times > 1)
    .sort(([a], [b]) => a - b)
    .map(([scene, times]) => `scene ${scene} was filmed ${times} times`);
  return `${finished ? "Cost" : "Cost so far"}: $${total.toFixed(2)}${again.length > 0 ? ` (${again.join(", ")})` : ""}. ${COST_LEAVES_OUT}`;
}

/**
 * Local night fix F1: the finding a one-take take carries when it said other words in place of the script's (scout
 * ugc-one-take-steps.ts ONE_TAKE_HEARD_AS_CODE); its detail is one plain sentence for the member.
 */
export const ONE_TAKE_HEARD_AS_CODE = "one-take-words-heard-as";

/**
 * Local night fix F2(b): the findings of a one-take take's label check (scout ugc-one-take-label.ts
 * ONE_TAKE_LABEL_FLIPPED_CODE, ONE_TAKE_LABEL_UNSURE_CODE, and COP-282's ONE_TAKE_LABEL_HELD_CODE): a take flipped
 * because its label came out mirrored, a label the check could not read or that got no answer, and a take held unflipped
 * because a flip would mirror the room against the other takes, and (COP-307) a take flipped with every other take of its
 * film. Each detail is one plain sentence for the member.
 */
export const ONE_TAKE_LABEL_CODES = ["one-take-label-flipped", "one-take-label-unsure", "one-take-label-held", "one-take-label-flipped-all"] as const;

/**
 * COP-307: every take of the film was flipped together, as its label read backwards in all of them. Every take carries
 * the same sentence; `video status` prints it once.
 */
const ONE_TAKE_LABEL_ALL_FLIPPED_CODE = "one-take-label-flipped-all";

/**
 * COP-299: the findings of a one-take take's second listen (scout ugc-one-take-listen.ts and video/lib/ugcOneTakeRedo.ts
 * ONE_TAKE_SAID_WRONG_CODE): a take held because two listens agree a word of the product was said wrong, and the warning
 * when the second listen could not settle it. Each detail is one plain sentence for the member.
 */
export const ONE_TAKE_SAID_WRONG_CODES = ["one-take-said-wrong", "one-take-second-listen-failed"] as const;


// The run page's Director panel words (director-panel.tsx), so the two agree.
const DIRECTOR_STATUS_WORDS: Record<NonNullable<RunDirector["status"]>, string> = {
  reviewing: "Watching this run",
  waiting: "Waiting for redos to finish",
  done: "Done: ready for your approval",
  stopped: "Stopped: see the last note",
};
const DIRECTOR_PHASE_WORDS: Record<RunDirector["log"][number]["phase"], string> = {
  storyboard: "Storyboard",
  "final-watch": "Final watch",
};
const DIRECTOR_LOG_LINES = 3;

/** #2675: the Director panel as `video status` prints it, newest notes last. */
export function directorLines(director: RunDirector): string[] {
  const switchWords =
    director.runSetting === null
      ? `following the brand's setting (${director.workspaceOn ? "on" : "off"})`
      : "switched for this ad";
  const log = director.log.slice(-DIRECTOR_LOG_LINES);
  return [
    `Director: ${director.on ? "on" : "off"}, ${switchWords}`,
    ...(director.on
      ? [`  ${DIRECTOR_STATUS_WORDS[director.status ?? "reviewing"]}`]
      : []),
    `  Redos: ${director.redosUsed} of ${director.redoCap}. Spent: $${director.spendUsd.toFixed(2)} of $${director.spendCapUsd.toFixed(2)}`,
    ...(log.length > 0
      ? [
          "  Latest notes:",
          ...log.map((entry) => `    ${DIRECTOR_PHASE_WORDS[entry.phase]}: ${entry.text}`),
        ]
      : []),
  ];
}

export type DirectorSwitch = boolean | null;

/** `on`, `off` or `follow` (the brand's own setting), or null for anything else. */
export function parseDirectorSwitch(word: string | undefined): { on: DirectorSwitch } | null {
  if (word === "on") return { on: true };
  if (word === "off") return { on: false };
  if (word === "follow") return { on: null };
  return null;
}

/** #2675: the run page's Director switch, from the CLI. */
export async function directorFlow(
  runId: string,
  on: DirectorSwitch,
  json: boolean,
  deps: VideoDeps,
): Promise<FlowResult> {
  const res = await deps.post(DIRECTOR_PATH, { runId, on });
  const behind = missingRouteLine(res, "exodus video director");
  if (behind) {
    return {
      code: 1,
      lines: json ? [JSON.stringify({ ok: false, status: 404, error: behind })] : [behind],
    };
  }
  if (!res.ok) return errorResult(res, json);
  if (json) return { code: 0, lines: [JSON.stringify({ runId, on })] };
  const said =
    on === null
      ? `The director on ad run ${runId} now follows the brand's own setting.`
      : `The director is ${on ? "on" : "off"} for ad run ${runId}.`;
  return {
    code: 0,
    lines: [
      said,
      ...(on === true
        ? ["If the ad is already waiting at the storyboard or the final watch, a review starts now."]
        : []),
      `See what it is doing: exodus video status ${runId}`,
    ],
  };
}

/**
 * #1902: the planner reply a failed storyboard step had turned down.
 *
 * It is printed and nothing else. It is never written into a pull manifest or
 * any other file, for the same reason the checker's own words are not
 * (`withoutJudgeFields`): a draft nobody accepted must not end up somewhere it
 * can be mistaken for the ad, or edited and handed back.
 */
export async function rejectedDraftFlow(
  runId: string,
  json: boolean,
  deps: VideoDeps,
): Promise<FlowResult> {
  const runRes = await deps.get(`${RUN_PATH}?runId=${encodeURIComponent(runId)}`);
  if (!runRes.ok) return errorResult(runRes, json);
  // #3251: the customer read has no steps, so it would always say nothing failed.
  if (customerAnswer<CustomerRun>(runRes.data)) {
    return adminOnlyResult("exodus video status --rejected-draft is for admins.", json);
  }
  const node = failedStoryboardNode(asVideoRun(runRes.data));
  if (!node) {
    const note = "The storyboard on this run didn't fail, so there is no rejected draft to read.";
    return {
      code: 0,
      lines: json ? [JSON.stringify({ runId, nodeId: null, draft: null })] : [note],
    };
  }

  const res = await deps.get(
    `${REJECTED_DRAFT_PATH}?runId=${encodeURIComponent(runId)}&nodeId=${encodeURIComponent(node.nodeId)}`,
  );
  // An older backend has never heard of the path and answers a plain 404. A
  // deployed route that will not show this caller a draft answers the semantic
  // shape instead, and falls through to the usual video wording.
  if (missingRouteLine(res, "exodus video status --rejected-draft")) {
    return {
      code: 1,
      lines: json
        ? [JSON.stringify({ ok: false, status: 404, error: REJECTED_DRAFT_NOT_ON_THIS_SERVER })]
        : [REJECTED_DRAFT_NOT_ON_THIS_SERVER],
    };
  }
  if (!res.ok) return errorResult(res, json);

  const draft = (res.data as { draft?: string | null }).draft ?? null;
  if (json) return { code: 0, lines: [JSON.stringify({ runId, nodeId: node.nodeId, draft })] };
  if (!draft) return { code: 0, lines: ["No rejected draft was kept for this attempt."] };
  return {
    code: 0,
    lines: [
      `REJECTED DRAFT — ad run ${runId}, step ${node.nodeId}`,
      "The system turned this draft down and threw it away. It is kept only as a record of what happened.",
      "Nothing in it is part of your ad. There is nothing here to act on or edit.",
      "",
      ...draft.split("\n"),
    ],
  };
}

interface GateSceneCard {
  sceneIndex: number;
  kind?: string;
  dialogue?: { speaker?: string; line?: string }[];
  voText?: string;
  durationSec?: number;
  frame?: { status?: string; imageUrl?: string; attempt?: number } | null;
}

interface GateCards {
  ready: boolean;
  title?: string;
  warnings?: string[];
  blocks?: Array<{ blockId: string; family?: string; pass?: boolean; warnings?: string[]; scenes?: GateSceneCard[] }>;
  looseScenes?: GateSceneCard[];
  runId?: string;
  paused?: boolean;
  /** Scene-frames node id when the pixel gate names it. */
  framesNodeId?: string | null;
  /** #3914: set on a B-roll run only. */
  broll?: true;
  /** COP-381: a One-take board's openings to pick from while it waits for its review, the first picked. */
  openings?: StoryboardOpening[];
  /** COP-381 landing review (#4995): the openings' code, sent back with a pick. */
  openingsDigest?: string;
  /** COP-381: once approved, the opening picked, by its number and name, when one was. */
  openingPicked?: { n: number; name: string };
  /** COP-393: the end card at the stop (VideoRun.endCard). Absent when the lock asks for none, and from older servers. */
  endCard?: StopEndCard;
  /** B-roll, inserts and overlays: the plan's list and its code while the board waits. Absent otherwise. */
  cutaways?: StopCutaways;
  /** In place of `cutaways`: the one sentence of a plan that cannot be read. */
  cutawaysUnread?: string;
  /** The check before pictures, on a kind that runs it. `open`: a block still holds the storyboard. */
  logicFindings?: {
    findings: Array<{ id: string; severity: string; kind: string; scenes: number[]; what: string }>;
    notes?: string[];
    open: boolean;
  };
}

export async function storyboardFlow(
  runId: string,
  json: boolean,
  deps: VideoDeps,
): Promise<FlowResult> {
  const res = await deps.get(`${STORYBOARD_PATH}?runId=${encodeURIComponent(runId)}`);
  if (!res.ok) return errorResult(res, json);
  const board = customerAnswer<CustomerStoryboard>(res.data);
  if (board) {
    if (json) return { code: 0, lines: [JSON.stringify(board)] };
    // P7 stage 4 fix (S6): on a run filmed in calls, whether status lists the calls' pictures yet: a second, non-fatal
    // read of the run answer (a refusal or a dropped connection says only that none is listed yet).
    const runRes = board.filmsCalls
      ? await deps.get(`${RUN_PATH}?runId=${encodeURIComponent(runId)}`).catch(() => null)
      : null;
    const songCalls = runRes?.ok === true ? customerAnswer<CustomerRun>(runRes.data)?.songCalls : undefined;
    return { code: 0, lines: customerStoryboardLines(board, customerRunPage(deps.dashboardUrl, board.runId), songCalls) };
  }
  const cards = res.data as GateCards;
  if (json) return { code: 0, lines: [JSON.stringify(cards)] };

  if (!cards.ready) {
    return {
      code: 0,
      lines: [
        "No storyboard yet — this run hasn't written one.",
        `Check where it is: exodus video status ${runId}`,
      ],
    };
  }

  const lines = [cards.title ? `Storyboard — ${cards.title}` : "Storyboard"];
  for (const warning of cards.warnings ?? []) lines.push(`Heads-up: ${warning}`);

  const blocks = cards.blocks ?? [];
  for (const block of blocks) {
    const label = block.family ? `${block.family} block` : `block ${block.blockId}`;
    lines.push("", block.pass === false ? `${label} — needs a look` : label);
    for (const warning of block.warnings ?? []) lines.push(`  Heads-up: ${warning}`);
    for (const scene of block.scenes ?? []) lines.push(...sceneCardLines(scene));
  }
  const loose = cards.looseScenes ?? [];
  if (loose.length > 0) {
    lines.push("", "Scenes outside any block");
    for (const scene of loose) lines.push(...sceneCardLines(scene));
  }
  // COP-381: take 1's openings to pick from, numbered, while the storyboard waits; past it, the one picked.
  lines.push(...openingLines(cards.openings, runId, cards.openingsDigest, false, cards.cutaways?.code));
  // B-roll, inserts and overlays: the plan's list and its code, which the approve below sends.
  if (cards.cutaways) lines.push("", ...cutawayLines(cards.cutaways, runId));
  else if (cards.cutawaysUnread) lines.push("", cards.cutawaysUnread);
  if (!cards.openings && cards.openingPicked) lines.push("", `Take 1 starts with opening ${cards.openingPicked.n}: ${cards.openingPicked.name}.`);
  // COP-393: the end card the board drew, as status prints it.
  const cardLines = endCardLines(cards.endCard, runId, customerRunPage(deps.dashboardUrl, runId), { check: true });
  if (cardLines.length > 0) lines.push("", ...cardLines);

  // #1845: the voices ride the storyboard stop, so a person sees who speaks with
  // what before approving instead of having to know about a second command. A
  // second, NON-FATAL read: an older backend, a 404 or an empty cast prints
  // nothing and the storyboard is unaffected.
  // The catch matters as much as the `ok` check: a dropped connection throws.
  const voiceRes = await deps
    .get(`${VOICES_PATH}?runId=${encodeURIComponent(runId)}`)
    .catch(() => null);
  if (voiceRes?.ok) {
    const sheet = (voiceRes.data ?? {}) as Partial<CastVoiceSheet>;
    const cast = Array.isArray(sheet.cast) ? sheet.cast : [];
    const canChange = sheet.canChange !== false;
    // A run whose voices are owned elsewhere (a Show) has nothing to act on, so
    // it stays quiet unless somebody already pinned a voice worth seeing.
    if (canChange || cast.some((row) => row.voice !== null)) {
      const summary = voiceSummaryLines(cast, Array.isArray(sheet.notices) ? sheet.notices : []);
      if (summary.length > 0) {
        lines.push("", ...summary);
        if (canChange) {
          lines.push(`set voices with: exodus video voices ${runId} --set <character>=<voice name or ID>`);
        }
      }
    }
  }

  // #1908: the cards say nothing about who owns the run, and `video flag` is a
  // Show-ad-only door. So a THIRD non-fatal read, for the one line it decides.
  // A refusal or a dropped connection costs the send-back line and nothing else.
  const runRes = await deps
    .get(`${RUN_PATH}?runId=${encodeURIComponent(runId)}`)
    .catch(() => null);
  const showAd = runRes?.ok === true && isShowAd(asVideoRun(runRes.data));
  const blockingMap = runRes?.ok === true && asVideoRun(runRes.data).blockingMap === true;
  // P7 stage 4: a sung run filmed in calls (its run answer's `songCalls`): no frame redo, its calls' pictures instead.
  const songCalls = runRes?.ok === true ? asVideoRun(runRes.data).songCalls : undefined;

  const logic = cards.logicFindings;
  if (logic) {
    lines.push("", "The check before pictures");
    if (logic.findings.length === 0) lines.push("  nothing found");
    for (const f of logic.findings) {
      const where = f.scenes.length ? ` (scene ${f.scenes.join(", ")})` : "";
      lines.push(`  ${f.id} ${f.severity}, ${f.kind}${where}: ${f.what}`);
    }
    for (const n of logic.notes ?? []) lines.push(`  note: ${n}`);
  }
  // Landing #5000 (COP-402): a sung run whose calls cannot be filmed is refused an approve, so none is offered.
  if (!songCallsProblem(songCalls)) {
    lines.push(
      "",
      logic?.open
        ? withItemsCode(`a block stops this storyboard. Fix it, or go on: exodus video approve ${runId} --accept-findings`, runId, cards.cutaways)
        : withItemsCode(`approve with: exodus video approve ${runId}`, runId, cards.cutaways),
    );
  }
  if (showAd) {
    lines.push(`send it back: exodus video flag ${runId} --note "what's wrong"`);
  }
  if (cards.framesNodeId && !songCalls) {
    lines.push(
      `redo one frame: exodus video retry-frame ${runId} --node ${cards.framesNodeId} --scene <n>`,
    );
  }
  if (cards.broll === true) {
    lines.push(`change the B-roll shots: exodus video broll ${runId}`);
  }
  if (blockingMap) lines.push(`see each room and where everyone stands: exodus video map ${runId}`);
  // COP-375: the pictures are seen on the run's page, the one `status` links; a run read that failed links the forwarder.
  const drawn = [...blocks.flatMap((block) => block.scenes ?? []), ...loose].some((scene) => Boolean(scene.frame?.imageUrl));
  if (drawn) {
    const workflowId = runRes?.ok === true ? asVideoRun(runRes.data).workflowId : undefined;
    lines.push(`See the pictures: ${reviewUrl(deps.dashboardUrl, { _id: runId, ...(workflowId ? { workflowId } : {}) })}`);
  }
  // COP-375: the calls' pictures by what they are, then the video's page, which draws them (run-song-stop.tsx); the
  // workflow page reviewUrl opens for an admin does not.
  if (songCalls) lines.push("", ...songCallStopLines(songCalls, customerRunPage(deps.dashboardUrl, runId)));
  return { code: 0, lines };
}

function sceneCardLines(scene: GateSceneCard): string[] {
  const head = [
    `  Scene ${scene.sceneIndex}`,
    scene.kind ? `(${scene.kind})` : "",
    typeof scene.durationSec === "number" ? `${scene.durationSec}s` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const lines = [head];
  for (const turn of scene.dialogue ?? []) {
    if (!turn.line) continue;
    lines.push(turn.speaker ? `    ${turn.speaker}: ${turn.line}` : `    ${turn.line}`);
  }
  if (!scene.dialogue?.length && scene.voText) lines.push(`    "${scene.voText}"`);
  // COP-375: whether the picture is drawn, never its address; the run's page shows it (storyboardFlow's last line).
  if (scene.frame?.imageUrl) lines.push("    picture: drawn");
  else if (scene.frame?.status) lines.push(`    picture: ${scene.frame.status}`);
  return lines;
}

interface PreparedQuoteView {
  sceneIndex: number;
  operation: "clip";
  requestSha256: string;
  refsSha256: string;
  model: string;
  mode: string;
  durationSec: number;
  voiceId?: string;
  quotedUsd: number;
}

/** Decode the public quote boundary and discard any unexpected private fields. */
function readPreparedQuotes(data: unknown): PreparedQuoteView[] | null {
  if (!data || typeof data !== "object" || !("prepared" in data) || !Array.isArray(data.prepared)) return null;
  const result: PreparedQuoteView[] = [];
  const seen = new Set<number>();
  for (const q of data.prepared) {
    if (!q || typeof q !== "object" ||
      !Number.isInteger(q.sceneIndex) || q.sceneIndex < 0 || seen.has(q.sceneIndex) ||
      q.operation !== "clip" ||
      typeof q.requestSha256 !== "string" || !/^[0-9a-f]{64}$/.test(q.requestSha256) ||
      typeof q.refsSha256 !== "string" || !/^[0-9a-f]{64}$/.test(q.refsSha256) ||
      typeof q.model !== "string" || typeof q.mode !== "string" ||
      typeof q.durationSec !== "number" || !Number.isFinite(q.durationSec) || q.durationSec <= 0 ||
      typeof q.quotedUsd !== "number" || !Number.isFinite(q.quotedUsd) || q.quotedUsd < 0 ||
      (q.voiceId !== undefined && typeof q.voiceId !== "string")) return null;
    seen.add(q.sceneIndex);
    result.push({
      sceneIndex: q.sceneIndex, requestSha256: q.requestSha256, refsSha256: q.refsSha256,
      operation: q.operation,
      model: q.model, mode: q.mode, durationSec: q.durationSec, quotedUsd: q.quotedUsd,
      ...(q.voiceId !== undefined ? { voiceId: q.voiceId } : {}),
    });
  }
  return result;
}

function quoteReviewHash(prepared: PreparedQuoteView[]): string {
  return createHash("sha256").update(JSON.stringify([...prepared].sort((a, b) => a.sceneIndex - b.sceneIndex || a.operation.localeCompare(b.operation)))).digest("hex");
}

export async function quoteFlow(runId: string, json: boolean, deps: VideoDeps, privateExport = false): Promise<FlowResult> {
  const res = await deps.get(`${QUOTE_PATH}?runId=${encodeURIComponent(runId)}${privateExport ? "&private=1" : ""}`);
  if (!res.ok) return errorResult(res, json);
  const prepared = readPreparedQuotes(res.data);
  if (!prepared) return { code: 1, lines: ["The server did not return readable prepared request identities. Nothing was approved."] };
  if (prepared.length === 0) return { code: 1, lines: ["No final requests have been prepared yet. Nothing can be quoted or approved."] };
  const reviewSha256 = quoteReviewHash(prepared);
  const privateView = res.data && typeof res.data === "object" && "private" in res.data ? res.data.private : undefined;
  if (json) return { code: 0, lines: [JSON.stringify({ runId, prepared, reviewSha256, ...(privateView !== undefined ? { private: privateView } : {}) })] };
  return { code: 0, lines: [
    `EXACT REQUEST QUOTE — ${runId}`,
    ...prepared.flatMap((q) => [
      `  scene ${q.sceneIndex} ${q.operation}: ${q.model} / ${q.mode} / ${q.durationSec}s / $${q.quotedUsd.toFixed(4)}${q.voiceId ? ` / voice ${q.voiceId}` : ""}`,
      `    request sha256: ${q.requestSha256}`,
      `    references sha256: ${q.refsSha256}`,
    ]),
    `  total: $${prepared.reduce((sum, q) => sum + q.quotedUsd, 0).toFixed(4)}`,
    `Approve only these requests: exodus video approve ${runId} --request-quote ${reviewSha256}`,
    ...(privateExport ? [privateView === undefined
      ? "Private request review is not available for this caller or run."
      : `AUTHORIZED RAW REQUEST REVIEW: ${JSON.stringify(privateView)}`] : []),
  ] };
}

/**
 * COP-344: whether the run waits for its final approve: a Guided video waiting for its member's finish on the
 * customer tier (`awaitingSignOff`), else the final watch `status` names; with whether the run is from a template.
 * A read that fails, throws or answers something else is null, so the approve itself never waits on it.
 */
/**
 * #4761: under a refused approve on a beta tester's video, the scenes the video waits on, each with its finding and how
 * to answer it, read from the server's own list on the run (the held cut's, or the scenes waiting on the member). The
 * refusal names them; this adds what the page shows beside them. Empty on any other run, or when the read fails.
 */
/** The server's refusal of a finish while the cut is really being made (convex videoRunView.ts FINISH_NO_CUT). */
const FINISH_STILL_CUTTING = "Your video is still being put together. You can finish it once it's ready.";

async function waitingLinesAfterRefusal(runId: string, deps: VideoDeps): Promise<string[]> {
  try {
    const read = await deps.get(`${RUN_PATH}?runId=${encodeURIComponent(runId)}`);
    const customer = read?.ok ? customerAnswer<CustomerRun>(read.data) : null;
    return customer ? approveWaitingLines(customer, customerRunPage(deps.dashboardUrl, runId)) : [];
  } catch {
    return [];
  }
}

async function waitsForFinalApprove(runId: string, deps: VideoDeps): Promise<{ template: boolean } | null> {
  try {
    const read = await deps.get(`${RUN_PATH}?runId=${encodeURIComponent(runId)}`);
    if (!read?.ok) return null;
    const customer = customerAnswer<CustomerRun>(read.data);
    if (customer) return customer.stage === "ready" && customer.awaitingSignOff === true ? { template: customer.template === true } : null;
    const run = asVideoRun(read.data);
    return classifyRun(run).at === "final-watch" ? { template: run.launchDoor === "template" } : null;
  } catch {
    return null;
  }
}

/**
 * COP-381: the opening `approve --opening <n>` picks, a whole number from 1 (the server refuses one the storyboard does
 * not list); undefined when none was typed, "bad" for anything else. Landing review of #4981: read as typed, so
 * `--opening=2` counts too (parseArgs files it under the whole key), and the last one typed wins.
 */
export function approveOpeningOf(occurrences: readonly FlagOccurrence[]): number | undefined | "bad" {
  const typed = occurrences.filter((occurrence) => occurrence.flag === "opening");
  if (typed.length === 0) return undefined;
  const value = typed[typed.length - 1].value;
  return value !== undefined && /^[1-9]\d*$/.test(value) ? Number(value) : "bad";
}

/**
 * COP-381 landing review (#4995): the openings' code `approve --openings <code>` sends with a pick, as `exodus video
 * storyboard` printed it; undefined when none was typed, "bad" for anything else. The last one typed wins.
 */
export function approveOpeningsDigestOf(occurrences: readonly FlagOccurrence[]): string | undefined | "bad" {
  const typed = occurrences.filter((occurrence) => occurrence.flag === "openings");
  if (typed.length === 0) return undefined;
  const value = typed[typed.length - 1].value?.trim().toLowerCase();
  return value !== undefined && /^[0-9a-f]{16}$/.test(value) ? value : "bad";
}

export async function approveFlow(
  runId: string,
  opts: { json: boolean; approveStaleCut: boolean; acceptFindings?: boolean; requestQuoteHash?: string; auditionDigest?: string; maxUsd?: number; opening?: number; openingsDigest?: string; itemsCode?: string },
  deps: VideoDeps,
): Promise<FlowResult> {
  let requestQuote: { quotes: PreparedQuoteView[] } | undefined;
  if (opts.requestQuoteHash !== undefined) {
    const read = await deps.get(`${QUOTE_PATH}?runId=${encodeURIComponent(runId)}`);
    if (!read.ok) return errorResult(read, opts.json);
    const prepared = readPreparedQuotes(read.data);
    if (!prepared) return { code: 1, lines: ["The server did not return readable prepared request identities. Nothing was approved."] };
    if (!prepared.length || quoteReviewHash(prepared) !== opts.requestQuoteHash) {
      return { code: 1, lines: [`The prepared requests are not the quote you reviewed. Review again: exodus video quote ${runId}`] };
    }
    requestQuote = { quotes: prepared };
  }
  // COP-344: the approve route answers a storyboard's approve and a final one alike, so the run is read first, as
  // status reads it, for the receipt to say what a final approve made final. --json keeps its one call.
  const final = opts.json ? null : await waitsForFinalApprove(runId, deps);
  const res = await deps.post(APPROVE_PATH, {
    runId,
    // The check's block: sent only when the member typed --accept-findings.
    ...(opts.acceptFindings ? { acceptFindings: true } : {}),
    // #1856: the server refuses a cut its clips have moved past. Only the member's
    // own --approve-stale-cut overrides that, so the key is sent only when they
    // typed the flag. It is never defaulted and never inferred from the run.
    ...(opts.approveStaleCut ? { approveStaleCut: true } : {}),
    ...(requestQuote ? { requestQuote } : {}),
    ...(opts.auditionDigest ? { auditionDigest: opts.auditionDigest } : {}),
    // COP-273 P3: the most the member was shown for the rest of a first part; sent only when they typed it.
    ...(opts.maxUsd !== undefined ? { maxUsd: opts.maxUsd } : {}),
    // COP-381: the opening take 1 starts with, sent only when the member typed --opening; the server checks it.
    ...(opts.opening !== undefined ? { opening: opts.opening, ...(opts.openingsDigest ? { openings: opts.openingsDigest } : {}) } : {}),
    // B-roll, inserts and overlays: the plan's code, sent only when the member typed --items; the server checks it.
    ...(opts.itemsCode !== undefined ? { items: opts.itemsCode } : {}),
  });
  // #1845: a refused approve (a chosen voice ElevenLabs is certain is gone) comes
  // back 400 with one plain sentence — printed as-is, exit 1, nothing approved.
  // #1856: an out-of-date cut is refused the same way. The server's sentence
  // says "approve this cut anyway"; on the command line that is one flag, so
  // name it rather than leave the member to find it in the help.
  if (!res.ok) {
    const refusal = errorResult(res, opts.json);
    const staleCut = !opts.json && videoApiError(res).includes("approve this cut anyway");
    if (!opts.json && videoApiError(res).includes("accept the findings")) {
      // Landing review of #4981: with the opening picked, so going on films the one the member asked for.
      const opening = opts.opening !== undefined ? ` --opening ${opts.opening}${opts.openingsDigest ? ` --openings ${opts.openingsDigest}` : ""}` : "";
      // B-roll, inserts and overlays: the plan's code the member typed goes with it, or the server refuses the retry.
      const items = opts.itemsCode ? ` --items ${opts.itemsCode}` : "";
      return { ...refusal, lines: [...refusal.lines, `To go on anyway: exodus video approve ${runId}${opening}${items} --accept-findings`] };
    }
    // B-roll, inserts and overlays: an approve sent without the plan's code, or with one the plan no longer has: the
    // storyboard prints the list and its code.
    // The server's "Update Exodus" is for a CLI from before the plan: this one prints the plan, so it says what is missing.
    if (!opts.json && asksForItemsCode(res)) {
      const read = `Read the plan and its code: exodus video storyboard ${runId}`;
      return { ...refusal, lines: [...(asksForItemsCode(res, "needs") ? [ITEMS_CODE_NEEDED] : refusal.lines), read] };
    }
    // An older server's "still being put together" names no scene; a list under it would contradict it.
    const waiting =
      opts.json || staleCut || videoApiError(res) === FINISH_STILL_CUTTING ? [] : await waitingLinesAfterRefusal(runId, deps);
    if (waiting.length > 0) return { ...refusal, lines: [...refusal.lines, ...waiting] };
    return staleCut
      ? {
          ...refusal,
          lines: [
            ...refusal.lines,
            `To deliver it anyway: exodus video approve ${runId} --approve-stale-cut`,
          ],
        }
      : refusal;
  }
  const data = res.data as {
    voices?: { cast?: CastVoiceRow[]; notices?: string[] };
    warnings?: string[];
  } | null;
  // #1856: things the member should know about the approve that went through
  // anyway, worded by the server. Absent on older backends.
  const warnings = Array.isArray(data?.warnings) ? data.warnings : [];
  if (opts.json) {
    return { code: 0, lines: [JSON.stringify({ ok: true, runId, warnings, data: res.data })] };
  }
  // #1845: approving is the last moment a wrong voice can still be caught, so the
  // receipt names the voice each speaking character got. Absent on older backends
  // and on approves that are not the storyboard stop.
  const voices = data?.voices;
  const summary = voices
    ? voiceSummaryLines(
        Array.isArray(voices.cast) ? voices.cast : [],
        Array.isArray(voices.notices) ? voices.notices : [],
      )
    : [];
  return {
    code: 0,
    lines: [
      ...(final ? finalApprovedLines(final.template) : ["Approved."]),
      // COP-381: the opening picked, said back.
      ...(opts.opening !== undefined ? [`Take 1 starts with opening ${opts.opening}.`] : []),
      ...warnings,
      ...(summary.length > 0 ? ["", ...summary, ""] : []),
      `See what happens next: exodus video status ${runId}`,
    ],
  };
}

// ---------------------------------------------------------------------------
// Stop 2: the picks (a format with picksStop parks before its storyboard)
// ---------------------------------------------------------------------------

/** One drawn face or room, as the picks route answers it. */
export interface PicksPicture {
  n: number;
  model: string;
  imageUrl?: string;
}

/** A director style card (picksStyleAndMap formats): its title and its four slots. */
export interface PicksStyleCard {
  title: string;
  moves: string;
  slots: { look: string; camera: string; staging: string; actors: string };
}

/**
 * The picks route's answer. MIRROR of PicksView in convex/videoPicks.ts: this package ships on its own schedule, so
 * the type is copied here rather than imported.
 */
export interface PicksView {
  runId: string;
  parked: boolean;
  options: {
    people: Array<{
      who: string;
      description: string;
      lines: number;
      faces: PicksPicture[];
      voices: Array<{ n: number; voiceId: string; name: string; sampleUrl?: string }>;
      faceRedos: number;
    }>;
    places: Array<{ place: string; word?: string; from: "script" | "terrain"; rooms: PicksPicture[]; roomRedos: number }>;
    styles?: string[];
    drawnAt: number;
  } | null;
  choice: {
    faces: Array<{ who: string; n: number }>;
    voices: Array<{ who: string; voiceId: string; label?: string; n?: number }>;
    rooms: Array<{ place: string; n: number }>;
    style?: string;
    note?: string;
  } | null;
  open: string[];
  pickedAt: number | null;
  redoing: string | null;
  /** Present when the run's format offers a director style: the card for each key in `options.styles`. */
  styleCards?: Record<string, PicksStyleCard>;
  /** Present on a format with the blocking map: why the map is not at this stop. */
  mapNote?: string;
}

/** What a pick answers. MIRROR of PickReceipt in convex/videoPicks.ts. */
export interface PickReceipt {
  done: boolean;
  open: string[];
}

/** A name the shell would split or expand, single-quoted for a command line. */
function shellWord(word: string): string {
  return /^[\w.:-]+$/.test(word) ? word : `'${word.replace(/'/g, "'\\''")}'`;
}

function placeName(place: { place: string; word?: string }): string {
  return place.word ?? place.place;
}

/** The `exodus video pick` line for every open slot, each with `<n>` to fill in. */
function pickCommand(runId: string, view: PicksView): string {
  const parts = view.open.map((slot) => {
    const [kind, ...rest] = slot.split(":");
    const name = shellWord(rest.join(":"));
    if (kind === "style") return "--style <key>";
    return `--${kind} ${name}=<n>`;
  });
  return `exodus video pick ${runId} ${parts.join(" ")}`.trimEnd();
}

/**
 * COP-375: what `exodus video picks --out <dir>` saved: each face's, voice sample's and room's file (by `pickKey`), or
 * null when it could not be saved. No page shows the picks yet, so the files are how the member looks and listens.
 */
export interface PicksSaved {
  dir: string;
  files: Map<string, string | null>;
  /** How many files of the same name were already in `dir`; the save replaced them, and says so. */
  replaced: number;
}

/**
 * The key a face, voice or room of the picks is saved under: its kind, the person's or place's place in its list, and its
 * own place in theirs. Not names or numbers: the server may send two people of one name or two faces of one number.
 */
const pickKey = (kind: "face" | "voice" | "room", owner: number, item: number) => `${kind}:${owner}:${item}`;

/** A number from the server as part of a file name: the number, or its words when it is not a whole number. */
const fileNumber = (n: unknown) => (Number.isSafeInteger(n) ? String(n) : fileWord(String(n)));

/** A name as part of a file name: lower case letters and digits, words joined by "-". */
function fileWord(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "x";
}

/**
 * COP-375: each face, voice sample and room the picks stop drew that has a file, and the file it is saved as:
 * `<who>-face-<n>.png`, `<who>-voice-<n>.mp3`, `<place>-room-<n>.png` (the extension the address names, else pull's).
 */
function picksDownloads(options: NonNullable<PicksView["options"]>): Array<PullDownload & { key: string }> {
  // One file name each, whatever the server sends: two people whose names make one word, or two faces of one number.
  const used = new Set<string>();
  const unique = (base: string, ext: string) => {
    let name = base;
    for (let i = 2; used.has(`${name}.${ext}`); i++) name = `${base}-${i}`;
    used.add(`${name}.${ext}`);
    return `${name}.${ext}`;
  };
  const downloads: Array<PullDownload & { key: string }> = [];
  const add = (key: string, url: string, base: string, family: "image" | "audio") => {
    downloads.push({ key, url, file: unique(base, extFor(url, family)) });
  };
  const people = new Set<string>();
  const word = (name: string, seen: Set<string>) => {
    const base = fileWord(name);
    let w = base;
    for (let i = 2; seen.has(w); i++) w = `${base}-${i}`;
    seen.add(w);
    return w;
  };
  options.people.forEach((person, p) => {
    const who = word(person.who, people);
    person.faces.forEach((face, i) => face.imageUrl && add(pickKey("face", p, i), face.imageUrl, `${who}-face-${fileNumber(face.n)}`, "image"));
    person.voices.forEach((voice, i) => voice.sampleUrl && add(pickKey("voice", p, i), voice.sampleUrl, `${who}-voice-${fileNumber(voice.n)}`, "audio"));
  });
  const places = new Set<string>();
  options.places.forEach((place, p) => {
    const where = word(placeName(place), places);
    place.rooms.forEach((room, i) => room.imageUrl && add(pickKey("room", p, i), room.imageUrl, `${where}-room-${fileNumber(room.n)}`, "image"));
  });
  return downloads;
}

/**
 * COP-375: saves each face, voice sample and room into `dir` through pull's own downloader (two tries, four at once).
 * A folder that cannot be made saves nothing, and each is said not saved.
 */
async function savePicks(options: NonNullable<PicksView["options"]>, dir: string, deps: VideoDeps): Promise<PicksSaved> {
  const downloads = picksDownloads(options);
  const none = (): PicksSaved => ({ dir, files: new Map(downloads.map((download) => [download.key, null])), replaced: 0 });
  if (downloads.length === 0) return none();
  try {
    deps.mkdirp(dir);
  } catch {
    return none();
  }
  const already = downloads.map((download) => deps.statFile(path.join(dir, download.file)) !== null);
  const failures = await runPool(
    downloads.map((download) => () => downloadWithRetry(download, dir, deps)),
    PULL_CONCURRENCY,
  );
  // Replaced: a file of that name was there and the save wrote over it (a failed save leaves the old file as it was).
  const replaced = already.filter((was, i) => was && !failures[i]).length;
  return { dir, files: new Map(downloads.map((download, i) => [download.key, failures[i] ? null : path.join(dir, download.file)])), replaced };
}

/** The line that says what `--out` saved, or that nothing had a file yet. */
function savedPicksLine(saved: PicksSaved): string {
  const all = [...saved.files.values()];
  const kept = all.filter((file) => file !== null).length;
  if (all.length === 0) return `Nothing saved in ${saved.dir}: no face, voice sample or room has a file yet.`;
  const files = (n: number) => (n === 1 ? "1 file" : `${n} files`);
  const replaced = saved.replaced > 0 ? ` It replaced ${files(saved.replaced)} of the same name already there.` : "";
  return kept === all.length
    ? `Saved the faces, voice samples and rooms in ${saved.dir}: ${files(kept)}.${replaced}`
    : `Saved ${kept} of ${all.length} in ${saved.dir}. The others could not be saved: run the same command again.${replaced}`;
}

/**
 * `exodus video picks`: one block per person and per place, each face, voice and room by number and name. COP-375: no
 * address; the run's page does not show the picks yet, so `--out <dir>` saves them as files and names each one.
 */
export function picksLines(view: PicksView, runId: string, runUrl: string, saved?: PicksSaved): string[] {
  const options = view.options;
  if (!options) {
    return [
      `Run ${runId} has no picks to choose from yet. It draws them before its storyboard.`,
      `Check back with: exodus video status ${runId}`,
    ];
  }
  if (view.pickedAt !== null) {
    const chosen = [
      ...(view.choice?.faces ?? []).map((f) => `${f.who} face ${f.n}`),
      ...(view.choice?.voices ?? []).map((v) => `${v.who} voice ${v.label ?? v.voiceId}`),
      ...(view.choice?.rooms ?? []).map((r) => {
        const place = options.places.find((p) => p.place === r.place);
        return `${(place ? placeName(place) : r.place).toUpperCase()} room ${r.n}`;
      }),
      ...(view.choice?.style ? [`style ${view.choice.style}`] : []),
    ];
    return [
      `Run ${runId} has its picks${chosen.length ? `: ${chosen.join(", ")}` : ""}.`,
      ...(saved ? [savedPicksLine(saved)] : []),
      `Follow it: exodus video status ${runId}`,
    ];
  }
  if (view.redoing) {
    return [
      `Run ${runId} is drawing new options for ${view.redoing}.`,
      ...(saved ? [savedPicksLine(saved)] : []),
      `Check back with: exodus video picks ${runId}`,
    ];
  }
  if (!view.parked) {
    return [`Run ${runId} isn't waiting for picks right now.`, ...(saved ? [savedPicksLine(saved)] : []), `See where it is: exodus video status ${runId}`];
  }
  const chosenFace = (who: string) => view.choice?.faces.find((f) => f.who === who)?.n;
  const chosenVoice = (who: string) => view.choice?.voices.find((v) => v.who === who);
  const chosenRoom = (place: string) => view.choice?.rooms.find((r) => r.place === place)?.n;
  const mark = (yes: boolean) => (yes ? "  (picked)" : "");
  // With --out, the file it was saved as; without, nothing; with no file to save, why.
  const fileOf = (key: string, has: boolean, none: string) => (!has ? none : !saved ? "" : (saved.files.get(key) ?? "(could not be saved)"));
  const row = (...parts: string[]) => `  ${parts.filter(Boolean).join("  ")}`.trimEnd();
  const lines = [
    `Run ${runId} is waiting for your picks.`,
    `The run's page (it does not show the picks yet): ${runUrl}`,
    saved ? savedPicksLine(saved) : `Save them to look and listen: exodus video picks ${runId} --out ./picks-${runId}`,
    "",
  ];
  for (const [p, person] of options.people.entries()) {
    lines.push(`${person.who}  (speaks ${person.lines} ${person.lines === 1 ? "line" : "lines"})`);
    const modelWidth = Math.max(0, ...person.faces.map((f) => f.model.length));
    for (const [i, face] of person.faces.entries()) {
      const file = fileOf(pickKey("face", p, i), Boolean(face.imageUrl), "(no picture yet)");
      lines.push(`${row(`face ${face.n}`, file ? face.model.padEnd(modelWidth) : face.model, file)}${mark(chosenFace(person.who) === face.n)}`);
    }
    if (person.voices.length === 0) {
      lines.push("  voice: this run's video model casts the voice itself from the script, so there is none to pick.");
    }
    const nameWidth = Math.max(0, ...person.voices.map((v) => v.name.length));
    const voice = chosenVoice(person.who);
    for (const [i, option] of person.voices.entries()) {
      const file = fileOf(pickKey("voice", p, i), Boolean(option.sampleUrl), "(no sample)");
      lines.push(`${row(`voice ${option.n}`, file ? option.name.padEnd(nameWidth) : option.name, file)}${mark(voice?.voiceId === option.voiceId)}`);
    }
    if (voice && !person.voices.some((o) => o.voiceId === voice.voiceId)) {
      lines.push(`  voice: ${voice.label ?? voice.voiceId}  (picked)`);
    }
  }
  for (const [p, place] of options.places.entries()) {
    const from = place.from === "terrain" ? "  (the script names no place, so this is the format's own)" : "";
    lines.push(`${placeName(place).toUpperCase()}${from}`);
    lines.push(
      `  ${place.rooms
        .map((room, i) => {
          const file = fileOf(pickKey("room", p, i), Boolean(room.imageUrl), "(no picture yet)");
          return `room ${room.n}${file ? `  ${file}` : ""}${mark(chosenRoom(place.place) === room.n)}`;
        })
        .join("   ")}`,
    );
  }
  if (options.styles?.length) {
    lines.push("STYLE");
    const width = Math.max(...options.styles.map((key) => key.length));
    for (const key of options.styles) {
      const card = view.styleCards?.[key];
      const about = card ? `${card.title}. ${card.slots.camera}` : "";
      lines.push(`  ${key.padEnd(width)}  ${about}${mark(view.choice?.style === key)}`.trimEnd());
    }
  }
  if (view.mapNote) lines.push("MAP", `  ${view.mapNote}`);
  lines.push("");
  if (view.choice) lines.push(`Still open: ${view.open.join(", ")}`);
  lines.push(`Pick with:  ${pickCommand(runId, view)}`);
  lines.push(`New options for one face or room:  exodus video picks ${runId} --redo face:<who> --note "<what to change>"`);
  return lines;
}

/**
 * COP-375: the picks as --json carries them. Claude reads --json to decide, so no face's, sample's or room's address is
 * in it: `hasPicture` or `hasSample` says whether there is one, and with --out, `file` names where it was saved (null
 * when it could not be), with `savedTo` the folder.
 */
export function picksForJson(view: PicksView, saved?: PicksSaved): Record<string, unknown> {
  const { options, ...rest } = view;
  const file = (key: string, has: boolean) => (saved && has ? { file: saved.files.get(key) ?? null } : {});
  // Review of Nov 16: each face, voice and room by the fields PicksView names (an allow list), so a field this CLI does
  // not know on one of them, an address a newer server adds, never reaches --json. The run, each person and each place
  // pass as sent: names, lines and reasons, no file today.
  const picture = (key: string, { n, model, imageUrl }: PicksPicture) => ({ n, model, hasPicture: Boolean(imageUrl), ...file(key, Boolean(imageUrl)) });
  return {
    ...rest,
    options: options && {
      ...options,
      people: options.people.map((person, p) => ({
        ...person,
        faces: person.faces.map((face, i) => picture(pickKey("face", p, i), face)),
        voices: person.voices.map(({ n, voiceId, name, sampleUrl }, i) => ({ n, voiceId, name, hasSample: Boolean(sampleUrl), ...file(pickKey("voice", p, i), Boolean(sampleUrl)) })),
      })),
      places: options.places.map((place, p) => ({
        ...place,
        rooms: place.rooms.map((room, i) => picture(pickKey("room", p, i), room)),
      })),
    },
    // Review of Nov 16: how many could not be saved; the command fails when any was not, as pull does.
    ...(saved ? { savedTo: saved.dir, failed: unsavedPicks(saved), replaced: saved.replaced } : {}),
  };
}

/** How many of the faces, voice samples and rooms `--out` could not save. */
function unsavedPicks(saved: PicksSaved): number {
  return [...saved.files.values()].filter((file) => file === null).length;
}

/** `exodus video picks <runId> [--out <dir>]`. COP-375: with `outDir`, each face, voice sample and room is saved there. */
export async function picksFlow(runId: string, json: boolean, deps: VideoDeps, outDir?: string): Promise<FlowResult> {
  const res = await deps.get(`${PICKS_PATH}?runId=${encodeURIComponent(runId)}`);
  if (!res.ok) return errorResult(res, json);
  const view = res.data as PicksView;
  const saved = outDir !== undefined && view.options ? await savePicks(view.options, outDir, deps) : undefined;
  // A file --out could not save fails the command, as pull does; the lines say which, and the same command saves again.
  const code = saved && unsavedPicks(saved) > 0 ? 1 : 0;
  // --out on a run with no picks drawn saves nothing, and says so rather than staying silent.
  const notSaved = outDir !== undefined && !saved ? `Nothing saved in ${outDir}: the run has no picks drawn yet.` : null;
  if (json) return { code, lines: [JSON.stringify({ ...picksForJson(view, saved), ...(notSaved ? { savedTo: null, notSaved } : {}) }, null, 2)] };
  return { code, lines: [...picksLines(view, runId, reviewUrl(deps.dashboardUrl, { _id: runId }), saved), ...(notSaved ? [notSaved] : [])] };
}

/** What `exodus video pick` sends. */
export interface PickRequest {
  faces: Array<{ who: string; n: number }>;
  voices: Array<{ who: string; voice: string }>;
  rooms: Array<{ place: string; n: number }>;
  moves: Array<{ who: string; x: number; y: number }>;
  style?: string;
  note?: string;
}

/**
 * Read `--face`, `--voice`, `--room`, `--move` (each repeatable), `--style` and `--note`. Each `<name>=<value>` splits
 * on the last "=", so a name with one in it still reads.
 */
export function parsePickFlags(occurrences: FlagOccurrence[]): { ok: true; request: PickRequest } | { ok: false; line: string } {
  const request: PickRequest = { faces: [], voices: [], rooms: [], moves: [] };
  for (const { flag, value } of occurrences) {
    if (!["face", "voice", "room", "move", "style", "note"].includes(flag)) continue;
    if (value === undefined || !value.trim()) return { ok: false, line: `--${flag} needs a value.` };
    if (flag === "style") {
      request.style = value.trim();
      continue;
    }
    if (flag === "note") {
      request.note = value.trim();
      continue;
    }
    const eq = value.lastIndexOf("=");
    const name = eq > 0 ? value.slice(0, eq).trim() : "";
    const picked = eq > 0 ? value.slice(eq + 1).trim() : "";
    if (!name || !picked) {
      const shape = flag === "move" ? "<who>=<x>,<y>" : flag === "voice" ? "<who>=<n|voice name|voice id>" : flag === "room" ? "<place>=<n>" : "<who>=<n>";
      return { ok: false, line: `--${flag} must look like ${shape} (got "${value}").` };
    }
    if (flag === "voice") {
      request.voices.push({ who: name, voice: picked });
      continue;
    }
    if (flag === "move") {
      const [x, y, ...extra] = picked.split(",").map((part) => (part.trim() ? Number(part.trim()) : NaN));
      if (extra.length > 0 || !Number.isFinite(x) || !Number.isFinite(y)) {
        return { ok: false, line: `--move ${name} needs metres as <x>,<y>, for example --move ${shellWord(name)}=1.25,2 (got "${picked}").` };
      }
      request.moves.push({ who: name, x, y });
      continue;
    }
    const n = Number(picked);
    if (!Number.isInteger(n) || n < 1) {
      return { ok: false, line: `--${flag} ${name}=${picked}: the option is a whole number from 1, as exodus video picks prints it.` };
    }
    if (flag === "face") request.faces.push({ who: name, n });
    else request.rooms.push({ place: name, n });
  }
  const any = request.faces.length + request.voices.length + request.rooms.length + request.moves.length > 0 || request.style !== undefined;
  if (!any) {
    return { ok: false, line: "video pick needs at least one --face <who>=<n>, --voice <who>=<n>, --room <place>=<n> or --style <key>." };
  }
  return { ok: true, request };
}

export async function pickFlow(runId: string, request: PickRequest, json: boolean, deps: VideoDeps): Promise<FlowResult> {
  const res = await deps.post(PICKS_PATH, {
    runId,
    ...(request.faces.length ? { faces: request.faces } : {}),
    ...(request.voices.length ? { voices: request.voices } : {}),
    ...(request.rooms.length ? { rooms: request.rooms } : {}),
    ...(request.moves.length ? { moves: request.moves } : {}),
    ...(request.style !== undefined ? { style: request.style } : {}),
    ...(request.note !== undefined ? { note: request.note } : {}),
  });
  if (!res.ok) return errorResult(res, json);
  const receipt = res.data as PickReceipt;
  if (json) return { code: 0, lines: [JSON.stringify({ ok: true, runId, ...receipt })] };
  if (receipt.done) {
    return {
      code: 0,
      lines: [`Picked. Run ${runId} goes on and plans its storyboard on your picks.`, `Follow it: exodus video status ${runId}`],
    };
  }
  return {
    code: 0,
    lines: [
      `Saved. Still open: ${receipt.open.join(", ")}.`,
      "Nothing starts until every slot has a pick.",
      `See the options: exodus video picks ${runId}`,
    ],
  };
}

export async function redoPicksFlow(
  runId: string,
  slot: string,
  note: string | undefined,
  json: boolean,
  deps: VideoDeps,
): Promise<FlowResult> {
  const res = await deps.post(PICKS_PATH, { runId, redo: slot, ...(note !== undefined ? { note } : {}) });
  if (!res.ok) return errorResult(res, json);
  const data = res.data as { slot: string };
  if (json) return { code: 0, lines: [JSON.stringify({ ok: true, runId, ...data })] };
  return {
    code: 0,
    lines: [
      `Drawing four new options for ${data.slot}. The other picks stay.`,
      `See them when they are ready: exodus video picks ${runId}`,
    ],
  };
}

// ---------------------------------------------------------------------------
// Stop 3: the blocking map (a format with blockingMap shows the storyboard's floor plan)
// ---------------------------------------------------------------------------

/** One place of the map. MIRROR of PlaceMapView in convex/videoMap.ts (PlaceMap in video/lib/blockingMap.ts). */
export interface MapPlaceView {
  place: string;
  timeOfDay: string;
  bounds: { x0: number; y0: number; x1: number; y1: number };
  people: Array<{ who: string; name: string; x: number; y: number; side: string; faces: string | null }>;
  things: Array<{ what: string; x: number; y: number; far?: true }>;
  setups: Array<{ setup: string; scenes: number[]; people: string[] }>;
  redraw: Array<{ sceneIndex: number; setup?: string; shares: number[] }>;
  pictures: number;
  usd: { low: number; high: number } | null;
}

/** What `exodus video map` reads. MIRROR of MapView in convex/videoMap.ts. */
export interface MapView {
  runId: string;
  movable: boolean;
  places: MapPlaceView[];
}

/** Metres as the map prints them: to the centimetre, no trailing zeros. */
const metres = (n: number): string => String(Number(n.toFixed(2)));

/** "REP", "STRATEGIST and REP", "A, B and C". */
function andList(words: readonly string[]): string {
  return words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/** `exodus video map`: one block per place, each person on their mark, the window and the setups that film it. */
export function mapLines(view: MapView, runId: string, runUrl: string): string[] {
  const lines = [
    `Run ${runId}'s blocking map, in metres, seen from above: x runs left to right as each room's wide shot sees it, y away from its camera.`,
    `See the pictures:  ${runUrl}`,
  ];
  for (const place of view.places) {
    const b = place.bounds;
    lines.push(
      "",
      `${place.place.toUpperCase()}  (${place.timeOfDay})  x ${metres(b.x0)} to ${metres(b.x1)}, y ${metres(b.y0)} to ${metres(b.y1)}: ${metres(b.x1 - b.x0)} m across, ${metres(b.y1 - b.y0)} m deep`,
    );
    const width = Math.max(6, ...place.people.map((p) => p.name.length));
    for (const p of place.people) {
      const at = `x ${metres(p.x)}`.padEnd(8) + `y ${metres(p.y)}`.padEnd(8);
      lines.push(`  ${p.name.padEnd(width)}  ${at}${p.side.padEnd(13)}faces ${p.faces ?? "the camera"}`);
    }
    for (const t of place.things) {
      lines.push(`  ${t.what.padEnd(width)}  ${`x ${metres(t.x)}`.padEnd(8)}y ${metres(t.y)}${t.far ? "  (off the map, more than 3 m from everyone)" : ""}`);
    }
    for (const s of place.setups) {
      lines.push(`  setup ${s.setup}  ${scenesPhrase(s.scenes)}  ${s.people.length ? andList(s.people) : "nobody named"}`);
    }
    if (place.pictures > 0) {
      lines.push(
        `  A move here that changes anyone's side of the wide shot redraws ${picturesPhrase(place.pictures)} (${redrawPhrase(place.redraw)})${priceRange(place.usd)}. A move that keeps everyone's side redraws nothing.`,
      );
    }
  }
  lines.push(
    "",
    view.movable
      ? `Move someone:  exodus video move ${runId} --move <who>=<x>,<y> [--place <place>] [--note "<what to change>"]`
      : "People can be moved only while the storyboard waits for you with its pictures drawn.",
  );
  return lines;
}

const picturesPhrase = (n: number): string => `${n} ${n === 1 ? "picture" : "pictures"}`;

/** "scenes 1, 2 and 3; scene 4 shares scene 1's still": the pictures drawn, one a camera setup, and who shares them. */
function redrawPhrase(redraw: ReadonlyArray<{ sceneIndex: number; shares: number[] }>): string {
  const shared = redraw
    .filter((r) => r.shares.length > 0)
    .map((r) => `${scenesPhrase(r.shares)} ${r.shares.length === 1 ? "shares" : "share"} scene ${r.sceneIndex}'s still`);
  return [scenesPhrase(redraw.map((r) => r.sceneIndex)), ...shared].join("; ");
}

/** " · $0.27 to $0.54", as the run page prices a picture redo, or " · price unknown" when the server could not price it. */
function priceRange(usd: { low: number; high: number } | null | undefined): string {
  if (!usd) return " · price unknown";
  return usd.high > usd.low ? ` · $${usd.low.toFixed(2)} to $${usd.high.toFixed(2)}` : ` · about $${usd.low.toFixed(2)}`;
}

/** What `exodus video move` sends. */
export interface MoveRequest {
  moves: Array<{ who: string; x: number; y: number }>;
  place?: string;
  note?: string;
}

/** What a move answers. MIRROR of MoveReceipt in convex/videoMap.ts. */
export interface MoveReceipt {
  place: string;
  moved: Array<{ name: string; from: { x: number; y: number }; to: { x: number; y: number } }>;
  unchanged?: true;
  redrawing: Array<{ sceneIndex: number; setup?: string; shares: number[] }>;
  notStarted: Array<{ sceneIndex: number; why: string }>;
  usd: { low: number; high: number } | null;
}

/** Read `--move` (repeatable), `--place` and `--note`, as `pick` reads its `--move`. */
export function parseMoveFlags(occurrences: FlagOccurrence[]): { ok: true; request: MoveRequest } | { ok: false; line: string } {
  const moves = occurrences.filter((o) => o.flag === "move");
  if (moves.length === 0) return { ok: false, line: "video move needs at least one --move <who>=<x>,<y>, in metres on the map." };
  const picked = parsePickFlags(moves);
  if (!picked.ok) return picked;
  const request: MoveRequest = { moves: picked.request.moves };
  for (const { flag, value } of occurrences) {
    if (flag !== "place" && flag !== "note") continue;
    if (value === undefined || !value.trim()) return { ok: false, line: `--${flag} needs a value.` };
    if (flag === "place") request.place = value.trim();
    else request.note = value.trim();
  }
  return { ok: true, request };
}

export async function moveFlow(runId: string, request: MoveRequest, json: boolean, deps: VideoDeps): Promise<FlowResult> {
  const res = await deps.post(MAP_PATH, { runId, ...request });
  if (!res.ok) return errorResult(res, json);
  const receipt = res.data as MoveReceipt;
  if (json) return { code: 0, lines: [JSON.stringify({ ok: true, runId, ...receipt })] };
  const where = (p: { x: number; y: number }) => `x ${metres(p.x)}, y ${metres(p.y)}`;
  const lines = receipt.moved.map((m) => `Moved ${m.name} from ${where(m.from)} to ${where(m.to)} in ${receipt.place}.`);
  if (receipt.unchanged) {
    lines.push(
      "Nobody changed side of the wide shot, and the pictures only know who stands on which side, so they would come out the same. Nothing is redrawn and nothing is spent.",
      `See the map: exodus video map ${runId}`,
    );
    return { code: 0, lines };
  }
  const drawn = receipt.redrawing;
  if (drawn.length > 0) {
    lines.push(
      `Redrawing ${picturesPhrase(drawn.length)} of ${receipt.place} (${redrawPhrase(drawn)})${priceRange(receipt.usd)}. Every other picture stays as it is.`,
    );
  }
  for (const n of receipt.notStarted) lines.push(`Scene ${n.sceneIndex}'s picture was not redrawn: ${n.why}`);
  lines.push(`See them when they are done: exodus video storyboard ${runId}`);
  return { code: drawn.length > 0 || receipt.notStarted.length === 0 ? 0 : 1, lines };
}

export async function mapFlow(runId: string, place: string | undefined, json: boolean, deps: VideoDeps): Promise<FlowResult> {
  const res = await deps.get(`${MAP_PATH}?runId=${encodeURIComponent(runId)}${place ? `&place=${encodeURIComponent(place)}` : ""}`);
  if (!res.ok) return errorResult(res, json);
  const view = res.data as MapView;
  if (json) return { code: 0, lines: [JSON.stringify(view, null, 2)] };
  return { code: 0, lines: mapLines(view, runId, reviewUrl(deps.dashboardUrl, { _id: runId })) };
}

export async function flagFlow(
  runId: string,
  note: string,
  json: boolean,
  deps: VideoDeps,
): Promise<FlowResult> {
  const res = await deps.post(FLAG_PATH, { runId, note });
  if (!res.ok) return errorResult(res, json);
  const data = res.data as { strategistLooking?: boolean };
  if (json) return { code: 0, lines: [JSON.stringify({ ok: true, runId, ...data })] };
  return {
    code: 0,
    lines: [
      "Sent back with your note.",
      data.strategistLooking
        ? "Someone is rewriting the storyboard now."
        : "Nobody is rewriting it yet — the note is on the run.",
      `Check back with: exodus video storyboard ${runId}`,
    ],
  };
}

export async function retryFrameFlow(
  runId: string,
  nodeId: string | undefined,
  sceneIndex: number,
  note: string | undefined,
  json: boolean,
  deps: VideoDeps,
): Promise<FlowResult> {
  // #3251: a beta tester's redo never names a step (the server finds it), so
  // only their storyboard answer can say whether --node may be left off.
  if (nodeId === undefined) {
    const board = await deps.get(`${STORYBOARD_PATH}?runId=${encodeURIComponent(runId)}`);
    if (!board.ok) return errorResult(board, json);
    if (!customerAnswer<CustomerStoryboard>(board.data)) {
      return { code: 1, lines: ["video retry-frame needs --node <nodeId>."] };
    }
  }
  const res = await deps.post(SCENE_RETRY_PATH, {
    runId,
    ...(nodeId === undefined ? {} : { nodeId }),
    sceneIndex,
    ...(note ? { note } : {}),
  });
  if (!res.ok) return errorResult(res, json);
  if (customerAnswer<CustomerOk>(res.data)) {
    if (json) return { code: 0, lines: [JSON.stringify({ ok: true, runId, sceneIndex })] };
    return {
      code: 0,
      lines: [
        `Redrawing scene ${sceneIndex}'s picture. The other scenes stay as they are.`,
        ...(note ? ["Your note isn't used on this redo."] : []),
        `See it when it's done: exodus video storyboard ${runId}`,
      ],
    };
  }
  const triggerRunId = (res.data as { triggerRunId?: string }).triggerRunId;
  if (json) {
    return {
      code: 0,
      lines: [
        JSON.stringify({
          ok: true,
          runId,
          nodeId,
          sceneIndex,
          triggerRunId,
          ...(note ? { note } : {}),
        }),
      ],
    };
  }
  return {
    code: 0,
    lines: [
      `Redoing scene ${sceneIndex} on ${nodeId}.`,
      `triggerRunId: ${triggerRunId ?? "-"}`,
      "Neighbours stay. The pixel gate holds.",
    ],
  };
}

/** A request older than this is dead: its worker never answered. Mirrors
 *  BROLL_EDIT_STALE_MS in convex/lib/workflow/brollEdit.ts (a test holds them equal). */
export const BROLL_EDIT_STALE_MS = 10 * 60 * 1000;

/** The B-roll part of the storyboard read (#3914), present on a B-roll run only. */
interface BrollGate {
  broll?: true;
  brollEdit?: {
    op: "add" | "move";
    lineId: string;
    note?: string;
    sceneIndex?: number;
    attempt: number;
    requestedAt: number;
    error?: string;
    landed?: true;
  } | null;
  scriptLines?: { lineId: string; speakerId: string | null; text: string }[];
  brollShots?: { sceneIndex: number; lineId: string; covers: string; plannedSec: number }[];
}

/** One change to a run's B-roll at the storyboard gate. */
export type BrollEditAsk =
  | { op: "add"; lineId: string; note?: string }
  | { op: "move"; sceneIndex: number; lineId: string; note?: string }
  | { op: "remove"; sceneIndex: number };

export type BrollCommand =
  | { kind: "list"; runId: string }
  | { kind: "edit"; runId: string; edit: BrollEditAsk }
  | { kind: "usage"; line: string };

const BROLL_OPS = ["add", "move", "remove"] as const;

/** What `exodus video broll …` asked for, from its positionals and flags. */
export function planBrollCommand(
  rest: readonly string[],
  flags: Record<string, string | boolean>,
): BrollCommand {
  const op = BROLL_OPS.find((o) => o === rest[0]);
  if (!op) {
    if (!rest[0]) return { kind: "usage", line: "video broll needs a run id: exodus video broll <runId>" };
    return { kind: "list", runId: rest[0] };
  }
  const runId = rest[1];
  if (!runId) {
    return { kind: "usage", line: `video broll ${op} needs a run id: exodus video broll ${op} <runId>` };
  }
  const lineId = nonBlank(flagString(flags, "line"))?.trim();
  const note = nonBlank(flagString(flags, "note"))?.trim();
  const sceneRaw = flagString(flags, "scene");
  const sceneIndex = sceneRaw === undefined ? undefined : Number(sceneRaw);
  if (sceneIndex !== undefined && !(Number.isInteger(sceneIndex) && sceneIndex >= 1)) {
    return { kind: "usage", line: `video broll ${op} --scene must be a scene number, not "${sceneRaw}".` };
  }
  const withNote = note ? { note } : {};
  if (op === "add") {
    if (!lineId) {
      return { kind: "usage", line: "video broll add needs --line <id>, the script line the shot goes on." };
    }
    return { kind: "edit", runId, edit: { op, lineId, ...withNote } };
  }
  if (sceneIndex === undefined) {
    return {
      kind: "usage",
      line: `video broll ${op} needs --scene <n>, the B-roll shot to ${op}.`,
    };
  }
  if (op === "remove") {
    if (note) return { kind: "usage", line: "video broll remove takes no --note." };
    return { kind: "edit", runId, edit: { op, sceneIndex } };
  }
  if (!lineId) {
    return { kind: "usage", line: "video broll move needs --line <id>, the script line to move the shot to." };
  }
  return { kind: "edit", runId, edit: { op, sceneIndex, lineId, ...withNote } };
}

function seconds(value: number): string {
  return `${Number(value.toFixed(1))}s`;
}

/** The lines saying where the run's add or move request stands, if it has one. */
function brollEditLines(edit: BrollGate["brollEdit"], now: number): string[] {
  if (!edit || edit.landed) return [];
  const asked =
    edit.op === "move"
      ? `moving B-roll scene ${edit.sceneIndex} to line ${edit.lineId}`
      : `a new B-roll shot on line ${edit.lineId}`;
  if (edit.error !== undefined) {
    return [`The last B-roll change (${asked}) didn't work: ${withoutLinks(edit.error)}`];
  }
  if (now - edit.requestedAt >= BROLL_EDIT_STALE_MS) {
    return [`The last B-roll change (${asked}) never finished. You can ask for it again.`];
  }
  return [`Planning now: ${asked}. Then the storyboard pictures it changes are redrawn.`, BROLL_WAIT];
}

const BROLL_WAIT = "Wait for it to finish before you change another shot or approve the storyboard.";

export async function brollFlow(runId: string, json: boolean, deps: VideoDeps): Promise<FlowResult> {
  const res = await deps.get(`${STORYBOARD_PATH}?runId=${encodeURIComponent(runId)}`);
  if (!res.ok) return errorResult(res, json);
  if (customerAnswer<CustomerStoryboard>(res.data)) {
    return adminOnlyResult("Changing the B-roll from the CLI isn't open to this key.", json);
  }
  const gate = res.data as BrollGate;
  if (gate.broll !== true) {
    if (json) return { code: 0, lines: [JSON.stringify({ runId, broll: false })] };
    return { code: 0, lines: ["This video was made without B-roll, so there are no B-roll shots to change."] };
  }
  const shots = gate.brollShots ?? [];
  const scriptLines = gate.scriptLines ?? [];
  const edit = gate.brollEdit ?? null;
  const now = deps.now();
  const planning =
    !!edit && edit.error === undefined && !edit.landed && now - edit.requestedAt < BROLL_EDIT_STALE_MS;
  if (json) {
    return {
      code: 0,
      lines: [JSON.stringify({ runId, broll: true, planning, brollEdit: edit, brollShots: shots, scriptLines })],
    };
  }
  if (scriptLines.length === 0) {
    return {
      code: 0,
      lines: [
        "The storyboard isn't finished yet, so there are no B-roll shots to change yet.",
        `Check where it is: exodus video status ${runId}`,
      ],
    };
  }

  const lines = brollEditLines(edit, now);
  if (lines.length > 0) lines.push("");
  lines.push("B-roll shots");
  if (shots.length === 0) lines.push("  None yet.");
  for (const shot of shots) {
    lines.push(`  Scene ${shot.sceneIndex}, on line ${shot.lineId}, ${seconds(shot.plannedSec)}: "${shot.covers}"`);
  }
  lines.push("", "Script lines (pick one by its id)");
  for (const line of scriptLines) {
    lines.push(`  ${line.lineId}  ${line.speakerId ?? "narrator"}: ${line.text}`);
  }
  lines.push("");
  if (planning) {
    lines.push(`Check again: exodus video broll ${runId}`);
  } else {
    lines.push(
      `Add a shot:    exodus video broll add ${runId} --line <id> --note "what it shows"`,
      `Move a shot:   exodus video broll move ${runId} --scene <n> --line <id>`,
      `Remove a shot: exodus video broll remove ${runId} --scene <n>`,
    );
  }
  return { code: 0, lines };
}

export async function brollEditFlow(
  runId: string,
  edit: BrollEditAsk,
  json: boolean,
  deps: VideoDeps,
): Promise<FlowResult> {
  const res = await deps.post(BROLL_PATH, { runId, ...edit });
  if (!res.ok) return errorResult(res, json);
  // #3928: a remove redraws too, so it says to wait just as an add or a move does.
  const said =
    edit.op === "remove"
      ? `B-roll scene ${edit.sceneIndex} is gone. The storyboard pictures it changes are being redrawn.`
      : `${
          edit.op === "add"
            ? `Planning a B-roll shot on line ${edit.lineId}.`
            : `Moving B-roll scene ${edit.sceneIndex} to line ${edit.lineId}.`
        } Then the storyboard pictures it changes are redrawn.`;
  if (json) {
    return { code: 0, lines: [JSON.stringify({ runId, ...(res.data as object), message: `${said} ${BROLL_WAIT}` })] };
  }
  return {
    code: 0,
    lines: [
      said,
      BROLL_WAIT,
      `Check on it: exodus video broll ${runId}`,
      `See the pictures: exodus video storyboard ${runId}`,
    ],
  };
}

export type ClipRedoPlan =
  | { ok: true; nodeId: string; sceneIndex: number; attempt: number; warnings: string[] }
  | { ok: false; reason: string };

export interface ClipRedoTarget {
  sceneIndex: number;
  nodeId?: string;
}

// #1856: guidance before the redo, not a second verdict. The server decides at
// approve time whether the uploaded cut is out of date, and this names the one
// flag that gets past that refusal.
const UPLOADED_CUT_WARNING =
  "The cut you already uploaded will not include the new clip. If this redo replaces the clip, " +
  "exodus video approve stops until you pull the pieces again, re-cut and upload again, " +
  "or pass --approve-stale-cut to deliver the cut you uploaded as it is.";

/**
 * #1851: decide a clip redo before anything is enqueued. The server's
 * `getSceneRetryContext` is the authority and its refusals are printed verbatim;
 * this mirrors its rules so the usual mistakes (a clip that is already being
 * redone, a step still rendering its other scenes, a finished clip on a run that
 * is nowhere near its final watch) cost a read rather than a queued task and a
 * silent no-op. A delivered ad is left to the server: the run payload carries no
 * approval stamp, and a done `final` row does not prove one.
 */
export function planClipRedo(
  run: VideoRun,
  items: NodeItem[],
  target: ClipRedoTarget,
): ClipRedoPlan {
  const stop = classifyRun(run);
  const found = findClipRow(run, items, target);
  if ("reason" in found) return { ok: false, reason: found.reason };
  const { row, uploadedCut } = found;

  // #1870: a redo the server has called dead is a failure nobody recorded, and
  // the server retries it like one whatever the run is parked at.
  const redoable =
    row.status === "failed" ||
    row.staleClaim === true ||
    (row.status === "done" &&
      (row.flagged === true ||
        stop.at === "final-watch" ||
        // Stop 4: the pilot clip is redone while the run waits after it. The
        // server admits it (the pilot parks at the final-watch step).
        (stop.at === "pilot" && stop.sceneIndexes.includes(target.sceneIndex)) ||
        // #2616: still parked at the final watch while the automatic redo lands.
        (stop.at === "running" && stop.autoRedoScenes !== undefined)));
  if (!redoable) {
    if (row.status === "done") {
      return {
        ok: false,
        reason:
          `Scene ${target.sceneIndex}'s clip is finished and nothing flagged it. A finished clip ` +
          "can only be redone while the run is waiting for the final cut.",
      };
    }
    const word = ITEM_STATUS_WORD[row.status] ?? row.status;
    return {
      ok: false,
      reason: `Scene ${target.sceneIndex}'s clip is ${word}, so there is nothing to redo yet.`,
    };
  }

  return {
    ok: true,
    nodeId: row.nodeId,
    sceneIndex: target.sceneIndex,
    attempt: row.attempt ?? 0,
    warnings: uploadedCut ? [UPLOADED_CUT_WARNING] : [],
  };
}

/** The one clip row a redo names, or why it cannot be worked on right now. The
 *  rules both kinds of redo share: the row exists on exactly one step, that step
 *  has finished, and nobody is already redoing the scene. */
function findClipRow(
  run: VideoRun,
  items: NodeItem[],
  target: ClipRedoTarget,
): { row: NodeItem; uploadedCut: boolean } | { reason: string } {
  const uploadedCut = hasAttachedCut(items);

  const rows = items.filter(
    (i) =>
      i.itemKind === "clip" &&
      i.sceneIndex === target.sceneIndex &&
      (target.nodeId === undefined || i.nodeId === target.nodeId),
  );
  if (rows.length === 0) {
    return { reason: `Scene ${target.sceneIndex} has no clip to redo.` };
  }
  const nodeIds = [...new Set(rows.map((r) => r.nodeId))];
  if (nodeIds.length > 1) {
    return {
      reason:
        `Scene ${target.sceneIndex} has a clip on more than one step (${nodeIds.join(", ")}), ` +
        "so say which one: --node <nodeId>.",
    };
  }
  const row = rows[0];

  const node = run.nodes.find((n) => n.nodeId === row.nodeId);
  if (node?.status === "running") {
    return {
      reason:
        `The "${row.nodeId}" step is still making other scenes. Try again once it has finished ` +
        `(exodus video status ${run._id}).`,
    };
  }
  if (node && node.status !== "done") {
    return {
      reason:
        `The "${row.nodeId}" step did not finish (it is "${node.status}"), ` +
        "and one clip can only be redone on a step that finished.",
    };
  }
  if (row.status === "running" && row.staleClaim !== true) {
    return { reason: `Scene ${target.sceneIndex} is already being redone.` };
  }
  return { row, uploadedCut };
}

/** How one clip redo is steered. `voiceFirst` (#2299) records the line first. */
export interface ClipRedoOptions {
  note?: string;
  voiceFirst?: boolean;
}

export async function retryClipFlow(
  runId: string,
  target: ClipRedoTarget,
  { note, voiceFirst = false }: ClipRedoOptions,
  json: boolean,
  deps: VideoDeps,
): Promise<FlowResult> {
  const runRes = await deps.get(`${RUN_PATH}?runId=${encodeURIComponent(runId)}`);
  if (!runRes.ok) return errorResult(runRes, json);
  if (customerAnswer<CustomerRun>(runRes.data)) {
    // #4761: a member makes a scene's clip again with Try again on the video's page, which shows its price first.
    return adminOnlyResult(
      "Redoing a finished clip from here is for admins. To redo a scene's picture while your storyboard waits for " +
        `you, run exodus video retry-frame ${runId} --scene <n>. Where the video's page offers Try again on a scene, ` +
        `it films that clip again and shows the price first: ${customerRunPage(deps.dashboardUrl, runId)}`,
      json,
    );
  }
  const run = asVideoRun(runRes.data);

  const itemsRes = await deps.get(`${ITEMS_PATH}?runId=${encodeURIComponent(runId)}`);
  if (!itemsRes.ok) return errorResult(itemsRes, json);
  const items = (itemsRes.data as { items?: NodeItem[] }).items ?? [];

  const plan = planClipRedo(run, items, target);
  if (!plan.ok) {
    return {
      code: 1,
      lines: json ? [JSON.stringify({ ok: false, error: plan.reason })] : [plan.reason],
    };
  }

  const res = await deps.post(voiceFirst ? SCENE_VOICE_FIRST_PATH : SCENE_RETRY_PATH, {
    runId,
    nodeId: plan.nodeId,
    sceneIndex: plan.sceneIndex,
    ...(note ? { note } : {}),
  });
  // Never fall back to /scene/retry: that buys the ordinary redo instead.
  if (voiceFirst && missingRouteLine(res, "exodus video retry-clip --voice-first")) {
    return {
      code: 1,
      lines: json
        ? [JSON.stringify({ ok: false, status: 404, error: VOICE_FIRST_NOT_ON_THIS_SERVER })]
        : [VOICE_FIRST_NOT_ON_THIS_SERVER],
    };
  }
  if (!res.ok) return errorResult(res, json);
  const triggerRunId = (res.data as { triggerRunId?: string }).triggerRunId;
  const review = reviewUrl(deps.dashboardUrl, run);

  if (json) {
    return {
      code: 0,
      lines: [
        JSON.stringify({
          ok: true,
          runId,
          nodeId: plan.nodeId,
          sceneIndex: plan.sceneIndex,
          triggerRunId,
          attemptBefore: plan.attempt,
          reviewUrl: review,
          warnings: plan.warnings,
          ...(note ? { note } : {}),
          ...(voiceFirst ? { voiceMode: "voice-first" } : {}),
        }),
      ],
    };
  }
  return {
    code: 0,
    lines: [
      voiceFirst
        ? `Redoing scene ${plan.sceneIndex}'s clip on ${plan.nodeId}, voice first: the line is ` +
          "recorded in the character's own voice, then the clip is made to match it. " +
          "If the line has a made-up name the recorded voice can't say, the clip may be made " +
          `the usual way instead, and exodus video status ${runId} will say so.`
        : `Redoing scene ${plan.sceneIndex}'s clip on ${plan.nodeId}.`,
      `triggerRunId: ${triggerRunId ?? "-"}`,
      ...(voiceFirst
        ? [
            "Every other scene stays as it is, and so do the pictures and the script.",
            "A speaking character with no voice yet gets one picked and saved for the whole run.",
          ]
        : ["Every other scene stays as it is, and so do the pictures, the voices and the script."]),
      ...(note
        ? ["Your note steers how this clip moves. It never changes the words that are spoken."]
        : []),
      `Watch it land: exodus video status ${runId}`,
      `Review the run: ${review}`,
      ...plan.warnings,
    ],
  };
}

/** Has this clip's file already been changed by the voice pass? The pass works on
 *  the video model's own file, so a clip it has touched cannot go through again. */
function clipIsStillRaw(item: NodeItem): boolean {
  const a = item.artifact;
  return (
    // #1870: a stopped voice redo never let go of the clip it was working on,
    // so that clip is still the generator's own and still re-performable.
    (item.status === "done" || item.staleClaim === true) &&
    a?.type === "video" &&
    a.revoiced !== true &&
    a.speechTrimmed !== true &&
    a.tailTrimmed !== true
  );
}

/**
 * What a clip's checks say when its voice should have been changed and was not.
 * `speech-check-skipped` is deliberately NOT here: it also lands on clips whose
 * audio the render or a later step owns, where there is no voice change to redo
 * and a pass would bill a transcription to change nothing.
 */
// #4755: "voice-kept-for-words" (video/lib/redubWords.ts REDUB_KEPT_VOICE_CODE): every voice change changed the words.
const VOICE_NOT_CHANGED_CODES = new Set(["voice-unpinned", "voice-not-applied", "voice-kept-for-words"]);

/**
 * #1888: the voice paths the server refuses a redo on, mirroring its
 * `VOICE_PATH_NEEDS[path].pins === "never-heard"` test. The sheet's other two
 * fields answer different questions and would both be wrong here:
 * `usesElevenLabs` is true on a described run that still bills for narration,
 * and `treatment.kind` follows `revoicesAfterRender`, which calls
 * lipsync-retarget render-owned even though a redo there is allowed.
 */
export const VOICE_PATHS_NEVER_HEARD = new Set(["native-prompt", "omni-audio-ids", "gemini-direct"]);

/**
 * #1888: the run-level twin of the server's per-scene refusal, for the one
 * caller that never reaches the route to hear it. Null when the sheet cannot be
 * read or the run's path allows a redo, so a harmless "nothing to do" is never
 * turned into an error.
 */
async function neverHeardRunLine(runId: string, deps: VideoDeps): Promise<string | null> {
  // `get` is a bare fetch and rejects on a dropped connection. This read only
  // picks the wording of a no-op, so it must never be what fails the command.
  const res = await deps
    .get(`${VOICES_PATH}?runId=${encodeURIComponent(runId)}`)
    .catch(() => null);
  if (!res?.ok) return null;
  const path = (res.data as { treatment?: { path?: string | null } } | null)?.treatment?.path;
  if (typeof path !== "string" || !VOICE_PATHS_NEVER_HEARD.has(path)) return null;
  return (
    `This run's clips are not voiced by ElevenLabs — the "${path}" way settles each voice as ` +
    "the clip is rendered — so no clip on this run has a voice pass to redo. Nothing was queued " +
    "and nothing was spent. To make a clip again from scratch, redo the clip instead."
  );
}

/**
 * #1858: decide a voice-only redo before anything is queued. Mirrors the
 * server's rule the way `planClipRedo` mirrors its own: a finished clip whose
 * file is still the video model's own. The server stays the authority.
 */
export function planClipRevoice(
  run: VideoRun,
  items: NodeItem[],
  target: ClipRedoTarget,
): ClipRedoPlan {
  const found = findClipRow(run, items, target);
  if ("reason" in found) return { ok: false, reason: found.reason };
  const { row, uploadedCut } = found;
  const remake = `To make the clip again from scratch: exodus video retry-clip ${run._id} --scene ${target.sceneIndex}`;

  if ((row.status !== "done" && row.staleClaim !== true) || row.artifact?.type !== "video") {
    return {
      ok: false,
      reason: `Scene ${target.sceneIndex} has no finished clip, so there is no voice to redo. ${remake}`,
    };
  }
  if (!clipIsStillRaw(row)) {
    return {
      ok: false,
      reason:
        `Scene ${target.sceneIndex}'s clip has already been through the voice pass, ` +
        `so it cannot go through it again. ${remake}`,
    };
  }
  return {
    ok: true,
    nodeId: row.nodeId,
    sceneIndex: target.sceneIndex,
    attempt: row.attempt ?? 0,
    warnings: uploadedCut ? [UPLOADED_CUT_WARNING] : [],
  };
}

export type RevoiceTarget = ClipRedoTarget | { all: true };

/** "Scene 3", "Scenes 3 and 4", "Scenes 3, 4 and 9". */
function sceneListWords(sceneIndexes: number[]): string {
  if (sceneIndexes.length === 1) return `Scene ${sceneIndexes[0]}`;
  return `Scenes ${sceneIndexes.slice(0, -1).join(", ")} and ${sceneIndexes[sceneIndexes.length - 1]}`;
}

type RevoiceSceneResult =
  | { sceneIndex: number; nodeId?: string; ok: true; triggerRunId?: string }
  | { sceneIndex: number; nodeId?: string; ok: false; error: string };

/** COP-277: what an older server, with no keep route, leaves the member: the page's own button. */
const KEEP_NOT_ON_THIS_SERVER = "This Exodus server cannot keep a scene from the command line yet, so nothing changed. Keep it on the video's page:";

/**
 * COP-277: `exodus video keep <runId> --scene <n>`, the run page's "Use scene N as-is": the clip the scene's checks
 * flagged is kept as it is, for an admin or for a beta tester on their own video, behind the page's own gate. It
 * orders nothing. A keep that answers the last scene the app's cut was held for starts that cut (the server's).
 */
export async function keepFlow(runId: string, sceneIndex: number, json: boolean, deps: VideoDeps): Promise<FlowResult> {
  const res = await deps.post(KEEP_SCENE_PATH, { runId, sceneIndex });
  if (missingRouteLine(res, "exodus video keep")) {
    const line = `${KEEP_NOT_ON_THIS_SERVER} ${customerRunPage(deps.dashboardUrl, runId)}`;
    return { code: 1, lines: json ? [JSON.stringify({ ok: false, status: 404, error: line })] : [line] };
  }
  if (!res.ok) return errorResult(res, json);
  // COP-273 P10 fix (held page 2, R1): on a run filmed in calls the server keeps the call's other flagged scenes with
  // this one and says which, in its own sentence; that sentence is printed as sent.
  const data = res.data as { keptScenes?: unknown; sentence?: unknown } | null;
  const keptScenes = Array.isArray(data?.keptScenes) && data.keptScenes.every((n) => typeof n === "number") ? (data.keptScenes as number[]) : null;
  const sentence = keptScenes && typeof data?.sentence === "string" ? data.sentence : null;
  if (json) return { code: 0, lines: [JSON.stringify({ ok: true, runId, sceneIndex, ...(sentence && keptScenes ? { keptScenes } : {}) })] };
  if (sentence) {
    return {
      code: 0,
      lines: [sentence, "If the final video was waiting on these scenes alone, the app makes it now.", `See where it stands: exodus video status ${runId}`],
    };
  }
  return {
    code: 0,
    lines: [
      `Kept scene ${sceneIndex} as it is. Nothing was ordered.`,
      "If the final video was waiting on this scene alone, the app makes it now.",
      `See where it stands: exodus video status ${runId}`,
    ],
  };
}

/** COP-384: what an older server, with no drop route, leaves the member: the page's own button. */
const DROP_SHOT_NOT_ON_THIS_SERVER = "This Exodus server cannot drop an extra shot from the command line yet, so nothing changed. Drop it on the video's page:";

/**
 * COP-384: `exodus video drop-shot <runId> --shot <n>`, the run page's "Drop" beside one of the extra shots a One-take
 * board planned, while the video waits at its storyboard: the shot is neither drawn nor filmed, and the cut lays none in
 * its place. It orders nothing.
 */
export async function dropShotFlow(runId: string, shot: number, json: boolean, deps: VideoDeps): Promise<FlowResult> {
  const res = await deps.post(EXTRA_SHOT_PATH, { runId, shot });
  if (missingRouteLine(res, "exodus video drop-shot")) {
    const line = `${DROP_SHOT_NOT_ON_THIS_SERVER} ${customerRunPage(deps.dashboardUrl, runId)}`;
    return { code: 1, lines: json ? [JSON.stringify({ ok: false, status: 404, error: line })] : [line] };
  }
  if (!res.ok) return errorResult(res, json);
  if (json) return { code: 0, lines: [JSON.stringify({ ok: true, runId, shot })] };
  return {
    code: 0,
    lines: [`Extra shot ${shot} dropped. It won't be made, and nothing was ordered.`, `See the rest: exodus video status ${runId}`],
  };
}

/**
 * B-roll, inserts and overlays: the plan's code `--items <code>` sends, as `exodus video storyboard` printed it;
 * undefined when none was typed, "bad" for anything else. The last one typed wins.
 */
export function itemsCodeOf(occurrences: readonly FlagOccurrence[]): string | undefined | "bad" {
  const typed = occurrences.filter((occurrence) => occurrence.flag === "items");
  if (typed.length === 0) return undefined;
  const value = typed[typed.length - 1].value?.trim().toLowerCase();
  return value !== undefined && /^[0-9a-f]{16}$/.test(value) ? value : "bad";
}

/**
 * The server's refusals of an approve that carries no code, or a code the plan no longer has (convex/cutawayGate.ts
 * CUTAWAY_APPROVE_NEEDS_CODE and CUTAWAY_PLAN_CHANGED, word for word; a test holds them equal). The CLI prints the
 * server's sentence whole and adds only where the list and its code are printed.
 */
export const ITEMS_CODE_REFUSALS = [
  "Update Exodus to see this storyboard's plan of b-roll, inserts and overlays (in development, untested), then approve.",
  "This plan of b-roll, inserts and overlays (in development, untested) changed since you read it. Read it again, then drop or approve.",
] as const;

/**
 * The route codes the server answers those two refusals with (convex/cutawayGate.ts CUTAWAY_NEEDS_CODE_ROUTE_CODE and
 * CUTAWAY_PLAN_CHANGED_ROUTE_CODE; a test holds them equal).
 */
export const ITEMS_CODE_REFUSAL_CODES = ["CUTAWAY_APPROVE_NEEDS_CODE", "CUTAWAY_PLAN_CHANGED"] as const;

/**
 * Whether a refused approve or drop asks for the plan's code: by the route's code, or, from a server that answers both
 * with BAD_REQUEST, by the server's sentence.
 */
function asksForItemsCode(res: ApiResponse<unknown>, only?: "needs"): boolean {
  const pairs = ITEMS_CODE_REFUSAL_CODES.map((code, i) => [code, ITEMS_CODE_REFUSALS[i]] as const).slice(0, only === "needs" ? 1 : 2);
  const code = (res.data as { error?: { code?: unknown } } | null)?.error?.code;
  const message = videoApiError(res);
  return pairs.some(([routeCode, sentence]) => code === routeCode || message.includes(sentence));
}

/** What this CLI says in place of the server's "Update Exodus" refusal, since it prints the plan and its code. */
export const ITEMS_CODE_NEEDED =
  "Nothing was approved: this storyboard lists b-roll, inserts and overlays (in development, untested), and the approve needs the code printed under them.";

/** What an older server, with no drop route for the plan's items, leaves the member. */
const DROP_ITEM_NOT_ON_THIS_SERVER = "This Exodus server cannot drop an item of the plan yet, so nothing changed. Drop it on the video's page:";

/**
 * B-roll, inserts and overlays (in development, untested): `exodus video drop-item <runId> --item <n> --items <code>`,
 * the run page's "Drop" beside one item of the plan, while the video waits at its storyboard. It reads the storyboard
 * for the key of item n (the number it printed), then sends that key with the code the member typed; the server
 * refuses a code that is not the plan's now, so a plan made again since drops nothing. It orders and refunds nothing.
 * It hands out the new code only when the code typed is the code of the list it just read, so the member never gets a
 * code for a list they did not read; an item the list shows dropped already is said so, and nothing is posted.
 */
export async function dropItemFlow(runId: string, item: number, itemsCode: string, json: boolean, deps: VideoDeps): Promise<FlowResult> {
  const read = await deps.get(`${STORYBOARD_PATH}?runId=${encodeURIComponent(runId)}`);
  if (!read.ok) return errorResult(read, json);
  const board = read.data as { cutaways?: StopCutaways; cutawaysUnread?: string } | null;
  const list = board?.cutaways;
  const refuse = (line: string): FlowResult => ({ code: 1, lines: json ? [JSON.stringify({ ok: false, error: line })] : [line] });
  // A plan that cannot be read has nothing to drop: the server's own sentence says so.
  if (!list && board?.cutawaysUnread) return refuse(board.cutawaysUnread);
  if (!list) return refuse(`This video's storyboard lists no b-roll, inserts or overlays (in development, untested), so nothing changed. Read it: exodus video storyboard ${runId}`);
  const row = list.rows.find((one) => one.n === item);
  if (!row) return refuse(`This plan has no item ${item}, so nothing changed. Read it again: exodus video storyboard ${runId}`);
  const readFirst = `Read the plan before you approve: exodus video storyboard ${runId}`;
  // A code that is not the list's now (another drop came first, or the plan was made again) is said stale, never
  // "dropped already" (Neon, landing review): the server refuses that code too.
  if (row.dropped && itemsCode !== list.code) {
    const line = ITEMS_CODE_REFUSALS[1];
    const read = `Read the plan and its code: exodus video storyboard ${runId}`;
    return { code: 1, lines: json ? [JSON.stringify({ ok: false, error: line })] : [line, read] };
  }
  if (row.dropped) {
    const line = `Item ${item} is dropped already, so nothing changed. ${readFirst}`;
    return { code: 0, lines: json ? [JSON.stringify({ ok: true, runId, item, dropped: "already" })] : [line] };
  }
  const res = await deps.post(CUTAWAY_PATH, { runId, key: row.key, items: itemsCode });
  if (missingRouteLine(res, "exodus video drop-item")) {
    const line = `${DROP_ITEM_NOT_ON_THIS_SERVER} ${customerRunPage(deps.dashboardUrl, runId)}`;
    return { code: 1, lines: json ? [JSON.stringify({ ok: false, status: 404, error: line })] : [line] };
  }
  if (!res.ok) {
    const refused = errorResult(res, json);
    // A code the plan no longer has: the storyboard prints the list and its code today.
    return !json && asksForItemsCode(res) ? { ...refused, lines: [...refused.lines, `Read the plan and its code: exodus video storyboard ${runId}`] } : refused;
  }
  const code = (res.data as { code?: unknown } | null)?.code;
  // The new code is the member's only when the code they typed is the code of the list read just now.
  const newCode = typeof code === "string" && itemsCode === list.code ? code : undefined;
  if (json) return { code: 0, lines: [JSON.stringify({ ok: true, runId, item, ...(newCode ? { code: newCode } : {}) })] };
  return {
    code: 0,
    lines: [
      `Item ${item} dropped. It won't be made, and nothing was ordered.`,
      ...(newCode
        ? [`The plan's code is now ${newCode}.`, `Approve with: exodus video approve ${runId} --items ${newCode}`, `See the rest: exodus video storyboard ${runId}`]
        : [readFirst]),
    ],
  };
}

/** COP-393: what an older server, with no drop route, leaves the member: the page's own button. */
// Landing review (Opus): such a server has no Drop on the page either, so the one way to keep the card out is to stop.
const DROP_CARD_NOT_ON_THIS_SERVER = "This Exodus server cannot drop the end card yet, so nothing changed. To keep the card out of the video, stop this video on its page before you approve:";

/**
 * COP-393: `exodus video drop-card <runId>`, the run page's "Drop" in the END CARD block, while the video waits at its
 * storyboard: the card is marked dropped on the board and on its record, and the cut lays none, so the video ends on the
 * last word. It orders and refunds nothing. A card dropped already is no error.
 */
export async function dropCardFlow(runId: string, json: boolean, deps: VideoDeps): Promise<FlowResult> {
  const res = await deps.post(END_CARD_PATH, { runId });
  if (missingRouteLine(res, "exodus video drop-card")) {
    const line = `${DROP_CARD_NOT_ON_THIS_SERVER} ${customerRunPage(deps.dashboardUrl, runId)}`;
    return { code: 1, lines: json ? [JSON.stringify({ ok: false, status: 404, error: line })] : [line] };
  }
  if (!res.ok) return errorResult(res, json);
  if (json) return { code: 0, lines: [JSON.stringify({ ok: true, runId })] };
  return {
    code: 0,
    lines: ["End card dropped. The video ends on the last word, and nothing was ordered.", `See the rest: exodus video status ${runId}`],
  };
}

/** #4582: what an older server, with no answer route, leaves the member: the page's own buttons. */
const SPEND_ANSWER_NOT_ON_THIS_SERVER = "This Exodus server cannot take this answer from the command line, so nothing changed. Answer on the video's page:";

/**
 * #4582: `exodus video keep-going <runId>` / `exodus video stop-here <runId>`, the run page's two buttons when a
 * regular video reached the estimate it showed before the start. Run only on the member's own answer.
 */
export async function spendAnswerFlow(runId: string, answer: "go" | "stop", json: boolean, deps: VideoDeps): Promise<FlowResult> {
  const res = await deps.post(SPEND_ANSWER_PATH, { runId, answer });
  if (missingRouteLine(res, answer === "go" ? "exodus video keep-going" : "exodus video stop-here")) {
    const line = `${SPEND_ANSWER_NOT_ON_THIS_SERVER} ${customerRunPage(deps.dashboardUrl, runId)}`;
    return { code: 1, lines: json ? [JSON.stringify({ ok: false, status: 404, error: line })] : [line] };
  }
  if (!res.ok) return errorResult(res, json);
  const clearedToUsd = (res.data as { clearedToUsd?: unknown } | null)?.clearedToUsd;
  if (json) return { code: 0, lines: [JSON.stringify({ ok: true, runId, answer, ...(typeof clearedToUsd === "number" ? { clearedToUsd } : {}) })] };
  return {
    code: 0,
    lines: [
      answer === "go"
        ? typeof clearedToUsd === "number"
          ? `Keeping going. It will ask again before it spends past $${clearedToUsd.toFixed(2)}.`
          : "Keeping going."
        : "Stopped at the estimate. The app films nothing more on its own. Every scene with a clip is kept.",
      `See where it stands: exodus video status ${runId}`,
    ],
  };
}

/** One request per scene, so one scene's refusal never costs the others. */
export async function revoiceFlow(
  runId: string,
  target: RevoiceTarget,
  json: boolean,
  deps: VideoDeps,
): Promise<FlowResult> {
  const runRes = await deps.get(`${RUN_PATH}?runId=${encodeURIComponent(runId)}`);
  if (!runRes.ok) return errorResult(runRes, json);
  if (customerAnswer<CustomerRun>(runRes.data)) {
    // #4755: a member may change the voice again on a scene held because its voice change kept changing its words;
    // the server finds the scene's clip itself. Nothing is filmed. #4963: the scene's own clip says how it is held,
    // also while the video still films and lists no held scenes; the server answers a press that has to wait.
    const customer = runRes.data as CustomerRun;
    const refuse = (line: string) => adminOnlyResult(line, json);
    if ("all" in target) return refuse("exodus video revoice --all is for admins. Name one scene: exodus video revoice <video> --scene <n>");
    const n = target.sceneIndex;
    const listed = [...(customer.cutHeldScenes ?? []), ...(customer.waitingScenes ?? [])].find((s) => s.sceneIndex === n);
    const scene = customer.scenes?.find((s) => s.sceneIndex === n);
    if (customer.scenes && !scene && !listed) return refuse(`This video has no scene ${n}.`);
    // #4955: a scene that also failed another check can't be finished by its voice change alone.
    if (listed?.voiceToo || scene?.clip?.voiceHeldToo) {
      return refuse(
        `Scene ${n} also failed another check, so changing its voice again wouldn't finish it. Try ` +
          "again on the video's page films a new take and changes its voice too, and shows the price first: " +
          customerRunPage(deps.dashboardUrl, runId),
      );
    }
    if (scene?.clip?.voiceRetrying) {
      return refuse(`Scene ${n}'s voice is being changed again right now; nothing is filmed. Watch it land: exodus video status ${runId}`);
    }
    if (!listed?.voice && !scene?.clip?.voiceRetry) {
      return refuse(`Scene ${n} isn't held for its voice change, so there is no voice change to try again. Nothing was started.`);
    }
    const held = { sceneIndex: n };
    const res = await deps.post(SCENE_REVOICE_PATH, { runId, sceneIndex: held.sceneIndex });
    if (!res.ok) return errorResult(res, json);
    const line =
      `Scene ${held.sceneIndex}: changing its voice again. Nothing is filmed; ${VOICE_RETRY_COST} (ElevenLabs bills ` +
      "the voice change and its listens to your own key).";
    return {
      code: 0,
      lines: json
        ? [JSON.stringify({ ok: true, runId, scenes: [{ sceneIndex: held.sceneIndex, ok: true }] })]
        : [line, `Watch it land: exodus video status ${runId}`],
    };
  }
  const run = asVideoRun(runRes.data);

  const itemsRes = await deps.get(`${ITEMS_PATH}?runId=${encodeURIComponent(runId)}`);
  if (!itemsRes.ok) return errorResult(itemsRes, json);
  const items = (itemsRes.data as { items?: NodeItem[] }).items ?? [];

  const targets: ClipRedoTarget[] =
    "all" in target
      ? items
          .filter(
            (i) =>
              i.itemKind === "clip" &&
              clipIsStillRaw(i) &&
              (i.findings ?? []).some((f) => VOICE_NOT_CHANGED_CODES.has(f.code)),
          )
          .sort((a, b) => a.sceneIndex - b.sceneIndex)
          .map((i) => ({ sceneIndex: i.sceneIndex, nodeId: i.nodeId }))
      : [target];

  if (targets.length === 0) {
    const note =
      (await neverHeardRunLine(runId, deps)) ??
      "No clip on this run is waiting for a voice pass, so nothing was started.";
    return {
      code: 0,
      lines: json ? [JSON.stringify({ ok: true, runId, scenes: [], note })] : [note],
    };
  }

  const scenes: RevoiceSceneResult[] = [];
  const warnings = new Set<string>();
  for (const one of targets) {
    const plan = planClipRevoice(run, items, one);
    if (!plan.ok) {
      scenes.push({ sceneIndex: one.sceneIndex, nodeId: one.nodeId, ok: false, error: plan.reason });
      continue;
    }
    const res = await deps.post(SCENE_REVOICE_PATH, {
      runId,
      nodeId: plan.nodeId,
      sceneIndex: plan.sceneIndex,
    });
    // The route itself is missing, which is true of every scene alike. Stop
    // here, and never reach for /scene/retry: that one makes new paid video.
    if (missingRouteLine(res, "exodus video revoice")) {
      return {
        code: 1,
        lines: json
          ? [JSON.stringify({ ok: false, status: 404, error: REVOICE_NOT_ON_THIS_SERVER })]
          : [REVOICE_NOT_ON_THIS_SERVER],
      };
    }
    if (res.ok) {
      plan.warnings.forEach((w) => warnings.add(w));
      scenes.push({
        sceneIndex: plan.sceneIndex,
        nodeId: plan.nodeId,
        ok: true,
        triggerRunId: (res.data as { triggerRunId?: string }).triggerRunId,
      });
      continue;
    }
    scenes.push({
      sceneIndex: plan.sceneIndex,
      nodeId: plan.nodeId,
      ok: false,
      error: videoApiError(res),
    });
  }

  const queued = scenes.filter((r) => r.ok).length;
  const code = scenes.every((r) => r.ok) ? 0 : 1;
  const review = reviewUrl(deps.dashboardUrl, run);
  if (json) {
    return {
      code,
      lines: [
        JSON.stringify({
          ok: code === 0,
          runId,
          scenes,
          reviewUrl: review,
          warnings: [...warnings],
        }),
      ],
    };
  }
  // A refusal about the whole run (no key saved, the ad already delivered) comes
  // back word for word on every scene, so scenes that heard the same sentence
  // share one line, placed where the first of them would have been.
  const refusedWith = new Map<string, number[]>();
  for (const r of scenes) {
    if (!r.ok) refusedWith.set(r.error, [...(refusedWith.get(r.error) ?? []), r.sceneIndex]);
  }
  const sceneLines = scenes.flatMap((r) => {
    if (r.ok) {
      return [
        `Scene ${r.sceneIndex}: redoing the voice on ${r.nodeId}. triggerRunId: ${r.triggerRunId ?? "-"}`,
      ];
    }
    const sharing = refusedWith.get(r.error) ?? [];
    if (sharing[0] !== r.sceneIndex) return [];
    return [`${sceneListWords(sharing)}: not started. ${withoutLinks(r.error)}`];
  });
  if (queued === 0) return { code, lines: sceneLines };
  return {
    code,
    lines: [
      ...sceneLines,
      "The picture in each clip stays exactly as it is. No new video is made.",
      "The words are checked against the script, the clip is trimmed to the speech, and the chosen voice is applied. ElevenLabs bills that to your own key.",
      "If the voice pass cannot finish on a clip, that clip is kept as it was.",
      `Watch them land: exodus video status ${runId}`,
      `Review the run: ${review}`,
      ...warnings,
    ],
  };
}

export interface CastVoiceRow {
  characterId: string;
  name: string;
  /** The voice this character's clips are converted to: their own, else the
   *  run's default (#1858). */
  voice: { voiceId: string; label?: string } | null;
  voiceFrom?: "own-pin" | "planner-pick" | "run-default";
  availability?:
    | { state: "available"; providerName: string }
    | { state: "missing" }
    | { state: "not-checked"; why: string };
  /** #1869: this character's WRITTEN voice, on a run whose video model speaks
   *  the lines itself. Absent when nobody wrote one. */
  description?: string;
  /** #3610: how the voice suits the character's description, when there is
   *  something to say. A clash is worth the member's attention. */
  fit?: { note: string; clash: boolean };
  /** #3234: the catalog voices that suit this character best, best first.
   *  Only on a character who speaks, and only from a server that sends them. */
  catalogPicks?: Array<{ voiceId: string; name: string; fit?: { note: string; clash: boolean } }>;
  spokenScenes: number;
  spokenSeconds: number;
}

export interface CastVoiceSheet {
  runId: string;
  canChange: boolean;
  whyNot?: string;
  cast: CastVoiceRow[];
  narrator: { voiceId: string; label?: string } | null;
  treatment: {
    /**
     * #1869: what happens to a pinned voice, and which setting decided. Both
     * optional to READ — a backend older than #1869 sends neither `path` nor,
     * before it, `kind`, and the sheet then prints only the summary sentence.
     */
    kind?: string;
    path?: string | null;
    /**
     * #1869: whether ANYTHING on this run still goes to ElevenLabs. A run whose
     * cast is voiced by the video model can still have its narration recorded
     * there, and that is the bill. Optional to READ: a backend older than #1869
     * sends nothing and the cost line prints as it always did.
     */
    usesElevenLabs?: boolean;
    summary: string;
    provider: string;
    model: string;
    speedChange: boolean;
    costNote: string;
    usage: { clips: number; seconds: number };
  };
  notices: string[];
  changed?: string[];
}

/** What `--set`, `--clear` and `--from` add up to: the map the route wants. */
export type VoiceMap = Record<string, string | { voiceId: string; label?: string } | null>;

/**
 * Returns null for "just show me", which is what a bare `video voices <runId>`
 * means. `--set`/`--clear` win over `--from`, so a file can be overridden on the
 * spot without editing it.
 */
export function parseVoiceFlags(
  occurrences: FlagOccurrence[],
  readFile: (path: string) => string,
): VoiceMap | null {
  const fromFile: VoiceMap = {};
  const typed: VoiceMap = {};
  let asked = false;

  const valueFor = (occurrence: FlagOccurrence): string => {
    if (occurrence.value === undefined) throw new Error(`--${occurrence.flag} needs a value.`);
    return occurrence.value;
  };

  for (const occurrence of occurrences) {
    if (occurrence.flag === "set") {
      const raw = valueFor(occurrence);
      // Split on the LAST "=" so a character label containing one still parses.
      const eq = raw.lastIndexOf("=");
      if (eq <= 0 || eq === raw.length - 1) {
        throw new Error(
          "--set must look like <character>=<voice>, where the voice is a catalog voice's name " +
            `or an ElevenLabs voice ID, for example --set C1=George (got "${raw}").`,
        );
      }
      typed[raw.slice(0, eq).trim()] = raw.slice(eq + 1).trim();
      asked = true;
    } else if (occurrence.flag === "clear") {
      const raw = valueFor(occurrence);
      if (!raw.trim()) throw new Error("--clear needs a character, for example --clear C1.");
      typed[raw.trim()] = null;
      asked = true;
    } else if (occurrence.flag === "from") {
      const file = valueFor(occurrence);
      let parsed: unknown;
      try {
        parsed = JSON.parse(readFile(file));
      } catch {
        throw new Error(`Could not read ${file} as a list of characters and voice IDs.`);
      }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error(`Could not read ${file} as a list of characters and voice IDs.`);
      }
      Object.assign(fromFile, parsed as VoiceMap);
      asked = true;
    }
  }
  if (!asked) return null;
  // The cast lives on the server, so the only identity known here is the name as
  // typed: a file entry is replaced when a flag names it the same way, whatever
  // the case or spacing. "HOST 2" in the file and --set C2 both reach the server,
  // which refuses the pair by name rather than guessing which one was meant.
  const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const merged: VoiceMap = {};
  for (const [who, choice] of Object.entries(fromFile)) {
    if (!Object.keys(typed).some((t) => sameName(t, who))) merged[who] = choice;
  }
  return { ...merged, ...typed };
}

/** #3234: one voice anyone can pick by name, as the server lists it. */
export interface CatalogVoiceEntry {
  voiceId: string;
  name: string;
  gender: string;
  age: string;
  accent: string;
  qualities: string[];
  characterVoice: boolean;
}

function catalogLines(catalog: CatalogVoiceEntry[]): string[] {
  const width = (pick: (voice: CatalogVoiceEntry) => string) =>
    Math.max(0, ...catalog.map((voice) => pick(voice).length));
  const nameWidth = width((voice) => voice.name);
  const genderWidth = width((voice) => voice.gender);
  const ageWidth = width((voice) => voice.age);
  const accentWidth = width((voice) => voice.accent);
  return [
    "Voices you can pick by name (ElevenLabs voices every account has)",
    ...catalog.map((voice) => {
      const qualities = [...voice.qualities, ...(voice.characterVoice ? ["character voice"] : [])];
      return (
        `  ${voice.name.padEnd(nameWidth)}  ${voice.gender.padEnd(genderWidth)}  ` +
        `${voice.age.padEnd(ageWidth)}  ${voice.accent.padEnd(accentWidth)}  ${qualities.join(", ")}`
      ).trimEnd();
    }),
  ];
}

function catalogPickLines(cast: CastVoiceRow[]): string[] {
  const lines: string[] = [];
  for (const row of cast) {
    if (!row.catalogPicks || row.catalogPicks.length === 0) continue;
    const width = Math.max(...row.catalogPicks.map((pick) => pick.name.length));
    lines.push("", `Best fits for ${row.name} (${row.characterId})`);
    for (const pick of row.catalogPicks) {
      lines.push(`  ${pick.name.padEnd(width)}${pick.fit ? `  ${pick.fit.note}` : ""}`.trimEnd());
    }
  }
  return lines;
}

/**
 * #3234: `video voices --catalog`. The list lives on the server, beside the
 * name lookup `--set` uses, so the two can never disagree.
 */
export async function voiceCatalogFlow(
  runId: string | undefined,
  json: boolean,
  deps: VideoDeps,
): Promise<FlowResult> {
  const query = runId ? `runId=${encodeURIComponent(runId)}&check=none&catalog=1` : "catalog=1";
  const res = await deps.get(`${VOICES_PATH}?${query}`);
  if (!res.ok) return errorResult(res, json);
  const data = (res.data ?? {}) as { catalog?: unknown; cast?: unknown };
  if (!Array.isArray(data.catalog)) {
    return { code: 1, lines: ["This server can't list the voice catalog yet. Voice IDs still work with --set."] };
  }
  if (json) return { code: 0, lines: [JSON.stringify({ ok: true, ...data })] };
  const cast = Array.isArray(data.cast) ? (data.cast as CastVoiceRow[]) : [];
  const set = runId ? `exodus video voices ${runId}` : "exodus video voices <runId>";
  return {
    code: 0,
    lines: [
      ...catalogLines(data.catalog as CatalogVoiceEntry[]),
      ...catalogPickLines(cast),
      "",
      `Pick one by name: ${set} --set <character>=<Name>`,
    ],
  };
}

/** One flow for the one verb: no voices means look, voices means set. */
export async function voicesFlow(
  runId: string,
  voices: VoiceMap | null,
  json: boolean,
  deps: VideoDeps,
): Promise<FlowResult> {
  const res = voices
    ? await deps.post(VOICES_PATH, { runId, voices })
    : await deps.get(`${VOICES_PATH}?runId=${encodeURIComponent(runId)}`);
  if (!res.ok) return errorResult(res, json);
  const customer = customerAnswer<CustomerVoices>(res.data);
  if (customer) {
    return { code: 0, lines: json ? [JSON.stringify(customer)] : customerVoicesLines(customer) };
  }
  const sheet = res.data as CastVoiceSheet;
  if (json) return { code: 0, lines: [JSON.stringify({ ok: true, ...sheet })] };
  return { code: 0, lines: voiceSheetLines(sheet) };
}

function availabilityWords(row: CastVoiceRow): string {
  // #1869: a character with a written voice HAS a voice — it is just not one
  // ElevenLabs holds, so "no voice yet" would be flatly wrong.
  if (!row.voice) return row.description ? "voice written below" : "no voice yet";
  switch (row.availability?.state) {
    case "available":
      return "ElevenLabs has it";
    case "missing":
      return "ElevenLabs does not have it";
    case "not-checked":
      return "not checked just now";
    default:
      return "not checked";
  }
}

/** One character's voice, spelled the same way everywhere it is shown. */
function voiceWords(row: Pick<CastVoiceRow, "voice" | "voiceFrom">): string {
  const voice = row.voice;
  if (!voice) return "—";
  const words = voice.label ? `${voice.label} (${voice.voiceId})` : voice.voiceId;
  if (row.voiceFrom === "run-default") return `${words}, the run's default voice`;
  if (row.voiceFrom === "planner-pick") return `${words}, picked by the planner`;
  return words;
}

/** #3610: why this voice suits the character, or doesn't, as a trailing clause. */
function fitWords(row: Pick<CastVoiceRow, "fit">): string {
  return row.fit ? `  — ${row.fit.note}` : "";
}

export const VOICE_CLASH_HINT =
  'To choose a voice yourself, write "voice: <Name>" on that character\'s CAST line in the script, ' +
  "or launch with --review-storyboard and change it at the storyboard stop.";

/**
 * #3610: the Voices block `video status` prints once the storyboard is made, so
 * a run that approved its own storyboard still says who speaks with what and
 * why. A failed or unreadable read prints nothing: status never fails over it.
 */
async function statusVoiceLines(runId: string, deps: VideoDeps): Promise<string[]> {
  // check=none: skip the ElevenLabs lookup so status never waits on it. An
  // older server ignores it and answers with the lookup done.
  const res = await deps
    .get(`${VOICES_PATH}?runId=${encodeURIComponent(runId)}&check=none`)
    .catch(() => null);
  if (!res?.ok) return [];
  const sheet = (res.data ?? {}) as Partial<CastVoiceSheet>;
  const cast = Array.isArray(sheet.cast) ? sheet.cast : [];
  // COP-345: a voice the server did not check gets no state (it would read "not checked" here and "ElevenLabs has it"
  // on the storyboard), and the command that checks is named: `voices` reads the sheet with the check (voicesFlow).
  const summary = voiceSummaryLines(cast, [], { checkSkipped: true });
  if (summary.length === 0) return [];
  const clash = cast.some((row) => row.fit?.clash === true);
  const unchecked = cast.some((row) => Boolean(row.voice) && row.availability === undefined);
  return [
    "",
    ...summary,
    ...(unchecked ? [`ElevenLabs is not asked here. To check these voices: exodus video voices ${runId}`] : []),
    ...(clash ? [VOICE_CLASH_HINT] : []),
  ];
}

/** #1845: the compact "Voices" block the storyboard stop and the approve receipt
 *  share — one line per character who speaks or already has a voice, then the
 *  sheet's own notices. Empty when there is nothing worth saying. */
function voiceSummaryLines(cast: CastVoiceRow[], notices: string[], opts: { checkSkipped?: boolean } = {}): string[] {
  const rows = cast.filter((row) => row.spokenScenes > 0 || row.voice !== null);
  // A note can arrive with no rows at all (the approve's check could not run),
  // and it must still be read — only the "Voices" heading needs rows under it.
  const width = Math.max(0, ...rows.map((row) => row.name.length));
  const lines = rows.length > 0 ? ["Voices"] : [];
  for (const row of rows) {
    lines.push(
      row.voice
        ? `  ${row.name.padEnd(width)}  →  ${voiceWords(row)}${opts.checkSkipped && row.availability === undefined ? "" : `  ${availabilityWords(row)}`}${fitWords(row)}`
        : `  ${row.name.padEnd(width)}  →  no voice chosen (keeps the generated voice)`,
    );
  }
  for (const notice of notices) lines.push(`Heads-up: ${notice}`);
  return lines;
}

export function voiceSheetLines(sheet: CastVoiceSheet): string[] {
  const lines = [`Voices for run ${sheet.runId}`];
  // #1869: name the way this run makes its voices, when the server says which.
  if (typeof sheet.treatment.path === "string" && sheet.treatment.path !== "") {
    lines.push(`  Treatment: ${sheet.treatment.path}`);
  }
  if (sheet.cast.length === 0) lines.push("  Nobody is in this ad yet.");
  for (const row of sheet.cast) {
    const voice = voiceWords(row);
    lines.push(
      `  ${row.characterId}  ${row.name}  ${voice}  ${availabilityWords(row)}  ` +
        `speaks in ${row.spokenScenes} scene${row.spokenScenes === 1 ? "" : "s"}, ` +
        `about ${row.spokenSeconds}s${fitWords(row)}`,
    );
    // #1869: a written voice is the whole answer on a described run, so it gets
    // its own line rather than being squeezed into the row above.
    if (row.description) lines.push(`      written voice: ${row.description}`);
  }
  if (sheet.narrator) {
    const label = sheet.narrator.label ? `${sheet.narrator.label} ` : "";
    lines.push(`  Narrator  ${label}(${sheet.narrator.voiceId})  set on the workflow, not here`);
  }
  if (sheet.changed) {
    lines.push(
      sheet.changed.length > 0
        ? `Changed: ${sheet.changed.join(", ")}. Pictures and script were not touched.`
        : "Nothing changed — those voices were already set. Pictures and script were not touched.",
    );
  }
  lines.push(`How voices are applied: ${sheet.treatment.summary}${sheet.treatment.speedChange ? "" : " No speed change."}`);
  // #1869 + #1876: `usage` counts only the CAST clips ElevenLabs voices, so the
  // counters are the honest answer when there is at least one of them and this
  // run plays its pinned voices at all. Zero counters beside a real narration
  // bill would read as "this costs nothing", which is what a described run
  // prints and what a lipsync run whose only speaker is the narrator would have
  // printed. An older backend sends no `usesElevenLabs`, and then this prints
  // exactly as it always did.
  const playsPinnedVoices = sheet.treatment.kind !== "render-owns-voice";
  const convertsClips = playsPinnedVoices && sheet.treatment.usage.clips > 0;
  if (convertsClips || sheet.treatment.usesElevenLabs === undefined) {
    lines.push(
      `Cost: billed to your own ElevenLabs key. ${sheet.treatment.costNote} ` +
        `About ${sheet.treatment.usage.seconds} seconds of speech across ` +
        `${sheet.treatment.usage.clips} clips will be converted.`,
    );
  } else if (sheet.treatment.usesElevenLabs) {
    lines.push(
      "Cost: the narration on this run is voiced by ElevenLabs and billed to your own key. " +
        `${sheet.treatment.costNote} The clips themselves are not converted.`,
    );
  }
  for (const notice of sheet.notices) lines.push(notice);
  lines.push(
    sheet.canChange
      ? "You can still change voices until you approve the storyboard."
      : (sheet.whyNot ?? "Voices can no longer be changed on this run."),
  );
  return lines;
}

/** #5059: the CLI's copy of video/lib/sheetFinish.ts SheetMusicState (this package cannot import video/lib). */
export interface SheetMusicState {
  row: "off" | "on";
  /** Absent until the app's cut is the run's film. */
  inAppCut?: boolean;
}

/**
 * #5059: what the saved sheet's Music row did, in one line. `ownCut`: the cut on the run is not the app's, so the music
 * the app would make is in no film; `pulled`: a music file is among the files a pull wrote.
 */
export function sheetMusicLine(music: SheetMusicState, opts: { ownCut?: boolean; pulled?: boolean } = {}): string {
  if (music.row === "off") return "music: off (the sheet's Music row is off)";
  const notHere = opts.pulled === false ? "; it is not among the files pulled here" : "";
  if (music.inAppCut === true) return `music: on, made for this video and laid under the voice in the app's cut${notHere}`;
  if (music.inAppCut === false) return "music: on in the sheet, but the app's cut was finished with no music";
  if (opts.ownCut) return "music: on in the sheet, but the cut on the run is not the app's, so it holds only the music laid into it";
  return `music: on, made for this video when the app makes the cut${notHere}`;
}

/** #2247: the bed, then the scenes the video model put music into by itself.
 *  The second is why "music: off" can still need a listen. #5059: a run with
 *  a sheet's Music row says that row in place of a bed it never has. */
function musicLines(manifest: VideoManifest, sheetMusic?: SheetMusicState, ownCut = false): string[] {
  // A bed on the run is music too, so a sheet with Music off says nothing more under it.
  const bed = manifest.musicBed === "on";
  const lines = !sheetMusic
    ? [`music: ${manifest.musicBed}`]
    : [...(bed ? [`music: ${manifest.musicBed}`] : []), ...(bed && sheetMusic.row === "off" ? [] : [sheetMusicLine(sheetMusic, { ownCut, pulled: manifest.music !== null })])];
  if (manifest.musicHeardScenes.length > 0) {
    lines.push(`music heard in scene ${manifest.musicHeardScenes.join(", ")}`);
  }
  return lines;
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

async function customerPullFlow(
  run: CustomerRun,
  dir: string,
  json: boolean,
  deps: VideoDeps,
): Promise<FlowResult> {
  const runId = run.runId;
  const itemsRes = await deps.get(`${ITEMS_PATH}?runId=${encodeURIComponent(runId)}`);
  if (!itemsRes.ok) return errorResult(itemsRes, json);
  const items = customerAnswer<CustomerItems>(itemsRes.data)?.items ?? [];
  const { downloads, manifest } = planCustomerPull(run, items, {
    pulledAt: new Date(deps.now()).toISOString(),
    dashboardUrl: deps.dashboardUrl,
  });

  deps.mkdirp(dir);
  const videoBefore = fingerprintInFolder(dir, manifest.video, deps);
  const failures = (
    await runPool(
      downloads.map((download) => () => downloadWithRetry(download, dir, deps)),
      PULL_CONCURRENCY,
    )
  ).filter((f): f is PullFailure => f !== null);
  // A file that did not land is not in the folder, so the manifest must not point at it.
  const landed = (file: string | null) =>
    file !== null && !failures.some((f) => f.file === file) ? file : null;
  for (const scene of manifest.scenes) {
    scene.clip = landed(scene.clip);
    scene.voice = landed(scene.voice);
  }
  manifest.music = landed(manifest.music);
  manifest.video = landed(manifest.video);
  const manifestPath = path.join(dir, "manifest.json");
  deps.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  const code = failures.length > 0 ? 1 : 0;
  if (json) {
    return { code, lines: [JSON.stringify({ runId, dir, wrote: downloads.length - failures.length + 1, manifest })] };
  }
  if (downloads.length === 0) {
    return {
      code: 0,
      lines: [
        "Nothing to download yet. This video hasn't made any pieces.",
        `Check where it is: exodus video status ${runId}`,
      ],
    };
  }
  return {
    code,
    lines: [
      `Pulled ${downloads.length - failures.length + 1} files into ${dir}`,
      `Every piece is listed in ${manifestPath}.`,
      ...replacedVideoLines(dir, manifest.video, videoBefore, deps),
      ...songCallPullLines(manifest.calls ?? []),
      ...(manifest.video ? [] : ["The finished video isn't ready yet, so only the scene pieces came down."]),
      // #4761: a video waiting on the member says so, and where each scene's finding is.
      ...customerWaitingNote(run),
      ...(failures.length > 0
        ? [
            "",
            `${failures.length} file${failures.length === 1 ? "" : "s"} did not download:`,
            ...failures.map((f) => `  ${f.file}: ${withoutLinks(f.error)}`),
            "Run the same command again to retry.",
          ]
        : []),
      // COP-312: the app cuts every beta tester's video (convex lib/video/autoCut.ts isCustomerVideoRun), so there is
      // never a cut to upload here: a delivered video says so and where its film landed, any other ends above.
      ...(customerDelivered(run) ? ["", deliveredLine(dir, manifest.video)] : []),
    ],
  };
}

/** #4761: under a pull, the scenes the video waits on the member for (the server's list), and where to read why. */
function customerWaitingNote(run: CustomerRun): string[] {
  const scenes = run.cutHeldScenes?.length ? run.cutHeldScenes : run.waitingScenes;
  if (!scenes?.length) return [];
  const names = scenes.map((s) => `scene ${s.sceneIndex}`);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
  return [`Your video waits on you for ${list} first. What each needs: exodus video status ${run.runId}`];
}

/** COP-312: the video is delivered: "ready" (finished, or finishing after its sign-off) and not waiting for one. */
function customerDelivered(run: CustomerRun): boolean {
  return run.stage === "ready" && run.awaitingSignOff !== true;
}

export async function pullFlow(
  runId: string,
  dir: string,
  json: boolean,
  deps: VideoDeps,
): Promise<FlowResult> {
  const runRes = await deps.get(`${RUN_PATH}?runId=${encodeURIComponent(runId)}`);
  if (!runRes.ok) return errorResult(runRes, json);
  const customer = customerAnswer<CustomerRun>(runRes.data);
  if (customer) return customerPullFlow(customer, dir, json, deps);
  const run = asVideoRun(runRes.data);

  const itemsRes = await deps.get(`${ITEMS_PATH}?runId=${encodeURIComponent(runId)}`);
  if (!itemsRes.ok) return errorResult(itemsRes, json);
  const items = (itemsRes.data as { items?: NodeItem[] }).items ?? [];

  const plan = planPull(run, items, {
    pulledAt: new Date(deps.now()).toISOString(),
    dashboardUrl: deps.dashboardUrl,
    ...(deps.piecesOnly ? { piecesOnly: true as const } : {}),
  });

  // COP-273 P4f cut (review B-a S6): an older first-cut in this workspace would cut a call run the old way, silently.
  if (plan.manifest.songCallCut && !cutScriptFitsSongCalls(deps.cutScriptOf?.() ?? null)) {
    const refusal = SONG_CALL_OLD_CUT_SCRIPT.replace("<runId>", runId);
    return { code: 1, lines: [json ? JSON.stringify({ runId, error: refusal }) : refusal] };
  }

  deps.mkdirp(dir);

  // The manifest lands even for a run that has made nothing yet, so `--out` is
  // always a folder something can read rather than sometimes an empty one.
  if (plan.downloads.length === 0 && plan.texts.length === 0) {
    deps.writeFile(path.join(dir, "manifest.json"), `${JSON.stringify(plan.manifest, null, 2)}\n`);
    const lines = [
      "Nothing to pull yet — this run hasn't made any pieces.",
      `Wrote ${path.join(dir, "manifest.json")} anyway, so you can see what it knows.`,
      `Check where it is: exodus video status ${runId}`,
    ];
    return { code: 0, lines: json ? [JSON.stringify({ runId, files: [], manifest: plan.manifest })] : lines };
  }

  for (const text of plan.texts) {
    deps.writeFile(path.join(dir, text.file), text.body);
  }

  const videoBefore = fingerprintInFolder(dir, plan.manifest.video, deps);
  const failures = await runPool(
    plan.downloads.map((download) => () => downloadWithRetry(download, dir, deps)),
    PULL_CONCURRENCY,
  );
  for (const failure of failures) {
    if (failure) markPullFailure(plan.manifest, failure);
  }

  if (run.sourceEditMap === true) plan.manifest.lineage = await pullLineage(runId, dir, deps);
  deps.writeFile(path.join(dir, "manifest.json"), `${JSON.stringify(plan.manifest, null, 2)}\n`);

  const failed = plan.manifest.failed;
  const wrote = plan.downloads.length + plan.texts.length - failed.length + 1 + (plan.manifest.lineage?.file ? 1 : 0);
  if (json) {
    return {
      code: failed.length > 0 ? 1 : 0,
      // #5059: the sheet's Music row beside the manifest, whose `musicBed` stays the bed the cut reads.
      lines: [JSON.stringify({ runId, dir, wrote, manifest: plan.manifest, ...(run.sheetMusic ? { sheetMusic: run.sheetMusic } : {}) })],
    };
  }

  const lines = [
    `Pulled ${wrote} files into ${dir}`,
    `Every piece is indexed in ${path.join(dir, "manifest.json")} — scene numbers there are the run's own.`,
    ...replacedVideoLines(dir, plan.manifest.video, videoBefore, deps),
    ...musicLines(plan.manifest, run.sheetMusic, hasAttachedCut(items) && !hasAppCut(items)),
    ...songCallPullLines(plan.manifest.calls ?? []),
    // COP-273 S5: said, never refused: the clips are the member's, and so is the cut they make of them.
    ...(run.songAsVoice && run.songMissing ? [SONG_MISSING_PULL_LINE] : []),
  ];
  if (plan.manifest.dropped.length > 0) {
    lines.push(
      "",
      `B-roll left out on purpose (no clip; the edit stays on the speaker): scene${plan.manifest.dropped.length === 1 ? "" : "s"} ${plan.manifest.dropped.join(", ")}. Cut with --skip ${plan.manifest.dropped.join(",")}.`,
    );
  }
  for (const sceneIndex of plan.manifest.pendingRedo) {
    lines.push(
      "",
      `Scene ${sceneIndex} is being redone right now; its file will change. Run \`exodus video wait ${runId}\`, then pull again.`,
    );
  }
  const voiceFirst = plan.manifest.scenes.filter((s) => s.voiceMode === "voice-first");
  if (voiceFirst.length > 0) {
    lines.push(
      "",
      `Redone voice first (the line recorded, then the clip made to match it): ` +
        `scene${voiceFirst.length === 1 ? "" : "s"} ${voiceFirst.map((s) => s.sceneIndex).join(", ")}`,
    );
  }
  const redoneUsualWay = plan.manifest.scenes.filter((s) => s.voiceFirstBlockedBy?.length);
  if (redoneUsualWay.length > 0) {
    lines.push("", "Asked for voice first, but redone the usual way:");
    for (const scene of redoneUsualWay) {
      lines.push(`  scene ${scene.sceneIndex}: ${cantSayNames(scene.voiceFirstBlockedBy ?? [])}`);
    }
  }
  const flagged = plan.manifest.scenes.filter((s) => s.flagged);
  if (flagged.length > 0) {
    lines.push(
      "",
      `${flagged.length} clip${flagged.length === 1 ? "" : "s"} came back flagged — usable, but look before you cut:`,
    );
    for (const scene of flagged) {
      lines.push(`  scene ${scene.sceneIndex}: ${scene.findings.map((f) => f.code).join(", ") || "flagged"}`);
    }
  }
  if (failed.length > 0) {
    lines.push("", `${failed.length} file${failed.length === 1 ? "" : "s"} did not download:`);
    for (const failure of failed) lines.push(`  ${failure.file}: ${withoutLinks(failure.error)}`);
    lines.push("Run the same command again to retry just those.");
  }
  // COP-312: the last line follows the run. A delivered run says so and where its film landed (the same reading as
  // status's "Final cut: approved and delivered."); a run the app cuts gets no upload line; any other waits for a cut.
  // #4589 landing review: a cancelled or failed run was not delivered, and the server takes no cut for it.
  if (runStopped(run)) {
    lines.push("", "This run stopped before it was delivered, so no cut can be uploaded to it now.");
  } else if (hasAttachedCut(items) && classifyRun(run).at === "finished") {
    lines.push("", deliveredLine(dir, plan.manifest.video));
  } else if (!appCutsRun(run, items)) {
    lines.push("", `When your cut is ready: exodus video upload ${runId} --file cut.mp4`);
  }
  return { code: failed.length > 0 ? 1 : 0, lines };
}

// ISO/IEC 14496-12 box layout. A box is a 32-bit size then a 4-char type; a
// size of 1 means the real size is a 64-bit value after the type, and 0 means
// "to the end". A full box (mvhd is one) then carries a version byte and three
// flag bytes before its fields, whose widths are what the version selects.
const BOX_HEADER = 8;
const BOX_HEADER_64 = 16;
const FULL_BOX_PREAMBLE = 4;
const MVHD_FIELDS = {
  0: { timescale: 8, duration: 12, end: 16 },
  1: { timescale: 16, duration: 20, end: 28 },
} as const;
// ISO writes all-ones when it does not know the duration. Taken at face value
// that is 49 days, which would be posted to the run as the length of the cut.
const MVHD_UNKNOWN_V0 = 0xffffffff;
const MVHD_UNKNOWN_V1 = 0xffffffffffffffffn;
// A corrupt file can nest containers as deep as its own byte count allows, and
// this walk recurses. Real files nest one level here.
const MAX_BOX_DEPTH = 4;

export function parseMvhdDurationSec(bytes: Uint8Array): number | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const walk = (start: number, end: number, depth: number): number | null => {
    if (depth > MAX_BOX_DEPTH) return null;
    let p = start;
    while (p + BOX_HEADER <= end) {
      let size = view.getUint32(p);
      let header = BOX_HEADER;
      const type = String.fromCharCode(bytes[p + 4], bytes[p + 5], bytes[p + 6], bytes[p + 7]);
      if (size === 1) {
        if (p + BOX_HEADER_64 > end) return null;
        size = Number(view.getBigUint64(p + BOX_HEADER));
        header = BOX_HEADER_64;
      } else if (size === 0) {
        size = end - p;
      }
      if (size < header || p + size > end) return null;
      if (type === "mvhd") {
        const version = bytes[p + header];
        if (version !== 0 && version !== 1) return null;
        const fields = MVHD_FIELDS[version];
        const base = p + header + FULL_BOX_PREAMBLE;
        // Bounded by the box's OWN declared end, so a truncated mvhd reads its
        // timescale off a sibling box instead of returning a plausible lie.
        if (base + fields.end > p + size) return null;
        const timescale = view.getUint32(base + fields.timescale);
        if (timescale === 0) return null;
        if (version === 1) {
          const raw = view.getBigUint64(base + fields.duration);
          if (raw === 0n || raw === MVHD_UNKNOWN_V1) return null;
          return Number(raw) / timescale;
        }
        const raw = view.getUint32(base + fields.duration);
        if (raw === 0 || raw === MVHD_UNKNOWN_V0) return null;
        return raw / timescale;
      }
      if (type === "moov") {
        const found = walk(p + header, p + size, depth + 1);
        if (found !== null) return found;
      }
      p += size;
    }
    return null;
  };
  return walk(0, bytes.byteLength, 0);
}

export const NO_DURATION_MESSAGE =
  "Can't tell how long this cut is.\n" +
  "Install ffmpeg (which brings ffprobe), or pass the length yourself: --duration <seconds>";

const MB = 1024 * 1024;

const UPLOAD_ATTEMPTS = 3;
/** Waits between attempt 1 -> 2 and attempt 2 -> 3. */
const UPLOAD_BACKOFF_MS = [500, 1500];

type UploadStep = "mint" | "store" | "register" | "attach";

const UPLOAD_STEP_LABEL: Record<UploadStep, string> = {
  mint: "asking the server for an upload slot",
  store: "sending the file to storage",
  register: "registering the uploaded file",
  attach: "attaching the cut to the run",
};

/** #1695: a dropped socket makes `fetch` throw, and the thrown error's own
 *  message is always the useless "fetch failed" — the real reason (ECONNRESET,
 *  UND_ERR_SOCKET) sits one or two `cause` levels down, and undici sometimes
 *  nests it. Dig it out so a bug report can name what actually broke. */
export function describeFetchFailure(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const parts: string[] = [];
  let cause: unknown = (err as { cause?: unknown }).cause;
  for (let depth = 0; depth < 2 && cause && typeof cause === "object"; depth++) {
    const level = cause as { code?: unknown; message?: unknown; cause?: unknown };
    const code = typeof level.code === "string" && level.code ? level.code : undefined;
    const message = typeof level.message === "string" && level.message ? level.message : undefined;
    if (code && message) parts.push(`${code}: ${message}`);
    else if (code) parts.push(code);
    else if (message) parts.push(message);
    cause = level.cause;
  }
  return parts.length > 0 ? `${err.message} (${parts.join("; ")})` : err.message;
}

type UploadAttempt<T> =
  | { ok: true; value: T }
  | { ok: false; step: UploadStep; attempts: number; cause: string };

/** #1695: only a THROWN failure is retried. A throw from `fetch` means the
 *  request never got an answer (dropped socket, DNS blip), which a second try
 *  often fixes. A returned non-ok response IS an answer — a 403 says no, and
 *  asking again just gets the same no — so those keep their existing one-shot
 *  error paths untouched. */
async function withUploadRetry<T>(
  step: UploadStep,
  deps: VideoDeps,
  fn: () => Promise<T>,
): Promise<UploadAttempt<T>> {
  let cause = "";
  for (let attempt = 1; attempt <= UPLOAD_ATTEMPTS; attempt++) {
    try {
      return { ok: true, value: await fn() };
    } catch (e) {
      cause = describeFetchFailure(e);
      const wait = UPLOAD_BACKOFF_MS[attempt - 1];
      if (attempt < UPLOAD_ATTEMPTS && wait !== undefined) await deps.sleep(wait);
    }
  }
  return { ok: false, step, attempts: UPLOAD_ATTEMPTS, cause };
}

function uploadRetryResult(
  failed: { step: UploadStep; attempts: number; cause: string },
  json: boolean,
): FlowResult {
  if (json) {
    return {
      code: 1,
      lines: [
        JSON.stringify({
          ok: false,
          step: failed.step,
          attempts: failed.attempts,
          error: failed.cause,
        }),
      ],
    };
  }
  return {
    code: 1,
    lines: [
      `Upload failed while ${UPLOAD_STEP_LABEL[failed.step]} (${failed.attempts} tries): ${failed.cause}`,
      "Check your connection and run the same command again.",
    ],
  };
}

/** #3300: one placement of a scene in the cut, as first-cut's <base>.scenes.json writes it. */
export interface CutScene {
  scene: number;
  startSec: number;
  seconds: number;
}

/** #3300: one spoken word on the cut's timeline, as first-cut's <base>.words.json writes it. */
export interface CutWord {
  text: string;
  start: number;
  end: number;
  scene: number;
}

// The server's caps (convex/lib/video/cutTiming.ts). A sidecar past them is
// left behind, so the cut still uploads.
const CUT_SCENES_MAX = 200;
const CUT_WORDS_MAX = 2000;

const isTime = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;

function cutScene(row: unknown): CutScene | null {
  const r = row as Partial<CutScene> | null;
  return r && Number.isInteger(r.scene) && isTime(r.startSec) && isTime(r.seconds) && r.seconds > 0
    ? { scene: r.scene!, startSec: r.startSec, seconds: r.seconds }
    : null;
}

function cutWord(row: unknown): CutWord | null {
  const r = row as Partial<CutWord> | null;
  return r &&
    typeof r.text === "string" &&
    r.text.trim() !== "" &&
    isTime(r.start) &&
    isTime(r.end) &&
    r.end >= r.start &&
    Number.isInteger(r.scene)
    ? { text: r.text, start: r.start, end: r.end, scene: r.scene! }
    : null;
}

/** Every row of a sidecar, or null when it is missing, malformed, empty or too long. */
function readSidecar<T>(file: string, parse: (row: unknown) => T | null, max: number, deps: VideoDeps): T[] | null {
  let rows: unknown;
  try {
    rows = JSON.parse(deps.readFile(file));
  } catch {
    return null;
  }
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > max) return null;
  const parsed = rows.map(parse);
  return parsed.every((r): r is T => r !== null) ? parsed : null;
}

/**
 * #3300: the timing first-cut wrote beside the cut, for the customer's edit
 * list and editor folder. A hand-edited cut has none, and uploads without it.
 */
/** The member-safe lineage beside a pull's manifest. A server without it, or a failed read, is said, never skipped. */
async function pullLineage(
  runId: string,
  dir: string,
  deps: VideoDeps,
): Promise<NonNullable<VideoManifest["lineage"]>> {
  const res = await deps.get(`${LINEAGE_PATH}?runId=${encodeURIComponent(runId)}`);
  if (!res.ok) {
    return { file: null, reason: res.status === 404 ? LINEAGE_NOT_ON_THIS_SERVER : `could not read it: ${videoApiError(res)}` };
  }
  const lineage = (res.data as { lineage?: unknown } | null)?.lineage;
  if (typeof lineage !== "object" || lineage === null) {
    return { file: null, reason: "the server answered without a lineage" };
  }
  deps.writeFile(path.join(dir, "lineage.json"), `${JSON.stringify(res.data, null, 2)}\n`);
  return { file: "lineage.json" };
}

export function cutSidecars(filePath: string, deps: VideoDeps): { cutScenes?: CutScene[]; cutWords?: CutWord[]; finalSourceMap?: unknown } {
  const base = path.join(path.dirname(filePath), path.basename(filePath, path.extname(filePath)));
  const cutScenes = readSidecar(`${base}.scenes.json`, cutScene, CUT_SCENES_MAX, deps);
  const cutWords = readSidecar(`${base}.words.json`, cutWord, CUT_WORDS_MAX, deps);
  let finalSourceMap: unknown;
  try {
    const raw: unknown = JSON.parse(deps.readFile(`${base}.source-map.json`));
    if (raw && typeof raw === "object" && "version" in raw && raw.version === "source-edit-map.v2") finalSourceMap = raw;
  } catch {
    // A hand-cut or legacy file has no source map; its audible coverage stays unknown.
  }
  return { ...(cutScenes ? { cutScenes } : {}), ...(cutWords ? { cutWords } : {}), ...(finalSourceMap ? { finalSourceMap } : {}) };
}

export async function uploadFlow(
  runId: string,
  filePath: string,
  durationFlag: string | undefined,
  json: boolean,
  deps: VideoDeps,
  options: { bindFinalBytes?: boolean } = {},
): Promise<FlowResult> {
  const stat = deps.statFile(filePath);
  if (!stat) return { code: 1, lines: [`No such file: ${filePath}`] };

  const policy = ASSET_UPLOAD_POLICY.video;
  const ext = path.extname(filePath).toLowerCase();
  const mime = policy.mimeByExtension[ext];
  if (!mime) {
    return {
      code: 1,
      lines: [`"${path.basename(filePath)}" isn't a video file the dashboard accepts. It takes ${policy.accepts}.`],
    };
  }
  if (stat.size > policy.maxBytes) {
    return {
      code: 1,
      lines: [
        `"${path.basename(filePath)}" is ${(stat.size / MB).toFixed(1)}MB — the limit is ${Math.round(policy.maxBytes / MB)}MB.`,
        "Export it smaller and try again.",
      ],
    };
  }

  let asked: number | null = null;
  if (durationFlag !== undefined) {
    asked = Number.parseFloat(durationFlag);
    if (!Number.isFinite(asked) || asked <= 0) {
      return { code: 1, lines: [`--duration must be a number of seconds, not "${durationFlag}".`] };
    }
  }

  let bytes: Uint8Array;
  try {
    bytes = deps.readFileBytes(filePath);
  } catch (e) {
    return {
      code: 1,
      lines: [`Can't read "${filePath}": ${e instanceof Error ? e.message : String(e)}`],
    };
  }

  const durationSec =
    asked ?? deps.probeDurationSec(filePath) ?? parseMvhdDurationSec(bytes);
  if (durationSec === null) return { code: 1, lines: [NO_DURATION_MESSAGE] };
  const timing = cutSidecars(filePath, deps);

  const minting = await withUploadRetry("mint", deps, () => deps.post(ASSET_UPLOAD_URL_PATH, {}));
  if (!minting.ok) return uploadRetryResult(minting, json);
  const mint = minting.value;
  if (!mint.ok) return errorResult(mint, json);
  const minted = mint.data as { uploadUrl?: string; receiptId?: string };
  const uploadUrl = minted.uploadUrl;
  const receiptId = minted.receiptId;
  if (!uploadUrl || !receiptId) {
    return { code: 1, lines: ["The server did not hand back a place to upload to."] };
  }

  // #1695: a retry here reuses the slot minted above. The bytes never reached
  // storage, so the slot is unspent; re-minting would only leak a receipt.
  const storing = await withUploadRetry("store", deps, () =>
    deps.uploadBytes(uploadUrl, mime, bytes),
  );
  if (!storing.ok) return uploadRetryResult(storing, json);
  const put = storing.value;
  if (!put.ok || !put.storageId) {
    const detail = put.body ? `: ${put.body.slice(0, 200)}` : "";
    return { code: 1, lines: [`Upload failed (HTTP ${put.status})${detail}`] };
  }
  const storageId = put.storageId;

  const registering = await withUploadRetry("register", deps, () =>
    deps.post(ASSETS_PATH, {
      storageId,
      receiptId,
      filename: path.basename(filePath),
    }),
  );
  if (!registering.ok) return uploadRetryResult(registering, json);
  const registered = registering.value;
  if (!registered.ok) return errorResult(registered, json);
  const asset = registered.data as { assetId?: string };
  const assetId = asset.assetId;
  if (!assetId) {
    return { code: 1, lines: ["The server stored the file but did not say what to call it."] };
  }
  // A measured-timing fence needs exact final bytes even when no source map was emitted.
  const finalSha256 = timing.finalSourceMap || options.bindFinalBytes
    ? createHash("sha256").update(bytes).digest("hex")
    : undefined;

  const attaching = await withUploadRetry("attach", deps, () =>
    deps.post(FINAL_PATH, {
      runId,
      assetId,
      durationSec,
      ...timing,
      ...(finalSha256 ? { finalSha256 } : {}),
    }),
  );
  if (!attaching.ok) return uploadRetryResult(attaching, json);
  const attached = attaching.value;
  if (!attached.ok) return errorResult(attached, json);
  const customerFinal = customerAnswer<CustomerFinal>(attached.data);
  if (customerFinal) {
    const { delivered } = customerFinal;
    // COP-319 review: the server's page, on the dashboard this CLI talks to.
    const finalWatchUrl = onOwnDashboard(customerFinal.finalWatchUrl, deps.dashboardUrl);
    if (json) {
      return {
        code: 0,
        lines: [JSON.stringify({ ok: true, runId, assetId, durationSec, finalWatchUrl, delivered })],
      };
    }
    return {
      code: 0,
      lines: [
        `Uploaded your cut (${durationSec.toFixed(1)}s).${delivered ? " Your video is delivered." : ""}`,
        `Watch it here: ${finalWatchUrl}`,
      ],
    };
  }
  const final = attached.data as { finalWatchUrl?: string; delivered?: boolean };
  const finalWatchUrl = final.finalWatchUrl ? onOwnDashboard(final.finalWatchUrl, deps.dashboardUrl) : reviewUrl(deps.dashboardUrl, { _id: runId });
  // #2980: a One-shot run is delivered by the upload itself. Absent on older
  // backends, where the upload never delivers.
  const delivered = final.delivered === true;

  if (json) {
    return {
      code: 0,
      lines: [JSON.stringify({ ok: true, runId, assetId, durationSec, finalWatchUrl, delivered })],
    };
  }
  const uploaded = `Uploaded your cut (${durationSec.toFixed(1)}s).`;
  return {
    code: 0,
    lines: delivered
      ? [`${uploaded} Your ad is delivered.`, `Watch it here: ${finalWatchUrl}`]
      : [
          uploaded,
          `Watch it here: ${finalWatchUrl}`,
          `Approve it there, or run: exodus video approve ${runId}`,
        ],
  };
}

/** One lineage answer: a value, or an explicit unknown / not-applicable with its reason. */
type LineageEvidence<T> =
  | { state: "known"; value: T }
  | { state: "unknown" | "not-applicable"; reason: string };

interface LineageFileView {
  storageId: string;
  sha256Base64: LineageEvidence<string>;
}

interface LineageFindingView {
  key: string;
  sceneIndex: number;
  id: string;
  status: string;
  reason: string;
  window: { startSec: number; endSec: number } | null;
}

interface RunLineageView {
  lineage: {
    runId: string;
    source: {
      storyboardSha256: LineageEvidence<string>;
      approval: LineageEvidence<{ outcome: string; at: number; reason: string | null }>;
    };
    scenes: Array<{
      sceneIndex: number;
      status: string;
      requests: Array<{ outcome: string; requestHash: LineageEvidence<string> }>;
      selectedTake: LineageEvidence<{ file: LineageFileView }>;
      checkedTakes: LineageEvidence<Array<{ outcome: string; output: LineageEvidence<unknown> }>>;
      measuredWords: LineageEvidence<{ count: number; firstStartSec: number; lastEndSec: number }>;
      costUsd: LineageEvidence<number>;
    }>;
    final: LineageEvidence<{
      file: LineageFileView;
      madeBy: string;
      cut: LineageEvidence<unknown[]>;
    }>;
    openFindings: LineageFindingView[];
  };
  finalReview: { recorded: boolean; ok: boolean; blockers: Array<{ kind: string; scene?: number; finding?: LineageFindingView }> };
  private?: unknown;
}


export interface ReviewOptions {
  verdict: "accept" | "reject";
  file: string;
  resolutions: Array<{ findingKey: string; resolution: "accepted-as-is" | "waived" | "fixed"; note: string }>;
  disagreements: Array<{ findingKey: string; note: string }>;
  humanListens?: Array<{ scope?: "selected-take" | "final-file"; sceneIndex?: number; term: string; speaker: string; heard: string; accepted: boolean }>;
  gradeVersion?: string;
  mediaVersion?: string;
}

/** `--resolve "<findingKey>|<resolution>|<why>"` and `--disagree "<findingKey>|<words>"`: finding keys hold colons, so `|` splits. */
export function parseReviewFlags(
  flags: Record<string, string | boolean>,
  occurrences: FlagOccurrence[],
): { ok: true; opts: ReviewOptions } | { ok: false; line: string } {
  const accept = flags["accept"] !== undefined && flags["accept"] !== false;
  const reject = flags["reject"] !== undefined && flags["reject"] !== false;
  if (accept === reject) return { ok: false, line: "video review needs exactly one of --accept or --reject." };
  const file = flagString(flags, "file");
  if (!file) return { ok: false, line: "video review needs --file <cut.mp4>, the actual final file you reviewed." };
  const resolutions: ReviewOptions["resolutions"] = [];
  const disagreements: ReviewOptions["disagreements"] = [];
  const humanListens: NonNullable<ReviewOptions["humanListens"]> = [];
  for (const o of occurrences) {
    if (o.flag === "resolve") {
      const [findingKey, resolution, ...why] = (o.value ?? "").split("|");
      if (!findingKey || (resolution !== "accepted-as-is" && resolution !== "waived") || !why.join("|").trim()) {
        return { ok: false, line: 'video review --resolve is "<findingKey>|accepted-as-is|<why>" (or waived); a finding still on the cut is never "fixed".' };
      }
      resolutions.push({ findingKey, resolution, note: why.join("|").trim() });
    } else if (o.flag === "disagree") {
      const [findingKey, ...words] = (o.value ?? "").split("|");
      if (!findingKey || !words.join("|").trim()) return { ok: false, line: 'video review --disagree is "<findingKey>|<your words>".' };
      disagreements.push({ findingKey, note: words.join("|").trim() });
    } else if (o.flag === "heard") {
      const [scene, speaker, term, heard, decision, ...extra] = (o.value ?? "").split("|");
      if (extra.length || !scene?.trim() || !Number.isInteger(Number(scene)) ||
        !speaker?.trim() || !term?.trim() || !heard?.trim() || (decision !== "accept" && decision !== "reject")) {
        return { ok: false, line: 'video review --heard is "<scene>|<observed speaker>|<term>|<what you heard>|accept|reject".' };
      }
      humanListens.push({ scope: "selected-take", sceneIndex: Number(scene), speaker: speaker.trim(), term: term.trim(), heard: heard.trim(), accepted: decision === "accept" });
    } else if (o.flag === "heard-final") {
      const [speaker, term, heard, decision, ...extra] = (o.value ?? "").split("|");
      if (extra.length || !speaker?.trim() || !term?.trim() || !heard?.trim() || (decision !== "accept" && decision !== "reject")) {
        return { ok: false, line: 'video review --heard-final is "<observed speaker>|<term>|<what you heard>|accept|reject".' };
      }
      humanListens.push({ scope: "final-file", speaker: speaker.trim(), term: term.trim(), heard: heard.trim(), accepted: decision === "accept" });
    }
  }
  return {
    ok: true,
    opts: {
      verdict: accept ? "accept" : "reject",
      file,
      resolutions,
      disagreements,
      ...(humanListens.length ? { humanListens } : {}),
      ...(flagString(flags, "grade") ? { gradeVersion: flagString(flags, "grade") } : {}),
      ...(flagString(flags, "media") ? { mediaVersion: flagString(flags, "media") } : {}),
    },
  };
}

interface ReviewVerdictView {
  ok: boolean;
  blockers: Array<{ kind: string; scene?: number; finding?: LineageFindingView }>;
}

/**
 * B41: hash the actual local file the person reviewed, then compare it to the
 * current storage identity. The server repeats the storage check transactionally,
 * so a changed cut cannot inherit this file's review.
 */
export async function reviewFlow(runId: string, opts: ReviewOptions & { json: boolean }, deps: VideoDeps): Promise<FlowResult> {
  const read = await deps.get(`${LINEAGE_PATH}?runId=${encodeURIComponent(runId)}`);
  if (missingRouteLine(read, "exodus video review")) return { code: 1, lines: [LINEAGE_NOT_ON_THIS_SERVER] };
  if (!read.ok) return errorResult(read, opts.json);
  const final = (read.data as RunLineageView).lineage.final;
  if (final.state !== "known") return { code: 1, lines: [`There is no final cut to review yet (${final.reason}).`] };
  const file = final.value.file;
  if (file.sha256Base64.state !== "known") {
    return { code: 1, lines: [`The final cut's stored hash could not be read (${file.sha256Base64.reason}), so it cannot be reviewed yet.`] };
  }
  let reviewedBytes: Uint8Array;
  try {
    reviewedBytes = deps.readFileBytes(opts.file);
  } catch (err) {
    return { code: 1, lines: [`Cannot read the reviewed file: ${err instanceof Error ? err.message : String(err)}`] };
  }
  const reviewedHash = createHash("sha256").update(reviewedBytes).digest("base64");
  if (reviewedHash !== file.sha256Base64.value) {
    return { code: 1, lines: ["That file's bytes do not match the current stored final cut. Pull and review the current file."] };
  }
  const res = await deps.post(REVIEW_PATH, {
    runId,
    verdict: opts.verdict,
    storageId: file.storageId,
    sha256Base64: file.sha256Base64.value,
    filename: path.basename(opts.file),
    ...(opts.gradeVersion ? { gradeVersion: opts.gradeVersion } : {}),
    ...(opts.mediaVersion ? { mediaVersion: opts.mediaVersion } : {}),
    resolutions: opts.resolutions,
    disagreements: opts.disagreements,
    ...(opts.humanListens?.length ? { humanListens: opts.humanListens } : {}),
  });
  if (missingRouteLine(res, "exodus video review")) return { code: 1, lines: ["This Exodus server does not record final reviews yet."] };
  if (!res.ok) return errorResult(res, opts.json);
  const verdict = res.data as ReviewVerdictView;
  if (opts.json) return { code: 0, lines: [JSON.stringify({ runId, storageId: file.storageId, filename: path.basename(opts.file), sha256Base64: reviewedHash, ...verdict })] };
  const lines = [`Recorded your ${opts.verdict} of ${path.basename(opts.file)} — ${file.storageId} (sha256 base64 ${reviewedHash}).`];
  if (verdict.ok) lines.push("This final-file review accepts these exact bytes. Delivery still checks the current run gates.");
  for (const b of verdict.blockers) {
    lines.push(
      b.finding
        ? `  still open: ${b.finding.key} [${b.finding.status}] — answer it with --resolve "${b.finding.key}|accepted-as-is|<why>"`
        : `  blocks delivery: ${b.kind}${b.scene !== undefined ? ` (scene ${b.scene})` : ""}`,
    );
  }
  return { code: 0, lines };
}

interface SongListenView {
  status: "awaiting" | "approved";
  stop: string;
  source: string;
  identity: { masterSha256: string; lyricSha256: string; track: number };
  seconds: number;
  lyric: string;
  coverage: { status: string; unheardLines: number[] };
  coverageFinding?: string;
  audioUrl: string;
  cannotApprove?: string;
  approvedAt?: number;
}

interface SongHoldView {
  status: "held";
  stop: string;
  reason: string;
  nodeId: string;
}

interface SongReadResponse {
  song?: SongListenView | null;
  hold?: SongHoldView | null;
}

async function readSongListen(runId: string, deps: VideoDeps): Promise<{ res: ApiResponse<unknown>; song: SongListenView | null; hold: SongHoldView | null }> {
  const res = await deps.get(`${SONG_PATH}?runId=${encodeURIComponent(runId)}`);
  const data = res.ok ? res.data as SongReadResponse : null;
  return { res, song: data?.song ?? null, hold: data?.hold ?? null };
}

const SONG_NOT_ON_THIS_SERVER = "This Exodus server does not hold Song masters for approval yet.";

/**
 * COP-375 landing: `video song --out <dir>` saves the master as `song-master.<ext>` through pull's downloader. The video's
 * page plays it only while it waits for its yes (convex/videoRunView.ts templateApproval.song), so after the approval
 * this is how the member hears it again. Null when it could not be saved; the error's text is never printed.
 */
async function saveSongMaster(song: SongListenView, dir: string, deps: VideoDeps): Promise<{ file: string | null; replaced: boolean }> {
  const download = { url: song.audioUrl, file: `song-master.${extFor(song.audioUrl, "audio")}` };
  deps.mkdirp(dir);
  const replaced = deps.statFile(path.join(dir, download.file)) !== null;
  const failure = await downloadWithRetry(download, dir, deps);
  return { file: failure ? null : path.join(dir, download.file), replaced };
}

/** What there is to listen to: identity by hash, the lyric, how much was heard, and whether it can be approved. */
export async function songListenFlow(runId: string, json: boolean, deps: VideoDeps, outDir?: string): Promise<FlowResult> {
  const { res, song, hold } = await readSongListen(runId, deps);
  if (missingRouteLine(res, "exodus video song")) return { code: 1, lines: [SONG_NOT_ON_THIS_SERVER] };
  if (!res.ok) return errorResult(res, json);
  const saved = song && outDir !== undefined ? await saveSongMaster(song, outDir, deps) : null;
  const code = saved && saved.file === null ? 1 : 0;
  if (json) return { code, lines: [JSON.stringify({ runId, song, ...(hold ? { hold } : {}), ...(saved ? { savedTo: saved.file } : {}) })] };
  const savedLines = !saved
    ? []
    : saved.file
      ? [`  saved: ${saved.file}${saved.replaced ? " (it replaced a file of the same name)" : ""}`]
      : [`  saved: no, it could not be saved in ${outDir}. Run the same command again.`];
  if (hold) return { code, lines: [
    ...savedLines,
    `SONG HELD — ad run ${runId}`,
    `  ${hold.reason}`,
    `  No master is ready to approve. Try again on step ${hold.nodeId} to resume the retained song, not a new run.`,
  ] };
  if (!song) {
    const nothing = outDir !== undefined ? [`Nothing saved in ${outDir}: there is no Song master yet.`] : [];
    return { code: 0, lines: ["This run holds no Song master yet, so there is nothing to listen to.", ...nothing] };
  }
  const heard = song.coverage.status === "full" ? "every lyric line heard" : `lyric ${song.coverage.status}${song.coverage.unheardLines.length ? `; no word heard on line ${song.coverage.unheardLines.map((n) => n + 1).join(", ")}` : ""}`;
  return {
    code,
    lines: [
      `SONG MASTER — ad run ${runId} (${song.source}, ${song.status}, ${song.seconds}s, track ${song.identity.track})`,
      `  ${song.stop}`,
      // COP-375: the master plays on the video's page (template-run-state.tsx) only while it waits for its yes; its own
      // address is never printed. Not the /runs/<id> forwarder: an admin lands on the workflow page, with no player.
      // After the yes, --out saves it as a file.
      song.status === "approved"
        ? `  listen: save it as a file: exodus video song ${runId} --out ./song-${runId}`
        : `  listen: on the video's page: ${customerRunPage(deps.dashboardUrl, runId)}`,
      ...savedLines,
      `  master sha256: ${song.identity.masterSha256}`,
      `  lyric sha256: ${song.identity.lyricSha256} — ${heard}`,
      ...song.lyric.split("\n").map((line, i) => `    ${i + 1}. ${line}`),
      ...(song.coverageFinding ? [`  ${song.coverageFinding}`] : []),
      ...(song.cannotApprove ? [`  cannot be approved: ${song.cannotApprove}`] : []),
      song.status === "approved"
        ? `  approved at ${new Date(song.approvedAt ?? 0).toISOString()}`
        : `  approve it after listening: exodus video song approve ${runId} --master ${song.identity.masterSha256}`,
    ],
  };
}

/** Approve the master named by `--master`; a master that is not the one held now is refused before anything is sent. */
export async function songApproveFlow(runId: string, masterSha256: string, json: boolean, deps: VideoDeps): Promise<FlowResult> {
  const { res, song, hold } = await readSongListen(runId, deps);
  if (missingRouteLine(res, "exodus video song approve")) return { code: 1, lines: [SONG_NOT_ON_THIS_SERVER] };
  if (!res.ok) return errorResult(res, json);
  if (hold) return { code: 1, lines: [`No Song master is ready to approve: ${hold.reason}`] };
  if (!song) return { code: 1, lines: ["This run holds no Song master yet, so there is nothing to approve."] };
  if (song.identity.masterSha256 !== masterSha256) {
    return { code: 1, lines: [`The Song master now held is ${song.identity.masterSha256}, not the one you listened to. Listen again: exodus video song ${runId}`] };
  }
  const approved = await deps.post(SONG_APPROVE_PATH, { runId, ...song.identity });
  if (!approved.ok) return errorResult(approved, json);
  if (json) return { code: 0, lines: [JSON.stringify({ ok: true, runId, ...(approved.data as object) })] };
  return { code: 0, lines: ["Song master approved. The run may go on to timing and motion."] };
}

export interface SongImportOptions {
  file: string;
  lyric: string;
  rights: string;
  trim?: { from: number; to: number };
}

/** Use the member's own recording as the Song: upload it, then hand over its hash, lyric and rights statement. */
export async function songImportFlow(runId: string, opts: SongImportOptions, json: boolean, deps: VideoDeps): Promise<FlowResult> {
  const stat = deps.statFile(opts.file);
  if (!stat) return { code: 1, lines: [`No such file: ${opts.file}`] };
  const policy = ASSET_UPLOAD_POLICY.audio;
  const mime = policy.mimeByExtension[path.extname(opts.file).toLowerCase()];
  if (!mime) return { code: 1, lines: [`"${path.basename(opts.file)}" isn't an audio file the dashboard accepts. It takes ${policy.accepts}.`] };
  if (stat.size > policy.maxBytes) return { code: 1, lines: [`"${path.basename(opts.file)}" is over the ${Math.round(policy.maxBytes / MB)}MB limit.`] };
  const lyric = opts.lyric.startsWith("@") ? deps.readFile(opts.lyric.slice(1)) : opts.lyric;
  let bytes: Uint8Array;
  try {
    bytes = deps.readFileBytes(opts.file);
  } catch (e) {
    return { code: 1, lines: [`Can't read "${opts.file}": ${e instanceof Error ? e.message : String(e)}`] };
  }
  const sha256 = createHash("sha256").update(bytes).digest("hex");

  const minting = await withUploadRetry("mint", deps, () => deps.post(ASSET_UPLOAD_URL_PATH, {}));
  if (!minting.ok) return uploadRetryResult(minting, json);
  if (!minting.value.ok) return errorResult(minting.value, json);
  const { uploadUrl, receiptId } = minting.value.data as { uploadUrl?: string; receiptId?: string };
  if (!uploadUrl || !receiptId) return { code: 1, lines: ["The server did not hand back a place to upload to."] };
  const storing = await withUploadRetry("store", deps, () => deps.uploadBytes(uploadUrl, mime, bytes));
  if (!storing.ok) return uploadRetryResult(storing, json);
  if (!storing.value.ok || !storing.value.storageId) return { code: 1, lines: [`Upload failed (HTTP ${storing.value.status})`] };
  const storageId = storing.value.storageId;
  const registering = await withUploadRetry("register", deps, () =>
    deps.post(ASSETS_PATH, { storageId, receiptId, filename: path.basename(opts.file) }),
  );
  if (!registering.ok) return uploadRetryResult(registering, json);
  if (!registering.value.ok) return errorResult(registering.value, json);
  const assetId = (registering.value.data as { assetId?: string }).assetId;
  if (!assetId) return { code: 1, lines: ["The server stored the file but did not say what to call it."] };

  const res = await deps.post(SONG_IMPORT_PATH, {
    runId,
    assetId,
    sha256,
    lyric,
    rightsStatement: opts.rights,
    ...(opts.trim ? { trim: opts.trim } : {}),
  });
  if (missingRouteLine(res, "exodus video song import")) return { code: 1, lines: [SONG_NOT_ON_THIS_SERVER] };
  if (!res.ok) return errorResult(res, json);
  if (json) return { code: 0, lines: [JSON.stringify({ ok: true, runId, assetId, sha256 })] };
  return {
    code: 0,
    lines: [
      `Your recording is the Song for this run (sha256 ${sha256}).`,
      `Listen to it and approve it before motion: exodus video song ${runId}`,
    ],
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

function flagString(flags: Record<string, string | boolean>, name: string): string | undefined {
  const value = flags[name];
  return typeof value === "string" ? value : undefined;
}

async function printResult(result: FlowResult): Promise<void> {
  for (const line of result.lines) console.log(line);
  if (result.code !== 0) process.exit(result.code);
}

function usage(line: string): never {
  console.error(`Error: ${line}`);
  process.exit(1);
}

export async function run(
  flags: Record<string, string | boolean>,
  occurrences: FlagOccurrence[],
): Promise<void> {
  const [sub, ...rest] = parsePositional();
  const json = flags["json"] === true;

  if (!sub) {
    console.log(helpText);
    return;
  }

  if (sub === "template") {
    const args = process.argv.slice(4);
    return ["review", "select-person", "approve", "approve-song", "redo-picture"].includes(args[0])
      ? runTemplateReviewCommand(args)
      : runTemplateCommand(args);
  }

  if (sub === "shows") return printResult(await showsFlow(json, defaultDeps));
  if (sub === "job" && process.argv[3] === "job" && isJobVerb(process.argv[4])) return runJobCommand(process.argv.slice(4), defaultDeps);

  if (sub === "start") {
    if (occurrences.some(({ flag }) => flag === "input-options")) {
      const options = await templateInputOptionsFlow(occurrences, json, defaultDeps);
      if (options.usage) usage(options.lines[0] ?? "");
      return printResult(options);
    }
    const plan = planVideoStart(flags, occurrences);
    if (plan.kind === "usage") usage(plan.line);
    const onProgressLine = (line: string): void => console.log(line);
    if (plan.kind === "show") {
      return printResult(await startFlow({ ...plan.opts, onProgressLine }, defaultDeps));
    }
    const started = await startScriptFlow({ ...plan.opts, onProgressLine }, defaultDeps);
    if (started.usage) usage(started.lines[0] ?? "");
    return printResult(started);
  }

  if (sub === "swipe") {
    const plan = planSwipeCommand(rest, occurrences);
    if (plan.kind === "usage") usage(plan.line);
    return printResult(await runSwipePlan(plan, defaultDeps, (line) => console.log(line)));
  }

  if (sub === "broll") {
    const plan = planBrollCommand(rest, flags);
    if (plan.kind === "usage") usage(plan.line);
    if (plan.kind === "list") return printResult(await brollFlow(plan.runId, json, defaultDeps));
    return printResult(await brollEditFlow(plan.runId, plan.edit, json, defaultDeps));
  }

  const runId = rest[0];
  const needsRunId = [
    "status",
    "checks",
    "storyboard",
    "approve",
    "flag",
    "retry-frame",
    "retry-clip",
    "revoice",
    "keep",
    "drop-shot",
    "drop-card",
    "drop-item",
    "keep-going",
    "stop-here",
    "voices",
    "pull",
    "upload",
    "director",
    "review",
    "song",
    "quote",
    "picks",
    "pick",
    "map",
    "move",
    "wait",
  ];
  // Not `=== true`: `--catalog` typed before the run id takes the id as its
  // value in `flags`, though the id still reaches `rest` as a positional.
  if (sub === "voices" && flags["catalog"] !== undefined && flags["catalog"] !== false) {
    return printResult(await voiceCatalogFlow(runId, json, defaultDeps));
  }
  if (needsRunId.includes(sub) && !runId) {
    usage(`video ${sub} needs a run id: exodus video ${sub} <runId>`);
  }

  if (sub === "status") {
    // Not `=== true`: `--rejected-draft` typed BEFORE the run id swallows the id
    // as its value (lib/args.ts), and silently printing the ordinary status to
    // someone who asked for the draft is the worst answer available.
    if (flags["rejected-draft"] !== undefined && flags["rejected-draft"] !== false) {
      return printResult(await rejectedDraftFlow(runId, json, defaultDeps));
    }
    return printResult(await statusFlow(runId, json, defaultDeps));
  }
  // COP-470: the saved answers of the video's checks (video-checks.ts).
  if (sub === "checks") return printResult(await checksFlow(runId, json, defaultDeps));
  if (sub === "review") {
    const plan = parseReviewFlags(flags, occurrences);
    if (!plan.ok) usage(plan.line);
    return printResult(await reviewFlow(runId, { ...plan.opts, json }, defaultDeps));
  }
  if (sub === "song") {
    // `song approve <runId>` / `song import <runId>`: the run id follows the verb.
    if (runId === "approve" || runId === "import") {
      const songRun = rest[1];
      if (!songRun) usage(`video song ${runId} needs a run id: exodus video song ${runId} <runId>`);
      if (runId === "approve") {
        const master = flagString(flags, "master");
        if (!master) usage("video song approve needs --master <masterSha256>, the master you listened to.");
        return printResult(await songApproveFlow(songRun, master, json, defaultDeps));
      }
      const file = flagString(flags, "file");
      const lyric = flagString(flags, "lyric");
      const rights = flagString(flags, "rights");
      if (!file || !lyric || !rights) usage('video song import needs --file <audio>, --lyric <text|@file> and --rights "<who owns it and consents>".');
      const from = flagString(flags, "from");
      const to = flagString(flags, "to");
      if ((from === undefined) !== (to === undefined) || (from !== undefined && !(Number(from) >= 0 && Number(to) > Number(from)))) {
        usage("video song import --from and --to are a cut of the recording in seconds, given together, with --to after --from.");
      }
      return printResult(
        await songImportFlow(songRun, { file, lyric, rights, ...(from !== undefined ? { trim: { from: Number(from), to: Number(to) } } : {}) }, json, defaultDeps),
      );
    }
    // COP-375 landing: --out saves the master as a file, as picks --out saves the picks.
    const out = flagString(flags, "out");
    if (flags["out"] !== undefined && !out?.trim()) usage("video song --out needs a folder: exodus video song <runId> --out ./song-<runId>");
    return printResult(await songListenFlow(runId, json, defaultDeps, out?.trim()));
  }
  if (sub === "storyboard") return printResult(await storyboardFlow(runId, json, defaultDeps));
  // COP-319: the skill and `video pull` name it; the same wait as `start --wait`, for a run already started.
  if (sub === "wait") {
    return printResult(await waitFlow(runId, { json, onProgressLine: json ? undefined : (line) => console.log(line) }, defaultDeps));
  }
  if (sub === "picks") {
    // Not `=== true`: --redo always carries its slot as a value.
    const redo = flagString(flags, "redo");
    if (flags["redo"] !== undefined && !redo?.trim()) usage("video picks --redo needs face:<who> or room:<place>.");
    if (redo && flags["out"] !== undefined) usage("video picks takes --redo or --out, not both: --redo draws new options, --out saves the ones drawn.");
    if (redo) return printResult(await redoPicksFlow(runId, redo.trim(), flagString(flags, "note"), json, defaultDeps));
    // COP-375: --out saves the faces, voice samples and rooms as files, as pull does.
    const out = flagString(flags, "out");
    if (flags["out"] !== undefined && !out?.trim()) usage("video picks --out needs a folder: exodus video picks <runId> --out ./picks-<runId>");
    return printResult(await picksFlow(runId, json, defaultDeps, out?.trim()));
  }
  if (sub === "map") {
    // Not `=== true`: --place always carries its place as a value.
    const place = flagString(flags, "place");
    if (flags["place"] !== undefined && !place?.trim()) usage("video map --place needs a place, as the map names it.");
    return printResult(await mapFlow(runId, place?.trim(), json, defaultDeps));
  }
  if (sub === "move") {
    const plan = parseMoveFlags(occurrences);
    if (!plan.ok) usage(plan.line);
    return printResult(await moveFlow(runId, plan.request, json, defaultDeps));
  }
  if (sub === "pick") {
    const plan = parsePickFlags(occurrences);
    if (!plan.ok) usage(plan.line);
    return printResult(await pickFlow(runId, plan.request, json, defaultDeps));
  }
  if (sub === "director") {
    const choice = parseDirectorSwitch(rest[1]);
    if (!choice) usage(`video director needs on, off or follow: exodus video director ${runId} on`);
    return printResult(await directorFlow(runId, choice.on, json, defaultDeps));
  }
  if (sub === "quote") return printResult(await quoteFlow(runId, json, defaultDeps, flags["private"] !== undefined && flags["private"] !== false));
  if (sub === "approve") {
    const requestQuoteHash = flagString(flags, "request-quote");
    const auditionDigest = flagString(flags, "audition");
    if (flags.audition !== undefined && !/^[0-9a-f]{64}$/.test(auditionDigest ?? "")) {
      usage("--audition needs the digest printed by exodus video status after watching the planned audition clips.");
    }
    if (flags["request-quote"] !== undefined && !/^[0-9a-f]{64}$/.test(requestQuoteHash ?? "")) {
      usage("--request-quote needs the reviewSha256 printed by exodus video quote.");
    }
    const maxUsd = flagString(flags, "max-usd");
    if (flags["max-usd"] !== undefined && !(maxUsd !== undefined && /^\d+(\.\d+)?$/.test(maxUsd))) {
      usage("--max-usd needs the most the rest's price showed, in dollars: exodus video approve <runId> --max-usd 12.34");
    }
    const opening = approveOpeningOf(occurrences);
    if (opening === "bad") usage("--opening needs the number of an opening, as exodus video storyboard lists them: 1, 2 or 3.");
    // Landing review (#4995): the openings' code goes with the pick, so it names an opening of the storyboard listed.
    const openingsDigest = approveOpeningsDigestOf(occurrences);
    if (openingsDigest === "bad") usage("--openings needs the code exodus video storyboard prints with the openings.");
    if (typeof opening === "number" && openingsDigest === undefined) {
      usage("--opening goes with --openings <code>, as exodus video storyboard prints it with the openings.");
    }
    // B-roll, inserts and overlays: the plan's code, as exodus video storyboard prints it under the plan.
    const itemsCode = itemsCodeOf(occurrences);
    if (itemsCode === "bad") usage("--items needs the code exodus video storyboard prints under the b-roll, inserts and overlays.");
    return printResult(
      await approveFlow(
        runId,
        {
          json,
          approveStaleCut: flags["approve-stale-cut"] === true,
          acceptFindings: flags["accept-findings"] === true,
          ...(requestQuoteHash ? { requestQuoteHash } : {}),
          ...(auditionDigest ? { auditionDigest } : {}),
          ...(maxUsd !== undefined ? { maxUsd: Number(maxUsd) } : {}),
          ...(typeof opening === "number" ? { opening, ...(typeof openingsDigest === "string" ? { openingsDigest } : {}) } : {}),
          ...(typeof itemsCode === "string" ? { itemsCode } : {}),
        },
        defaultDeps,
      ),
    );
  }

  if (sub === "flag") {
    const note = flagString(flags, "note");
    if (!note) usage('video flag needs --note "<what is wrong>".');
    return printResult(await flagFlow(runId, note, json, defaultDeps));
  }

  if (sub === "retry-frame") {
    const nodeId = nonBlank(flagString(flags, "node"));
    const sceneRaw = flagString(flags, "scene");
    if (sceneRaw === undefined) {
      usage("video retry-frame needs --scene <n>, the scene index to redo.");
    }
    const sceneIndex = Number(sceneRaw);
    if (!Number.isFinite(sceneIndex)) {
      usage("video retry-frame --scene must be a number.");
    }
    return printResult(
      await retryFrameFlow(runId, nodeId, sceneIndex, flagString(flags, "note"), json, defaultDeps),
    );
  }

  if (sub === "retry-clip") {
    const sceneRaw = flagString(flags, "scene");
    if (sceneRaw === undefined) {
      usage("video retry-clip needs --scene <n>, the scene whose clip to redo.");
    }
    const sceneIndex = Number(sceneRaw);
    if (!Number.isInteger(sceneIndex)) {
      usage(`video retry-clip --scene must be a whole scene number, not "${sceneRaw}".`);
    }
    return printResult(
      await retryClipFlow(
        runId,
        { sceneIndex, nodeId: flagString(flags, "node") },
        { note: flagString(flags, "note"), voiceFirst: flags["voice-first"] === true },
        json,
        defaultDeps,
      ),
    );
  }

  if (sub === "keep-going" || sub === "stop-here") {
    return printResult(await spendAnswerFlow(runId, sub === "keep-going" ? "go" : "stop", json, defaultDeps));
  }

  if (sub === "drop-shot") {
    const shotRaw = flagString(flags, "shot");
    if (shotRaw === undefined) usage("video drop-shot needs --shot <n>, the extra shot to drop.");
    const shot = Number(shotRaw);
    if (!Number.isInteger(shot) || shot < 1) usage(`video drop-shot --shot must be a whole shot number, not "${shotRaw}".`);
    return printResult(await dropShotFlow(runId, shot, json, defaultDeps));
  }

  if (sub === "drop-card") {
    return printResult(await dropCardFlow(runId, json, defaultDeps));
  }

  if (sub === "drop-item") {
    const itemRaw = flagString(flags, "item");
    if (itemRaw === undefined) usage("video drop-item needs --item <n>, the number exodus video storyboard lists the item by.");
    const item = Number(itemRaw);
    if (!Number.isInteger(item) || item < 1) usage(`video drop-item --item must be a whole item number, not "${itemRaw}".`);
    const itemsCode = itemsCodeOf(occurrences);
    if (itemsCode === undefined || itemsCode === "bad") usage("video drop-item needs --items <code>, the code exodus video storyboard prints under the plan.");
    return printResult(await dropItemFlow(runId, item, itemsCode as string, json, defaultDeps));
  }

  if (sub === "keep") {
    const sceneRaw = flagString(flags, "scene");
    if (sceneRaw === undefined) usage("video keep needs --scene <n>, the scene to keep as it is.");
    const sceneIndex = Number(sceneRaw);
    if (!Number.isInteger(sceneIndex)) usage(`video keep --scene must be a whole scene number, not "${sceneRaw}".`);
    return printResult(await keepFlow(runId, sceneIndex, json, defaultDeps));
  }

  if (sub === "revoice") {
    const sceneRaw = flagString(flags, "scene");
    const all = flags["all"] === true;
    if (all === (sceneRaw !== undefined)) {
      usage(
        "video revoice needs one of --scene <n> (one clip) or --all (every clip that kept the video model's voice).",
      );
    }
    if (all) return printResult(await revoiceFlow(runId, { all: true }, json, defaultDeps));
    const sceneIndex = Number(sceneRaw);
    if (!Number.isInteger(sceneIndex)) {
      usage(`video revoice --scene must be a whole scene number, not "${sceneRaw}".`);
    }
    return printResult(
      await revoiceFlow(runId, { sceneIndex, nodeId: flagString(flags, "node") }, json, defaultDeps),
    );
  }

  if (sub === "voices") {
    let voices: VoiceMap | null;
    try {
      voices = parseVoiceFlags(occurrences, defaultDeps.readFile);
    } catch (err) {
      usage((err as Error).message);
    }
    return printResult(await voicesFlow(runId, voices, json, defaultDeps));
  }

  if (sub === "pull") {
    const dir = flagString(flags, "out");
    if (!dir) usage("video pull needs --out <dir>, the folder to write the pieces into.");
    return printResult(await pullFlow(runId, dir, json, defaultDeps));
  }

  if (sub === "upload") {
    const file = flagString(flags, "file");
    if (!file) usage("video upload needs --file <cut.mp4>.");
    return printResult(
      await uploadFlow(runId, file, flagString(flags, "duration"), json, defaultDeps),
    );
  }

  console.error(`Unknown subcommand: "${sub}"\n`);
  console.log(helpText);
  process.exit(1);
}
