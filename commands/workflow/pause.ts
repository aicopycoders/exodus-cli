/** Workflow CLI pause notice, provenance, and voice treatment formatting helpers. Moved from exodus/commands/workflow.ts. */
import { normalizeRunStatus } from "../../lib/runStatus.js";
import type { WorkflowPauseReason, RunProvenance, WorkflowRun } from "./runTypes.js";
import { RUN_PAGE_PREFIX } from "./deps.js";

/**
 * The one sentence every surface says about a run's format rules — the launch
 * receipt, `workflow status` and the pull manifest's human line. Read
 * defensively: whatever the backend sends that is not this shape prints nothing
 * at all, which is what an older backend sends.
 */
export function formatRulesLine(provenance: unknown): string | undefined {
  const format = (provenance as RunProvenance | undefined)?.format;
  if (!format || typeof format !== "object") return undefined;
  const { rigName, specVersion, nodeId, rulesFrom } = format;
  if (typeof rigName !== "string" || rigName === "") return undefined;
  const version =
    typeof specVersion === "string" && specVersion !== ""
      ? `, version ${specVersion}`
      : "";
  const where =
    typeof nodeId === "string" && nodeId !== ""
      ? ` (from the "${nodeId}" Rig box)`
      : " (from the Show's rig)";
  const borrowed =
    rulesFrom && typeof rulesFrom.rigName === "string"
      ? ` The rules come from "${rulesFrom.rigName}".`
      : "";
  return `Format rules: ${rigName}${version}${where}.${borrowed}`;
}

/**
 * COP-351: a Video-page run (its workflow is the Video page's module) with no pictures step to run (a One-take run's,
 * read off its steps, never its kind's name): its board draws one picture of the place before the run stops there, and
 * no take is filmed before the yes. COP-380: with the place, the face photo and the product cut-out.
 */
export function boardDrawsThePlaceFirst(run: { moduleKey?: string; nodes?: ReadonlyArray<{ kind: string; status?: string }> }): boolean {
  return run.moduleKey === "script-video" && !(run.nodes ?? []).some((n) => n.kind === "scene-frames" && n.status !== "out-of-scope");
}

/**
 * #1883: the one sentence both status commands say about a coming pause. COP-351: `placeFirst`, a run whose board draws
 * the picture of the place before it stops (boardDrawsThePlaceFirst), says so at its text gate. COP-380: and the face
 * photo and the product cut-out it draws with it, when the run needs them (the CLI cannot tell from the run read).
 */
export function pauseAheadLine(ahead: NonNullable<WorkflowRun["pauseAhead"]>, opts: { placeFirst?: boolean; endCard?: boolean } = {}): string {
  // Stop 2: the picks stop comes before the storyboard.
  if (ahead.after === "picks") {
    return "This run will stop for your picks before anything is planned. It draws the faces and rooms to pick from first. Nothing else is made until every slot has a pick.";
  }
  // COP-273 P3 fix round 2: a sung video's first part; a short song may be made whole with no stop.
  if (ahead.after === "pilot" && ahead.songPart) {
    const stop = "This run will stop after the first part's clips, for your second yes and the rest's price.";
    // Fix round 3: the worker's own rule, in the server's words.
    return ahead.wholeWhen
      ? `${stop} If this is ${ahead.wholeWhen}, the first part is the whole video and the run makes it whole with no stop.`
      : stop;
  }
  // Stop 4: past the storyboard, the pilot clip comes before the others.
  if (ahead.after === "pilot") {
    return "This run will stop after its pilot clip. One clip is made and checked first; the other clips are made only when you approve it.";
  }
  if (ahead.after === "frames" && ahead.selfApproves) {
    return "When the frames are ready, the app checks the storyboard and approves it itself if the checks pass, then goes on to the voices and clips. It only stops for your approval if a check finds a problem. The reference, cast and scene pictures are made first (a few cents each).";
  }
  if (ahead.after === "storyboard" && opts.placeFirst) {
    // COP-393: `endCard`, the run's lock asks for an end card (the run read's endCardAsked): the board draws and checks it too.
    return opts.endCard
      ? "This run will pause for your approval once the takes are written and their pictures are drawn: the place, the face (unless it was picked on the sheet), the product cut-out (if the product has a photo) and the end card, a few cents each. No take is filmed until you approve."
      : "This run will pause for your approval once the takes are written and their pictures are drawn: the place, the face (unless it was picked on the sheet) and the product cut-out (if the product has a photo), a few cents each. No take is filmed until you approve.";
  }
  return ahead.after === "frames"
    ? "This run will pause for your approval once the frames are ready. The reference, cast and scene pictures are made first (a few cents each). Nothing bigger is spent until you approve."
    : "This run will pause for your approval once the storyboard is written. Nothing is spent on pictures, voices or clips until you approve.";
}

