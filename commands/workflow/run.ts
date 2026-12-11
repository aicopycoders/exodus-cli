/** Workflow CLI runFlow launch command. Moved from exodus/commands/workflow.ts. */
import type { WorkflowRunStartResponse } from "./runTypes.js";
import { type WorkflowRunDeps, type FlowResult, type RunFlowOptions, RUN_PATH } from "./deps.js";
import { asErrorResult, resolveIdErrorResult, resolveWorkflowId } from "./shared.js";
import { formatRulesLine, voiceTreatmentLine } from "./pause.js";
import { waitForRun } from "./wait.js";
import { serverWarningsToPrint, type PreparedRunInputs, prepareRunInputs } from "./prepareInputs.js";

/**
 * #1846: the one line a launch receipt says about the voices it attached. The
 * label comes first because that is the word the member wrote in voices.json;
 * the id is all there is when the file gave only an id and ElevenLabs could not
 * be reached to name it. Read defensively — an older backend sends nothing.
 */
function launchVoicesLine(attached: unknown): string | undefined {
  if (!Array.isArray(attached)) return undefined;
  const said: string[] = [];
  for (const raw of attached) {
    if (!raw || typeof raw !== "object") continue;
    const { speaker, voiceId, label } = raw as Record<string, unknown>;
    if (typeof speaker !== "string" || typeof voiceId !== "string") continue;
    said.push(`${speaker} → ${typeof label === "string" && label !== "" ? label : voiceId}`);
  }
  return said.length > 0 ? `Voices: ${said.join(", ")}` : undefined;
}

