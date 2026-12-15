/** Workflow CLI run flag parsers (inputs, auto-approve, rigs, voices, fill). Moved from exodus/commands/workflow.ts. */
import { requireLocalPath } from "../../lib/read-bytes.js";
import type { FlagOccurrence } from "../../lib/args.js";
import type { VoiceMap } from "../workflow-video-read.js";
import type { VoiceTreatmentBody } from "./deps.js";

/**
 * Expand a single `--input` value (#508):
 *   - `@@literal` → the literal text `@literal` (one `@` stripped, escape hatch).
 *   - `@path`     → the contents of the file at `path` (resolved from the cwd by
 *                   `readFile`); a missing/unreadable file throws, naming the path.
 *   - anything else is returned untouched.
 * `readFile` is optional so the pure parser stays testable; the run command
 * always injects `deps.readFile`.
 */
export function expandInputValue(
  key: string,
  value: string,
  readFile?: (path: string) => string,
): string {
  if (value.startsWith("@@")) return value.slice(1);
  if (value.startsWith("@")) {
    const filePath = value.slice(1);
    if (!filePath) {
      throw new Error(`--input ${key}=@<file> needs a file path after "@"`);
    }
    if (!readFile) {
      throw new Error(`--input ${key}: cannot load @${filePath} here (no file access)`);
    }
    try {
      return readFile(requireLocalPath(filePath));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      throw new Error(`--input ${key}: could not read file "${filePath}": ${msg}`);
    }
  }
  return value;
}

/**
 * #1150: put a MULTI-CHOICE value into the canonical encoding — the picks
 * comma-joined, trimmed, empties dropped — so `a,b`, `a, b` and a trailing
 * comma all leave this CLI as the one string every other door sends.
 *
 * The reference pair is `splitMultiValue`/`joinMultiValue`
 * (src/components/workflows/runForm.ts), which the run dialog, the +New modal
 * and the chat card all share; exodus cannot import from src/, so these two
 * lines are the mirror of them and must stay word-for-word equivalent.
 *
 * It normalizes only — it VALIDATES nothing. This CLI deliberately checks no
 * membership (an option list can change between describe and launch); the
 * server's launch gate is the authority, and its rejection names the field.
 */
export function normalizeMultiValue(value: string): string {
  return value
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p.length > 0)
    .join(", ");
}

/**
 * Split the repeatable `--input key=value` flags into a map, WITHOUT expanding
 * `@path` values (Stage 3B). The run verb parses raw and expands later, once
 * `describe` has said which fields are Asset Inputs — for those, a bare path is
 * the argument itself and must never be slurped in as utf-8 text.
 */
export function parseRawInputFlags(occurrences: FlagOccurrence[]): Record<string, string> {
  const inputs: Record<string, string> = {};
  for (const { flag, value } of occurrences) {
    if (flag !== "input") continue;
    if (!value) throw new Error("--input requires key=value");
    const eq = value.indexOf("=");
    if (eq <= 0) throw new Error(`--input must be key=value (got "${value}")`);
    const key = value.slice(0, eq).trim();
    if (!key) throw new Error(`--input must include a key (got "${value}")`);
    inputs[key] = value.slice(eq + 1);
  }
  return inputs;
}

export function parseInputFlags(
  occurrences: FlagOccurrence[],
  readFile?: (path: string) => string,
): Record<string, string> {
  const inputs = parseRawInputFlags(occurrences);
  for (const [key, value] of Object.entries(inputs)) {
    inputs[key] = expandInputValue(key, value, readFile);
  }
  return inputs;
}

/**
 * #1259: `--terminal <nodeId>` (#860) used to scope a run to the upstream
 * closure of some end nodes. #1222 repealed partial runs — the server refuses
 * ANY launch that would skip a step — so the flag can no longer do anything but
 * fail. It is still READ purely so an old script gets one plain sentence here
 * instead of a raw server error after a round trip. The flag is no longer
 * advertised in the help text.
 *
 * Throws when the flag appears in any form (`--terminal id`, `--terminal=id`,
 * or bare); returns silently when it doesn't.
 */
export function rejectTerminalFlag(occurrences: FlagOccurrence[]): void {
  if (occurrences.some((o) => o.flag === "terminal")) {
    throw new Error(
      "--terminal is no longer supported: a run now executes the whole " +
        "workflow or it doesn't start. Re-run without --terminal.",
    );
  }
}

