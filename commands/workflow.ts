import { runMemberEdit } from "./member-edits.js";
import type { FlagOccurrence } from "../lib/args.js";
// #1788: the video park classifier and its next-step lines, so `--wait` stops
// at a storyboard gate / final watch with the SAME words the old `exodus video
// status` printed. COP-590 moved them out of video.ts with the old commands;
// workflow-video-read.ts imports only types from this module in return.
import { type VoiceMap } from "./workflow-video-read.js";
export type { WorkflowNodeKind, WorkflowSlotState, WorkflowSlot, WorkflowNode, WorkflowEdge, WorkflowTriggerEvent, ImageRigLineOverride, ImageRigPlanOverride, ImageRigNodeOverride, ImageRigOverrides, VoiceRequest, TriggerVoiceMap, WorkflowTrigger, WorkflowContractTrigger, WorkflowContractJson, UnresolvedWorkflowRef, WorkflowImportResult, GraphIssueCode, GraphIssue, WorkflowImportErrorCode, WorkflowImportError } from "./workflow/contractTypes.js";
export type { WorkflowPortType, WorkflowPrimerKind, WorkflowDurationSpec, CatalogVideoModel, WorkflowParamKind, CatalogInput, CatalogParam, CatalogBot, WorkflowCatalog, WorkflowBriefSource, WorkflowMediaType, WorkflowEntryFieldType, WorkflowInputDescriptor, WorkflowPrerequisiteDescriptor, WorkflowOutputDescriptor, WorkflowDeliveryDescriptor, WorkflowDescribeResponse, WorkflowTemplateListItem, WorkflowTemplatesResponse, WorkflowListItem, WorkflowListResponse, WorkflowVersion, WorkflowVersionsResponse } from "./workflow/catalogTypes.js";
import { type FlowResult, defaultDeps, type VoiceTreatmentBody } from "./workflow/deps.js";
export type { WorkflowRunDeps, FlowResult, VoiceTreatmentBody } from "./workflow/deps.js";
export { resolveWorkflowId } from "./workflow/shared.js";
import { listFlow, describeFlow } from "./workflow/describe.js";
export { formatWorkflowList, deliveryTypeWord, deliveryContractLines, formatDescribe, listFlow, describeFlow } from "./workflow/describe.js";
import { botsFlow } from "./workflow/bots.js";
export { formatBotsList, formatBotDetail, botsFlow } from "./workflow/bots.js";
import { templatesListFlow, templatesExportFlow, schemaFlow } from "./workflow/templatesSchema.js";
import { exportFlow, parseVersionFlag, versionsFlow, importFlow, validateFlow } from "./workflow/importExport.js";
export { type DeliverySaveResult, workflowFilenameSlug, saveDeliveries } from "./workflow/deliveries.js";
import { statusFlow } from "./workflow/status.js";
export { formatRecentRuns, formatWorkflowRun, statusFlow } from "./workflow/status.js";
import { parseRawInputFlags, rejectTerminalFlag, parseAutoApproveFlag, parseRigOverridesFlag, parseVoicesFlag, parseVoiceTreatmentFlag, parseFillFlag } from "./workflow/runFlags.js";
export { parseRawInputFlags, parseInputFlags, rejectTerminalFlag, parseAutoApproveFlag, parseRigOverridesFlag, parseVoicesFlag, parseVoiceTreatmentFlag, parseFillFlag } from "./workflow/runFlags.js";
export { ASSET_UPLOAD_POLICY } from "./workflow/assetUpload.js";
export { NO_DELIVERIES_WARNING, noDeliveriesWarning, serverWarningsToPrint } from "./workflow/prepareInputs.js";
import { runFlow } from "./workflow/run.js";
import { triggersListFlow, triggersSetEnabledFlow, triggersFireFlow } from "./workflow/triggers.js";
import { inboxFlow } from "./workflow/inbox.js";
export { type WorkflowInboxRow, type WorkflowInboxResponse, formatAge, parkBadge, invocationBadge, formatInbox, inboxFlow, INBOX_TRUNCATED } from "./workflow/inbox.js";
import { cancelRunFlow, repairFlow, parseSlotFlags, answerFlow } from "./workflow/parkActions.js";
export { cancelRunFlow, repairFlow, parseSlotFlags, answerFlow } from "./workflow/parkActions.js";
import { checkpointShowFlow } from "./workflow/checkpointShow.js";
export { checkpointShowFlow } from "./workflow/checkpointShow.js";
import { checkpointApproveFlow, checkpointEditFlow, checkpointRetryFlow, checkpointCancelFlow } from "./workflow/checkpointActions.js";
export { parseRejectItems, checkpointApproveFlow, checkpointEditFlow, checkpointRetryFlow, checkpointCancelFlow } from "./workflow/checkpointActions.js";
import { presetsFlow } from "./workflow/presets.js";
import { recoveryFlow } from "./workflow/recovery.js";
import { helpText, RETIRED_GATE_VERB_POINTER } from "./workflow/help.js";
export { helpText };
import { workflowDoc } from "./workflow/doc.js";
import { organize } from "./workflow/organization.js";
export { triggerExpect, formatTriggers, triggersListFlow, triggersSetEnabledFlow, triggersFireFlow } from "./workflow/triggers.js";
export { runFlow } from "./workflow/run.js";
export { formatWorkflowVersions, formatImportSummary, exportFlow, parseVersionFlag, versionsFlow, importFlow, validateFlow } from "./workflow/importExport.js";
export { formatTemplatesList, formatSchema, templatesListFlow, templatesExportFlow, schemaFlow } from "./workflow/templatesSchema.js";
export { formatRulesLine, boardDrawsThePlaceFirst, pauseAheadLine, formatPauseNotice, voiceTreatmentLine } from "./workflow/pause.js";
export type { WorkflowRunStatus, WorkflowNodeRunStatus, ArtifactItemIdentity, WorkflowArtifact, WorkflowRunOutput, WorkflowOutputSlotType, WorkflowRunDelivery, WorkflowRunNode, WorkflowCounts, WorkflowRunSession, WorkflowPauseReason, WorkflowPendingSlot, RunFormatProvenance, VoicePath, RunVoiceProvenance, RunProvenance, WorkflowRun, WorkflowRunProjection } from "./workflow/runTypes.js";