export async function runFlow(
  workflowRef: string,
  opts: RunFlowOptions,
  deps: WorkflowRunDeps,
): Promise<FlowResult> {
  let workflowId: string;
  try {
    workflowId = await resolveWorkflowId(workflowRef, deps);
  } catch (e) {
    // #931: honor --json — a name/id miss is a structured envelope, not a bare line.
    return resolveIdErrorResult(e, opts.json ?? false);
  }

  // Stage 3B: `opts.inputs` arrives RAW. Asset fields upload their local file
  // and become an assetId here; every other field gets the `@path` expansion.
  // Upload notes stream immediately when the caller streams (they happen before
  // the run exists); otherwise they ride ahead of the returned lines.
  const preface: string[] = [];
  let prepared: PreparedRunInputs;
  try {
    prepared = await prepareRunInputs(
      workflowId,
      opts.inputs,
      deps,
      (line) => {
        if (opts.json) return;
        if (opts.onProgressLine) opts.onProgressLine(line);
        else preface.push(line);
      },
    );
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return {
      code: 1,
      lines: opts.json
        ? // Same envelope asErrorResult renders, so --json stays parseable for a
          // client-side refusal too (#931's rule).
          [JSON.stringify({ ok: false, status: 400, data: { error: { code: "BAD_REQUEST", message } } })]
        : [...preface, message],
    };
  }
  const inputs = prepared.inputs;

  // #1082: say the pre-launch heads-up BEFORE the run is spent — on both the
  // --wait and no-wait paths, and in --json mode too (it goes to stderr, so it
  // can't corrupt the JSON on stdout). It never prompts and never aborts.
  const warned: string[] = [];
  for (const warning of prepared.warnings) {
    warned.push(warning);
    opts.onWarningLine?.(warning);
  }

  const body = {
    workflowId,
    ...(Object.keys(inputs).length > 0 ? { inputs } : {}),
    // #1013: reuse a saved fill by name. Sent alongside `inputs` — the server
    // merges the fill first and lets each explicit input override its key — and
    // omitted entirely when no --fill was passed, so an ordinary run's body is
    // byte-identical to pre-#1013.
    ...(opts.fill && opts.fill.trim() !== "" ? { fill: opts.fill.trim() } : {}),
    // #1079: unattended launch — the server auto-approves every Checkpoint this
    // run reaches. Only ever sent as `true`: omitted when the flag is absent, so
    // an ordinary run's body stays byte-identical to pre-#1079 and no backend
    // can read an explicit `false` as anything but the default.
    ...(opts.autoApprove === true ? { autoApprove: true } : {}),
    // #1084 (F2): the per-run Image Rig re-aim, relayed as the object the flag
    // parsed. A SIBLING of `inputs` (inputs are strings; this is structured), and
    // omitted when the flag wasn't passed, so an ordinary run's body is
    // byte-identical to pre-#1084. The server judges what it points at — it is
    // the only side holding the graph — and answers with the exact key path.
    ...(opts.imageRigOverrides ? { imageRigOverrides: opts.imageRigOverrides } : {}),
    // #1846: the voices this run starts with. A SIBLING of `inputs` for the
    // same reason the rig re-aim is one — inputs are clamped to strings — and
    // omitted when --voices wasn't passed. The server judges the speaker names
    // against the script and the voice ids against the member's ElevenLabs
    // account, and refuses before the run row exists, so nothing is spent.
    ...(opts.voices ? { voices: opts.voices } : {}),
    // #1869: how this run makes its voices. A SIBLING of `voices`, not a merge:
    // a treatment that plays chosen voices takes both, and one where the video
    // model speaks from written words refuses the pair outright rather than
    // charging for voices it would never play. Omitted when the flag wasn't
    // passed, so an ordinary run's body is byte-identical to pre-#1869.
    ...(opts.voiceTreatment ? { voiceTreatment: opts.voiceTreatment } : {}),
    // #1089: name the SURFACE this run was fired from so the Runs board's
    // Launched-via filter can tell a terminal launch from a script hitting the
    // same v2 route. Sent unconditionally (unlike the flags above) because it
    // describes the client, not the launch — every `exodus workflow run` is a
    // CLI run. The route only ever honours the exact string "cli" and downgrades
    // anything else to "programmatic", so an older backend that doesn't know the
    // field simply ignores it and the run starts exactly as it does today.
    launchedVia: "cli",
  };
  const start = await deps.post(RUN_PATH, body);
  if (!start.ok) return asErrorResult(start, opts.json);

  const data = start.data as WorkflowRunStartResponse;
  // #1082: relay any server-side warning the local pre-check didn't already
  // cover. Same stderr seam, so --json stdout stays one clean object.
  for (const warning of serverWarningsToPrint(data?.warnings, warned)) {
    warned.push(warning);
    opts.onWarningLine?.(warning);
  }
  const base = { ...data, workflowId };
  if (opts.json && !opts.wait) return { code: 0, lines: [JSON.stringify(base)] };

  const voicesLine = launchVoicesLine(data?.launchVoices);
  // #1869: what rulebook this run is following, and any heads-up that comes
  // with it. Both silent on a run that froze no rules.
  const provenance = { format: data?.format ?? null, voice: data?.voice ?? null };
  const rulesLine = formatRulesLine(provenance);
  const treatmentLine = voiceTreatmentLine(provenance);
  const advisories = Array.isArray(data?.advisories)
    ? data.advisories.filter((line): line is string => typeof line === "string")
    : [];
  const lines = opts.json
    ? []
    : [
        ...preface,
        "Workflow run started.",
        `runId:        ${data.runId}`,
        `triggerRunId: ${data.triggerRunId}`,
        ...(rulesLine ? [rulesLine] : []),
        ...advisories,
        ...(voicesLine ? [voicesLine] : []),
        ...(treatmentLine ? [treatmentLine] : []),
        `Poll: exodus workflow status --id ${data.runId}`,
      ];

  if (!opts.wait) {
    // #1002: nothing to save yet — files only exist once the run finishes, so
    // say so rather than leaving an empty directory and a silent flag.
    if (opts.out !== undefined && !opts.json) {
      lines.push(
        `Nothing saved to ${opts.out} yet — the run is still going. Add --wait, or save later: exodus workflow status --id ${data.runId} --out ${opts.out}`,
      );
    }
    return { code: 0, lines };
  }

  if (!opts.json && opts.onProgressLine) {
    for (const line of lines) opts.onProgressLine(line);
    lines.length = 0;
  }

  const waited = await waitForRun(
    data.runId,
    { json: opts.json, onProgressLine: opts.onProgressLine, jsonBase: base, out: opts.out },
    deps,
  );
  // In --json mode waitForRun's single line is complete on its own. In human
  // mode, prepend whatever start lines weren't already streamed via onProgress.
  if (opts.json) return waited;
  return { code: waited.code, lines: [...lines, ...waited.lines] };
}
