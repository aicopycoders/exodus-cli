/** Workflow CLI triggers list, enable/disable, and fire flows. Moved from exodus/commands/workflow.ts. */
import type { ApiResponse } from "../../lib/client.js";
import type { VoiceMap } from "../workflow-video-read.js";
import type { WorkflowTrigger, WorkflowContractTrigger, WorkflowContractJson } from "./contractTypes.js";
import { type WorkflowRunDeps, type FlowResult, EXPORT_PATH, TRIGGERS_SET_ENABLED_PATH, TRIGGERS_FIRE_PATH } from "./deps.js";
import { resolveIdErrorResult, resolveWorkflowId, triggerErrorResult } from "./shared.js";
import { waitForRun } from "./wait.js";

// ── Triggers (#893 / MS-8) ───────────────────────────────────────────────
// Triggers carry NO ids — position (1-based to the user) + a fingerprint of
// the trigger's own fields IS the addressing scheme. The CLI reads the live
// trigger list from the export contract in the SAME invocation it acts, and
// sends that fingerprint as `expect`, so a concurrent edit fails loud
// server-side instead of flipping the wrong trigger.

/** A trigger in either form. Every display path below reads only `type`,
 *  `event`/`cron` and `enabled` — the keys both forms share. */
type AnyTrigger = WorkflowTrigger | WorkflowContractTrigger;

/** The `expect` fingerprint the server matches a trigger against by position. */
export function triggerExpect(t: AnyTrigger): {
  type: string;
  event?: string;
  cron?: string;
} {
  return t.type === "event"
    ? { type: "event", event: t.event }
    : { type: "cron", cron: t.cron };
}

function triggerDetail(t: AnyTrigger): string {
  return t.type === "event" ? t.event : t.cron;
}

const NO_TRIGGERS =
  "no triggers — add them via `exodus workflow export` / `import`";

/** One numbered (1-based) row per trigger: `n · type · detail · enabled|disabled`. */
export function formatTriggers(triggers: AnyTrigger[]): string {
  if (triggers.length === 0) return NO_TRIGGERS;
  return triggers
    .map((t, i) => {
      const state = t.enabled ? "enabled" : "disabled";
      return `${i + 1} · ${t.type} · ${triggerDetail(t)} · ${state}`;
    })
    .join("\n");
}

/** Fetch the workflow's export contract and pull its trigger list. */
async function fetchTriggers(
  workflowId: string,
  deps: WorkflowRunDeps,
): Promise<{ ok: true; triggers: WorkflowContractTrigger[] } | { ok: false; res: ApiResponse<unknown> }> {
  const res = await deps.get(`${EXPORT_PATH}?id=${encodeURIComponent(workflowId)}`);
  if (!res.ok) return { ok: false, res };
  const triggers = (res.data as WorkflowContractJson).triggers ?? [];
  return { ok: true, triggers };
}

export async function triggersListFlow(
  workflowRef: string,
  opts: { json: boolean },
  deps: WorkflowRunDeps,
): Promise<FlowResult> {
  let workflowId: string;
  try {
    workflowId = await resolveWorkflowId(workflowRef, deps);
  } catch (e) {
    // #931: honor --json — a name/id miss is a structured envelope, not a bare line.
    return resolveIdErrorResult(e, opts.json ?? false);
  }
  const fetched = await fetchTriggers(workflowId, deps);
  if (!fetched.ok) return triggerErrorResult(fetched.res, "workflow triggers", opts.json);

  if (opts.json) {
    // Machine-friendly: the raw trigger array with its 1-based position stamped.
    return {
      code: 0,
      lines: [JSON.stringify(fetched.triggers.map((t, i) => ({ n: i + 1, ...t })))],
    };
  }
  return { code: 0, lines: [formatTriggers(fetched.triggers)] };
}

/** Shared render for an out-of-range / ambiguous <n> — echoes the live list. */
function triggerIndexError(
  message: string,
  triggers: AnyTrigger[],
  json: boolean,
): FlowResult {
  if (json) {
    return {
      code: 1,
      lines: [JSON.stringify({ ok: false, error: message, triggers: triggers.map((t, i) => ({ n: i + 1, ...t })) })],
    };
  }
  return { code: 1, lines: [message, "", formatTriggers(triggers)] };
}

export async function triggersSetEnabledFlow(
  workflowRef: string,
  n: number,
  enabled: boolean,
  opts: { json: boolean },
  deps: WorkflowRunDeps,
): Promise<FlowResult> {
  const verb = `workflow triggers ${enabled ? "enable" : "disable"}`;
  let workflowId: string;
  try {
    workflowId = await resolveWorkflowId(workflowRef, deps);
  } catch (e) {
    // #931: honor --json — a name/id miss is a structured envelope, not a bare line.
    return resolveIdErrorResult(e, opts.json ?? false);
  }
  const fetched = await fetchTriggers(workflowId, deps);
  if (!fetched.ok) return triggerErrorResult(fetched.res, verb, opts.json);

  const triggers = fetched.triggers;
  const idx = n - 1;
  if (idx < 0 || idx >= triggers.length) {
    return triggerIndexError(
      `Trigger ${n} is out of range — this workflow has ${triggers.length} trigger(s).`,
      triggers,
      opts.json,
    );
  }

  const res = await deps.post(TRIGGERS_SET_ENABLED_PATH, {
    workflowId,
    triggerIndex: idx,
    enabled,
    expect: triggerExpect(triggers[idx]),
  });
  if (!res.ok) return triggerErrorResult(res, verb, opts.json);

  if (opts.json) return { code: 0, lines: [JSON.stringify(res.data)] };
  const lines = [`Trigger ${n} ${enabled ? "enabled" : "disabled"}.`];
  // #1260: the server's arming advisories — e.g. enabling a schedule on a
  // workflow whose required input has no saved default, which would reject
  // every fire at the door. Same rendering as the import summary's warnings;
  // absent from an older backend, so guard the shape.
  const warnings = (res.data as { warnings?: unknown } | null)?.warnings;
  if (Array.isArray(warnings)) {
    for (const w of warnings) {
      if (typeof w === "string") lines.push(`  ⚠ ${w}`);
    }
  }
  return { code: 0, lines };
}