const VALUE_FLAGS = new Set([
  "id",
  "input",
  "out",
  "category",
  "slug",
  "update",
  // #1259: --terminal is REFUSED now (partial runs were repealed by #1222), but
  // it stays listed here so parsePositional still skips its value — otherwise
  // `run --terminal out-a "Flow"` would read "out-a" as the workflow name and
  // complain about the wrong thing instead of naming the dead flag.
  "terminal",
  // #1013: `workflow run <ref> --fill <name>` takes a saved fill's name.
  "fill",
  // #893: `workflow triggers <ref> fire --text "..."` takes a value.
  "text",
  // #892: schema section filters.
  "kind",
  "face",
  "version",
  // #891: value-taking flags on the checkpoint/repair/answer verbs, so
  // parsePositional skips their values when extracting positionals.
  "file",
  "reason",
  "slot",
  // #1014: `workflow checkpoint <runId> approve --reject 2,5` takes a value.
  "reject",
  // #1084 (F2): `workflow run <ref> --rig-overrides <json|@file>` takes a value.
  "rig-overrides",
  // #1846: `workflow run <ref> --voices <json|@voices.json>` takes a value.
  "voices",
  // #1869: `workflow run <ref> --voice-treatment <path|json|@file>` takes one.
  "voice-treatment",
  // #1144: `workflow checkpoint <runId> retry --note "..."` takes a value.
  "note",
]);

// ── Command dispatch ─────────────────────────────────────────────────────

function flagString(flags: Record<string, string | boolean>, name: string): string | undefined {
  const v = flags[name];
  return typeof v === "string" ? v : undefined;
}

function parsePositional(args = process.argv.slice(3)): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < args.length) {
    const arg = args[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2).split("=", 1)[0] ?? "";
      if (!arg.includes("=") && VALUE_FLAGS.has(key)) i += 2;
      else i++;
      continue;
    }
    out.push(arg);
    i++;
  }
  return out;
}