/**
 * Detect the bare `--auto-approve` flag (#1079) off the raw argv — the one flag
 * still read that way. It takes no value, so `--auto-approve=yes` has to fail
 * loud rather than be guessed at, and a parsed occurrence cannot tell that form
 * apart from `--auto-approve yes` (both carry the value "yes"). Only the words
 * themselves keep the two apart. Presence is otherwise the whole truth: the
 * flag takes no value, so seeing it at all means it was passed — a strict
 * `=== true` check against the shared flags map would instead read
 * `run --auto-approve "Flow"` as `{"auto-approve": "Flow"}` and silently launch
 * ATTENDED, which is the one failure nobody is around to notice.
 */
export function parseAutoApproveFlag(args: string[]): boolean {
  for (const arg of args) {
    if (arg === "--auto-approve") return true;
    if (arg.startsWith("--auto-approve=")) {
      throw new Error("--auto-approve takes no value — pass it bare");
    }
  }
  return false;
}

/**
 * Read the `--rig-overrides <json|@file.json>` flag (#1084 F2) — the per-run
 * Image Rig re-aim a launch carries. Accepts both `--rig-overrides '<json>'` and
 * `--rig-overrides=@plan.json`; `@path` reads the file (the `--input`
 * convention), and `@@` escapes a literal leading `@`.
 *
 * The JSON is parsed HERE, before the run is requested, for one reason: a typo
 * in a payload should cost a shell error, not a round trip that comes back as an
 * opaque 400. WHAT the payload points at is still the server's call — it is the
 * only side that has the graph — so this parse only insists the text is an
 * object. Returns undefined when the flag was never passed.
 */