/**
 * #931: which node (if any) should render as `⏸ awaiting approval` — and get the
 * `— awaiting approval, not yet approved` outputs suffix. ONLY a review park
 * qualifies: a "checkpoint" park, a legacy video cost-gate park (absent
 * pauseReason), or a legacy "taste" park at the retired Gate node (#1012).
 * "repair", "slots", and "call" parks are ALSO parked but their paused node holds
 * nothing to review (a repair collector is deliberately idle), so those node rows
 * stay as-is — the pause banner above already names the reason. Returns the
 * paused node id when the override applies, else undefined.
 * #998: a "checkpoint" park qualifies too — the parked row settles `done` while
 * the run waits on the member, so it must read `⏸ awaiting approval` and its
 * outputs must NOT read as approved until the member says so. (#1069: on a new
 * run that row is the Checkpoint box itself; on a frozen pre-#1069 run it is the
 * step that carried the old switch. Same treatment either way.)
 *
 * #994: the status test normalizes, so a pre-rename backend's "awaiting-review"
 * and a renamed backend's "awaiting-approval" behave identically.
 */
export function gateParkedNodeId(
  status: string | undefined,
  pauseReason: WorkflowPauseReason | undefined,
  pausedNodeId: string | undefined,
): string | undefined {
  if (!status || normalizeRunStatus(status) !== "awaiting-approval") return undefined;
  if (pauseReason === "taste" || pauseReason === "checkpoint" || pauseReason === "pilot" || pauseReason === undefined) {
    return pausedNodeId;
  }
  return undefined;
}

/**
 * #891: the pause banner a --wait loop prints once when a run parks. The
 * verb-specific "Resolve here" line is dispatched on `pauseReason`:
 *   - "repair" → the repair verb
 *   - "slots" → the answer verb
 *   - "checkpoint" (#998) → the checkpoint cluster
 *   - "taste" → a LEGACY park at the retired Gate node (#1012): there is no verb
 *     that can resume it, so say so and point at cancel-and-re-run.
 *   - absent (legacy video cost-gate park) → keep the original storyboard copy.
 * `runId` + `dashboardUrl` build the "resolve in the app" pointer.
 * `workerStopped` (#3820) marks the repair park whose worker went silent: it has
 * no dead input to skip, so only retry and kill are offered.
 */
export function formatPauseNotice(
  pauseReason: WorkflowPauseReason | undefined,
  runId: string,
  dashboardUrl: string,
  { workerStopped = false }: { workerStopped?: boolean } = {},
): string[] {
  // Legacy cost-gate park — byte-identical to the pre-#891 wording.
  if (!pauseReason) {
    return [
      "  ⏸ paused at the cost gate — approve or edit the storyboard in the web app to continue.",
    ];
  }
  // A "call" park is a parent waiting on its child sub-workflow — NOTHING for
  // the member to do (the inbox filters these too). Never point at a verb that
  // would only refuse the run.
  if (pauseReason === "call") {
    return ["  ⏸ waiting on a child workflow run — it resumes on its own."];
  }
  // Stop 4: the pilot clip of a video run. `exodus video status` prints its lines.
  if (pauseReason === "pilot") {
    return [
      "  ⏸ paused after the pilot clip — the other clips wait for your approval.",
      `     Resolve here:  exodus video status ${runId}`,
      `     Or in the app: ${dashboardUrl}${RUN_PAGE_PREFIX}${runId}`,
    ];
  }
  // #998: a checkpoint park means the run reached a Checkpoint box — say exactly
  // that, then point at the checkpoint verb (same 3-line shape).
  if (pauseReason === "checkpoint") {
    return [
      "  ⏸ paused at a checkpoint — what's flowing through it is waiting on your approval.",
      `     Resolve here:  exodus workflow checkpoint ${runId}`,
      `     Or in the app: ${dashboardUrl}${RUN_PAGE_PREFIX}${runId}`,
    ];
  }
  // #1012: a LEGACY "taste" park sits at a Gate node that no longer exists, so
  // the run can never be resumed — only cancelled. Say that plainly rather than
  // pointing at a verb that would refuse it.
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
  const resolveVerb =
    pauseReason === "repair"
      ? `exodus workflow repair ${runId} retry|skip|kill`
      : `exodus workflow answer ${runId} --slot key=value`;
  return [
    "  ⏸ paused for review — waiting on you.",
    `     Resolve here:  ${resolveVerb}`,
    `     Or in the app: ${dashboardUrl}${RUN_PAGE_PREFIX}${runId}`,
  ];
}

/**
 * #1869: the one sentence every surface says about how a run makes its voices —
 * the launch receipt, `workflow status` and the pull manifest's human line.
 * Read defensively: whatever the backend sends that is not this shape prints
 * nothing at all, which is what a backend older than #1869 sends.
 */
export function voiceTreatmentLine(provenance: unknown): string | undefined {
  const voice = (provenance as RunProvenance | undefined)?.voice;
  if (!voice || typeof voice !== "object") return undefined;
  if (voice.source === "unreadable") {
    return (
      "Voice treatment: the setting saved when this run started cannot be read, so no " +
      "clip will be made. Start the run again."
    );
  }
  // Read as unknown: the mirror's closed union is what the server sends today,
  // not what an older or newer one might.
  const path: unknown = voice.path;
  if (typeof path !== "string" || path === "") return undefined;
  const where = voice.source === "show" ? "from its Show" : "chosen at launch";
  const described =
    voice.source === "launch" && Array.isArray(voice.descriptions) && voice.descriptions.length > 0
      ? `. Written voices: ${voice.descriptions.map((d) => d.speaker).join(", ")}`
      : "";
  return `Voice treatment: ${path} (${where})${described}`;
}