async function printResult(result: FlowResult): Promise<void> {
  for (const line of result.lines) console.log(line);
  if (result.code !== 0) process.exit(result.code);
}

/** Read all of stdin to a string. */
async function readAllStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf-8");
}

/**
 * Resolve piped stdin as an edit source: only when neither --text nor --file
 * was given AND stdin is not a TTY (i.e. it was piped/redirected). A single
 * trailing newline is stripped. Returns undefined when stdin isn't a source.
 */
async function maybeReadStdin(flags: Record<string, string | boolean>): Promise<string | undefined> {
  if (flagString(flags, "text") !== undefined || flagString(flags, "file") !== undefined) {
    return undefined;
  }
  if (process.stdin.isTTY) return undefined;
  const raw = await readAllStdin();
  if (raw.length === 0) return undefined;
  return raw.endsWith("\n") ? raw.slice(0, -1) : raw;
}

export async function run(flags: Record<string, string | boolean>, occurrences: FlagOccurrence[]): Promise<void> {
  const [sub, ...rest] = parsePositional();
  if (sub === "delete") return (await import("./member-actions.js")).memberAction();
  if (["inspect", "rename", "archive", "restore"].includes(sub)) {
    return runMemberEdit("workflow/" + sub, process.argv.slice(3));
  }
  const json = !!flags["json"];

  if (!sub) return console.log(helpText);
  if (sub === "doc") return workflowDoc(process.argv.slice(process.argv.indexOf("doc", 3) + 1), json);
  if (["folder", "starters", "init"].includes(sub)) return organize(json);

  if (sub === "presets") return printResult(await presetsFlow(process.argv.slice(4)));
  if (sub === "retry" || (sub === "checkpoint" && rest[1] === "replace")) {
    return printResult(await recoveryFlow(process.argv.slice(3)));
  }
  if (sub === "list") return printResult(await listFlow(json, defaultDeps));

  if (sub === "describe") {
    const workflowRef = rest[0];
    if (!workflowRef) {
      console.error("Error: workflow describe requires <workflowId|name>.");
      console.log("Usage: exodus workflow describe <workflowId|name> [--json]");
      process.exit(1);
    }
    return printResult(await describeFlow(workflowRef, { json }, defaultDeps));
  }

  if (sub === "bots") {
    return printResult(
      await botsFlow(
        { category: flagString(flags, "category"), slug: flagString(flags, "slug"), json },
        defaultDeps,
      ),
    );
  }

  if (sub === "templates") {
    const action = rest[0];
    if (!action || action === "list") {
      return printResult(await templatesListFlow(json, defaultDeps));
    }
    if (action === "export") {
      const key = rest[1];
      if (!key) {
        console.error("Error: workflow templates export requires <key>.");
        console.log("Usage: exodus workflow templates export <key> [--out <file>] [--json]");
        process.exit(1);
      }
      return printResult(
        await templatesExportFlow(key, { out: flagString(flags, "out"), json }, defaultDeps),
      );
    }
    console.error(`Unknown templates action: "${action}"`);
    console.log("Usage: exodus workflow templates [list] | exodus workflow templates export <key>");
    process.exit(1);
  }

  if (sub === "schema") {
    return printResult(
      await schemaFlow(
        { json, kind: flagString(flags, "kind"), face: flagString(flags, "face") },
        defaultDeps,
      ),
    );
  }

  if (sub === "validate") {
    const file = rest[0];
    if (!file) {
      console.error("Error: workflow validate requires <file>.");
      console.log("Usage: exodus workflow validate <file> [--update <workflowId>] [--json]");
      process.exit(1);
    }
    return printResult(
      await validateFlow(file, { json, update: flagString(flags, "update") }, defaultDeps),
    );
  }

  if (sub === "run") {
    const workflowRef = rest[0];
    if (!workflowRef) {
      console.error("Error: workflow run requires <workflowId|name>.");
      console.log(
        "Usage: exodus workflow run <workflowId|name> [--fill <name>] [--input key=value ...] [--input <fileField>=./path/to/file ...] [--rig-overrides <json|@file>] [--voices <json|@voices.json>] [--voice-treatment <name|json|@file>] [--auto-approve] [--wait] [--json]",
      );
      process.exit(1);
    }
    let inputs: Record<string, string>;
    let fill: string | undefined;
    let autoApprove: boolean;
    let imageRigOverrides: Record<string, unknown> | undefined;
    let voices: VoiceMap | undefined;
    let voiceTreatment: VoiceTreatmentBody | undefined;
    try {
      // Stage 3B: parse RAW. runFlow expands `@path` text inputs and uploads
      // file inputs once describe has said which fields are which.
      inputs = parseRawInputFlags(occurrences);
      // #1259: --terminal (partial runs, #860) was repealed by #1222. Refuse it
      // HERE, before a single request goes out, so an old script gets one plain
      // sentence instead of a raw server error.
      rejectTerminalFlag(occurrences);
      fill = parseFillFlag(occurrences);
      // #1079: --auto-approve alone still reads the raw words, because only they
      // tell `--auto-approve=yes` (refused) from `--auto-approve yes` (the flag
      // plus a positional). See parseAutoApproveFlag.
      autoApprove = parseAutoApproveFlag(process.argv.slice(3));
      // #1084 (F2): --rig-overrides is parsed HERE, before anything is
      // requested — a JSON typo must cost a shell error, not a run.
      imageRigOverrides = parseRigOverridesFlag(occurrences, defaultDeps.readFile);
      // #1846: --voices is parsed here for the same reason — a typo in the
      // brand's voices.json must cost a shell error, not a run.
      voices = parseVoicesFlag(occurrences, defaultDeps.readFile);
      // #1869: and --voice-treatment, for the same reason again.
      voiceTreatment = parseVoiceTreatmentFlag(occurrences, defaultDeps.readFile);
    } catch (e) {
      console.error(`Error: ${e instanceof Error ? e.message : String(e)}`);
      process.exit(1);
    }
    return printResult(
      await runFlow(
        workflowRef,
        {
          inputs,
          // #1013: reuse a saved fill by name; --input still wins per key.
          fill,
          // #1079: parsed off the raw argv above (parseAutoApproveFlag), never
          // the shared flags map. No VALUE_FLAGS entry either — that set only
          // exists so parsePositional can skip a flag's VALUE, and this flag
          // takes none.
          autoApprove,
          // #1084 (F2): the per-run Image Rig re-aim, parsed above.
          imageRigOverrides,
          // #1846: the voices this run starts with, parsed above.
          voices,
          // #1869: how this run makes them, parsed above.
          voiceTreatment,
          wait: flags["wait"] === true,
          json,
          // #1002: --out saves the finished run's deliverables (needs --wait).
          out: flagString(flags, "out"),
          onProgressLine: (line) => console.log(line),
          // #1082: warnings go to STDERR — visible in a terminal, and harmless
          // to a `--json` consumer piping stdout.
          onWarningLine: (line) => console.error(line),
        },
        defaultDeps,
      ),
    );
  }

  if (sub === "status") {
    return printResult(
      await statusFlow(
        { id: flagString(flags, "id"), json, out: flagString(flags, "out") },
        defaultDeps,
      ),
    );
  }

  if (sub === "versions") {
    const workflowRef = rest[0];
    if (!workflowRef) {
      console.error("Error: workflow versions requires <workflowId|name>.");
      console.log("Usage: exodus workflow versions <workflowId|name> [--json]");
      process.exit(1);
    }
    return printResult(await versionsFlow(workflowRef, { json }, defaultDeps));
  }

  if (sub === "export") {
    const workflowRef = rest[0];
    if (!workflowRef) {
      console.error("Error: workflow export requires <workflowId|name>.");
      console.log("Usage: exodus workflow export <workflowId|name> [--out <file>] [--version <n>]");
      process.exit(1);
    }
    let version: number | undefined;
    try {
      version = parseVersionFlag(flags);
    } catch (e) {
      console.error(`Error: ${e instanceof Error ? e.message : String(e)}`);
      process.exit(1);
    }
    return printResult(
      await exportFlow(workflowRef, { out: flagString(flags, "out"), json, version }, defaultDeps),
    );
  }

  if (sub === "import") {
    const file = rest[0];
    if (!file) {
      console.error("Error: workflow import requires <file>.");
      console.log("Usage: exodus workflow import <file> [--update <workflowId>] [--dry-run] [--json]");
      process.exit(1);
    }
    return printResult(
      await importFlow(
        file,
        { dryRun: flags["dry-run"] === true, json, update: flagString(flags, "update") },
        defaultDeps,
      ),
    );
  }

  // ── Park cluster (#891) ────────────────────────────────────────────────

  if (sub === "inbox") {
    return printResult(await inboxFlow(json, defaultDeps));
  }

  // #1012: the Gate node retired in 2.0, and with it every `workflow gate`
  // subverb. The command stays mounted so an old script (or muscle memory) gets
  // a pointer instead of "unknown subcommand", and exits non-zero so an
  // automation that still calls it FAILS rather than quietly doing nothing.
  if (sub === "gate") {
    console.error(RETIRED_GATE_VERB_POINTER);
    process.exit(1);
  }

  // ── Checkpoint cluster (#998) ──────────────────────────────────────────

  if (sub === "checkpoint") {
    const runId = rest[0];
    if (!runId) {
      console.error("Error: workflow checkpoint requires <runId>.");
      console.log('Usage: exodus workflow checkpoint <runId> [show | edit <n> | approve [--reject <n,..>] | retry | cancel]');
      process.exit(1);
    }
    const action = rest[1];

    // No action (or an explicit `show`) → print the paused step and its output.
    if (!action || action === "show") {
      return printResult(await checkpointShowFlow(runId, { json }, defaultDeps));
    }

    if (action === "edit") {
      const n = parseTriggerIndex(rest[2]);
      if (n === undefined) {
        console.error("Error: checkpoint edit needs a 1-based output number <n>.");
        console.log(`Usage: exodus workflow checkpoint <runId> edit <n> [--text "..." | --file <path> | (stdin)]`);
        process.exit(1);
      }
      const stdin = await maybeReadStdin(flags);
      return printResult(
        await checkpointEditFlow(
          runId,
          n,
          { text: flagString(flags, "text"), file: flagString(flags, "file"), stdin },
          { json },
          defaultDeps,
        ),
      );
    }

    if (action === "approve") {
      return printResult(
        await checkpointApproveFlow(
          runId,
          {
            wait: flags["wait"] === true,
            json,
            onProgressLine: (line) => console.log(line),
            // #1014: passed raw — the flow parses it, so a bad value comes back
            // as a normal (--json-shaped) error instead of a bare exit.
            ...(flags["reject"] !== undefined
              ? { reject: flagString(flags, "reject") ?? "" }
              : {}),
          },
          defaultDeps,
        ),
      );
    }

    if (action === "retry") {
      return printResult(
        await checkpointRetryFlow(
          runId,
          {
            wait: flags["wait"] === true,
            json,
            // #1144: ride the redo with a correction the re-run can follow.
            ...(flags["note"] !== undefined
              ? { note: flagString(flags, "note") }
              : {}),
            onProgressLine: (line) => console.log(line),
          },
          defaultDeps,
        ),
      );
    }

    if (action === "cancel") {
      return printResult(
        await checkpointCancelFlow(runId, { reason: flagString(flags, "reason"), json }, defaultDeps),
      );
    }

    console.error(`Error: unknown checkpoint action "${action}" (expected show, edit, approve, retry, or cancel).`);
    process.exit(1);
  }

  // #1231: cancel is its own top-level verb — a run does NOT have to be parked
  // to be stopped, so burying it under `checkpoint` hid it from exactly the
  // person watching a queued or running job burn money. The checkpoint door
  // above still works and reaches the same flow.
  if (sub === "cancel") {
    const runId = rest[0];
    if (!runId) {
      console.error("Error: workflow cancel requires <runId>.");
      console.log('Usage: exodus workflow cancel <runId> [--reason "..."] [--json]');
      process.exit(1);
    }
    return printResult(
      await cancelRunFlow(runId, { reason: flagString(flags, "reason"), json }, defaultDeps),
    );
  }

  if (sub === "repair") {
    const runId = rest[0];
    if (!runId) {
      console.error("Error: workflow repair requires <runId>.");
      console.log("Usage: exodus workflow repair <runId> retry|skip|kill [--wait]");
      process.exit(1);
    }
    const action = rest[1];
    if (action !== "retry" && action !== "skip" && action !== "kill") {
      console.error(`Error: workflow repair needs an action (retry, skip, or kill)${action ? ` — got "${action}"` : ""}.`);
      console.log("Usage: exodus workflow repair <runId> retry|skip|kill [--wait]");
      process.exit(1);
    }
    return printResult(
      await repairFlow(
        runId,
        action,
        { wait: flags["wait"] === true, json, onProgressLine: (line) => console.log(line) },
        defaultDeps,
      ),
    );
  }

  if (sub === "answer") {
    const runId = rest[0];
    if (!runId) {
      console.error("Error: workflow answer requires <runId>.");
      console.log("Usage: exodus workflow answer <runId> --slot key=value [--slot key=value ...]");
      process.exit(1);
    }
    let values: Record<string, string>;
    try {
      values = parseSlotFlags(occurrences);
    } catch (e) {
      console.error(`Error: ${e instanceof Error ? e.message : String(e)}`);
      process.exit(1);
    }
    return printResult(await answerFlow(runId, values, { json }, defaultDeps));
  }

  if (sub === "triggers") {
    const workflowRef = rest[0];
    if (!workflowRef) {
      console.error("Error: workflow triggers requires <workflowId|name>.");
      console.log("Usage: exodus workflow triggers <workflowId|name> [enable|disable <n> | fire [<n>]] [--json]");
      process.exit(1);
    }
    const action = rest[1];

    // No action → LIST.
    if (!action) return printResult(await triggersListFlow(workflowRef, { json }, defaultDeps));

    if (action === "enable" || action === "disable") {
      const n = parseTriggerIndex(rest[2]);
      if (n === undefined) {
        console.error(`Error: workflow triggers ${action} requires a 1-based trigger number <n>.`);
        console.log(`Usage: exodus workflow triggers <workflowId|name> ${action} <n>`);
        process.exit(1);
      }
      return printResult(
        await triggersSetEnabledFlow(workflowRef, n, action === "enable", { json }, defaultDeps),
      );
    }

    if (action === "fire") {
      // <n> optional; when present it must be a valid 1-based index.
      let n: number | undefined;
      if (rest[2] !== undefined) {
        n = parseTriggerIndex(rest[2]);
        if (n === undefined) {
          console.error(`Error: trigger number must be a positive integer (got "${rest[2]}").`);
          process.exit(1);
        }
      }
      // #1084 (F2): same parse the run verb uses — a bad payload must fail
      // here, before a run fires on the owner's keys.
      let fireOverrides: Record<string, unknown> | undefined;
      // #1863: and the per-fire voices, parsed here for the same reason.
      let fireVoices: VoiceMap | undefined;
      try {
        fireOverrides = parseRigOverridesFlag(occurrences, defaultDeps.readFile);
        fireVoices = parseVoicesFlag(occurrences, defaultDeps.readFile);
      } catch (e) {
        console.error(`Error: ${e instanceof Error ? e.message : String(e)}`);
        process.exit(1);
      }
      return printResult(
        await triggersFireFlow(
          workflowRef,
          {
            n,
            text: flagString(flags, "text"),
            imageRigOverrides: fireOverrides,
            voices: fireVoices,
            wait: flags["wait"] === true,
            json,
            onProgressLine: (line) => console.log(line),
          },
          defaultDeps,
        ),
      );
    }

    console.error(`Error: unknown triggers action "${action}" (expected enable, disable, or fire).`);
    console.log("Usage: exodus workflow triggers <workflowId|name> [enable|disable <n> | fire [<n>]] [--json]");
    process.exit(1);
  }

  console.error(`Unknown subcommand: "${sub}"\n`);
  console.log(helpText);
  process.exit(1);
}

/** Parse a user-facing 1-based trigger number; undefined if not a positive int. */
function parseTriggerIndex(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  if (!/^\d+$/.test(raw)) return undefined;
  const n = Number(raw);
  return n >= 1 ? n : undefined;
}