export function parseRigOverridesFlag(
  occurrences: FlagOccurrence[],
  readFile?: (path: string) => string,
): Record<string, unknown> | undefined {
  let raw: string | undefined;
  for (const { flag, value } of occurrences) {
    if (flag !== "rig-overrides") continue;
    if (value === undefined || value.startsWith("--")) {
      throw new Error("--rig-overrides requires JSON or @path/to/file.json");
    }
    // Last one wins, matching how the shared flags map treats a repeated flag.
    raw = value;
  }
  if (raw === undefined) return undefined;

  let text = raw.trim();
  if (!text) throw new Error("--rig-overrides requires JSON or @path/to/file.json");
  if (text.startsWith("@@")) {
    text = text.slice(1);
  } else if (text.startsWith("@")) {
    const filePath = text.slice(1);
    if (!filePath) {
      throw new Error("--rig-overrides @<file> needs a file path after \"@\"");
    }
    if (!readFile) {
      throw new Error(
        `--rig-overrides: cannot load @${filePath} here (no file access)`,
      );
    }
    try {
      text = readFile(requireLocalPath(filePath));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      throw new Error(`--rig-overrides: could not read file "${filePath}": ${msg}`);
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(`--rig-overrides is not valid JSON: ${msg}`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(
      "--rig-overrides must be a JSON object keyed by Image Rig node id, e.g. '{\"rig_1\":{\"lines\":{\"line_1\":{\"count\":3}}}}'",
    );
  }
  return parsed as Record<string, unknown>;
}

/**
 * Read the `--voices <json|@voices.json>` flag (#1846) — the voices a run carries
 * from the moment it starts, keyed by the names the script gives its speakers
 * ("HOST 1"), because the planner's character ids (C1, C2) do not exist yet.
 * Same file `exodus video voices <run> --from` reads at the storyboard review,
 * so a brand keeps one voices.json for both.
 *
 * Parsed HERE, before anything is requested, for the `--rig-overrides` reason: a
 * JSON typo should cost a shell error, not a round trip. WHICH speakers and
 * voices are real is the server's call — it holds the script and the member's
 * ElevenLabs account — so this only insists the text is an object.
 */
export function parseVoicesFlag(
  occurrences: FlagOccurrence[],
  readFile?: (path: string) => string,
): VoiceMap | undefined {
  let raw: string | undefined;
  for (const { flag, value } of occurrences) {
    if (flag !== "voices") continue;
    if (value === undefined || value.startsWith("--")) {
      throw new Error("--voices requires JSON or @path/to/voices.json");
    }
    // Last one wins, matching how the shared flags map treats a repeated flag.
    raw = value;
  }
  if (raw === undefined) return undefined;

  let text = raw.trim();
  if (!text) throw new Error("--voices requires JSON or @path/to/voices.json");
  if (text.startsWith("@@")) {
    text = text.slice(1);
  } else if (text.startsWith("@")) {
    const filePath = text.slice(1);
    if (!filePath) {
      throw new Error("--voices @<file> needs a file path after \"@\"");
    }
    if (!readFile) {
      throw new Error(`--voices: cannot load @${filePath} here (no file access)`);
    }
    try {
      text = readFile(requireLocalPath(filePath));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      throw new Error(`--voices: could not read file "${filePath}": ${msg}`);
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(`--voices is not valid JSON: ${msg}`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(
      "--voices must be a JSON object keyed by the script's speaker names, e.g. {\"HOST 1\":\"<voiceId>\"}",
    );
  }
  return parsed as VoiceMap;
}

/**
 * Read the `--voice-treatment <path | json | @file>` flag (#1869) — how this
 * run makes its voices.
 *
 * A path on its own is the whole answer for the treatments that use voices you
 * already have (`--voice-treatment lipsync-retarget`, which still pairs with
 * `--voices`). The treatments where the video model speaks from written words
 * need a description per speaker, which is the JSON form.
 *
 * Parsed HERE, before anything is requested, for the `--voices` reason: a JSON
 * typo should cost a shell error, not a round trip. WHICH treatments and
 * speakers are real is the server's call — it holds the script, the graph and
 * the member's keys — so this only insists the text names something.
 */
export function parseVoiceTreatmentFlag(
  occurrences: FlagOccurrence[],
  readFile?: (path: string) => string,
): VoiceTreatmentBody | undefined {
  const usage =
    "--voice-treatment requires a treatment name, JSON, or @path/to/voice-treatment.json";
  let raw: string | undefined;
  for (const { flag, value } of occurrences) {
    if (flag !== "voice-treatment") continue;
    if (value === undefined || value.startsWith("--")) throw new Error(usage);
    // Last one wins, matching how the shared flags map treats a repeated flag.
    raw = value;
  }
  if (raw === undefined) return undefined;

  let text = raw.trim();
  if (!text) throw new Error(usage);
  let fromFile = false;
  if (text.startsWith("@@")) {
    text = text.slice(1);
  } else if (text.startsWith("@")) {
    const filePath = text.slice(1);
    if (!filePath) {
      throw new Error("--voice-treatment @<file> needs a file path after \"@\"");
    }
    if (!readFile) {
      throw new Error(`--voice-treatment: cannot load @${filePath} here (no file access)`);
    }
    try {
      text = readFile(requireLocalPath(filePath));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      throw new Error(`--voice-treatment: could not read file "${filePath}": ${msg}`);
    }
    fromFile = true;
  }
  // A bare word is the whole treatment, and which words are real is the
  // server's call. Only a file, or text that opens an object, is JSON.
  if (!fromFile && !text.startsWith("{")) return { path: text };

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(`--voice-treatment is not valid JSON: ${msg}`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(
      '--voice-treatment must be a treatment name, or a JSON object like {"path":"native-prompt","describe":{"HOST 1":"..."}}',
    );
  }
  return parsed as VoiceTreatmentBody;
}

/**
 * Read the `--fill <name>` flag (#1013) — the saved fill a run launches from.
 * Accepts both `--fill name` and `--fill=name`, mirroring the `--input` parse
 * convention; a fill silently dropped would launch the WRONG run. Returns
 * undefined when the flag was never passed; throws when it was passed empty.
 */
export function parseFillFlag(occurrences: FlagOccurrence[]): string | undefined {
  let name: string | undefined;
  for (const { flag, value } of occurrences) {
    if (flag !== "fill") continue;
    // A bare trailing `--fill`, or one followed by another flag, names nothing.
    if (value === undefined || value.startsWith("--")) {
      throw new Error("--fill requires a saved fill's name");
    }
    const trimmed = value.trim();
    if (!trimmed) throw new Error("--fill requires a saved fill's name");
    // Last one wins, matching how the shared flags map treats a repeated flag.
    name = trimmed;
  }
  return name;
}