interface TriggerFireResponse {
  runId: string;
}

export async function triggersFireFlow(
  workflowRef: string,
  opts: {
    n?: number;
    text?: string;
    /**
     * #1084 (F2): a per-FIRE Image Rig re-aim. It REPLACES whatever the trigger
     * definition carries rather than merging with it, so a test fire can say
     * "this schedule, but aim the rig here instead" in one command. Omitted =
     * the fire simulates the schedule faithfully, its own overrides included.
     */
    imageRigOverrides?: Record<string, unknown>;
    /**
     * #1863: a per-FIRE voices map, with the same precedence as the re-aim
     * above — it REPLACES whatever voices the trigger definition carries rather
     * than merging with them. Omitted = the fire simulates the schedule
     * faithfully, its own voices included.
     */
    voices?: VoiceMap;
    wait: boolean;
    json: boolean;
    onProgressLine?: (line: string) => void;
  },
  deps: WorkflowRunDeps,
): Promise<FlowResult> {
  const verb = "workflow triggers fire";
  let workflowId: string;
  try {
    workflowId = await resolveWorkflowId(workflowRef, deps);
  } catch (e) {
    // #931: honor --json — a name/id miss is a structured envelope, not a bare line.
    return resolveIdErrorResult(e, opts.json ?? false);
  }
  const fetched = await fetchTriggers(workflowId, deps);
  if (!fetched.ok) return triggerErrorResult(fetched.res, verb, opts.json);

  const triggers = fetched.triggers;
  if (triggers.length === 0) {
    return { code: 1, lines: [`This workflow has no triggers. ${NO_TRIGGERS}`] };
  }

  // <n> is optional only when there's exactly one trigger; otherwise ambiguous.
  let idx: number;
  if (opts.n !== undefined) {
    idx = opts.n - 1;
    if (idx < 0 || idx >= triggers.length) {
      return triggerIndexError(
        `Trigger ${opts.n} is out of range — this workflow has ${triggers.length} trigger(s).`,
        triggers,
        opts.json,
      );
    }
  } else if (triggers.length === 1) {
    idx = 0;
  } else {
    return triggerIndexError(
      `This workflow has ${triggers.length} triggers — specify which one to fire (e.g. \`fire 1\`).`,
      triggers,
      opts.json,
    );
  }

  const t = triggers[idx];
  const n = idx + 1;

  // Preflight the server's rules with friendlier copy.
  if (t.type === "event" && (opts.text === undefined || opts.text === "")) {
    return {
      code: 1,
      lines: [
        `Trigger ${n} fires on the "${t.event}" event — pass --text with the input this run should carry.`,
      ],
    };
  }
  if (t.type === "cron" && opts.text !== undefined) {
    return {
      code: 1,
      lines: [`Trigger ${n} is a cron trigger ("${t.cron}") — it takes no --text.`],
    };
  }

  const res = await deps.post(TRIGGERS_FIRE_PATH, {
    workflowId,
    triggerIndex: idx,
    expect: triggerExpect(t),
    ...(opts.text !== undefined ? { text: opts.text } : {}),
    // #1084 (F2): the per-fire re-aim, when the caller passed one.
    ...(opts.imageRigOverrides
      ? { imageRigOverrides: opts.imageRigOverrides }
      : {}),
    // #1863: the per-fire voices, as the MAP — the route parses it into the
    // list Convex can carry, exactly as the run route does.
    ...(opts.voices ? { voices: opts.voices } : {}),
  });
  if (!res.ok) return triggerErrorResult(res, verb, opts.json);

  const runId = (res.data as TriggerFireResponse).runId;
  const base = { runId, workflowId };

  if (!opts.wait) {
    if (opts.json) return { code: 0, lines: [JSON.stringify(base)] };
    return {
      code: 0,
      lines: [
        `Trigger ${n} fired.`,
        `runId:  ${runId}`,
        "This run executes as the workflow OWNER in the background.",
        `Poll: exodus workflow status --id ${runId}`,
      ],
    };
  }

  const startLines = [
    `Trigger ${n} fired.`,
    `runId:  ${runId}`,
    "This run executes as the workflow OWNER in the background.",
    `Poll: exodus workflow status --id ${runId}`,
  ];
  if (!opts.json && opts.onProgressLine) {
    for (const line of startLines) opts.onProgressLine(line);
  }

  const waited = await waitForRun(
    runId,
    { json: opts.json, onProgressLine: opts.onProgressLine, jsonBase: base },
    deps,
  );
  if (opts.json) return waited;
  const prefix = opts.onProgressLine ? [] : startLines;
  return { code: waited.code, lines: [...prefix, ...waited.lines] };
}
