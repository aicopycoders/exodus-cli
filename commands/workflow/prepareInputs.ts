/** Workflow CLI run input preparation and pre-launch warnings. Moved from exodus/commands/workflow.ts. */
import { isLocalPath } from "../../lib/read-bytes.js";
import { formatApiError } from "../../lib/format.js";
import type { WorkflowMediaType, WorkflowInputDescriptor, WorkflowDescribeResponse } from "./catalogTypes.js";
import { type WorkflowRunDeps, DESCRIBE_PATH } from "./deps.js";
import { isRecord } from "./shared.js";
import { expandInputValue, normalizeMultiValue } from "./runFlags.js";
import { sizeLabel, acceptedLabel, looksLikePath, type PlannedAssetUpload, planAssetUpload, pushAssetFile, looksLikeFileArgument } from "./assetUpload.js";

/**
 * One error line per bad `--input`, or a short list when several are bad — the
 * member fixes them all in one edit instead of discovering them one run at a
 * time. Each line already starts with `--input <field>:`, so the list needs no
 * extra labeling.
 */
function formatInputProblems(problems: string[]): string {
  if (problems.length === 1) return problems[0];
  return [
    `${problems.length} of the --input values can't be used:`,
    ...problems.map((line) => `  ${line}`),
  ].join("\n");
}

/**
 * When an upload dies partway, the files that already registered are real and
 * reusable — name their ids so the next attempt skips them instead of leaving
 * orphaned rows nobody can point at.
 */
function withReusableAssetIds(
  message: string,
  done: Array<{ field: string; assetId: string }>,
): string {
  if (done.length === 0) return message;
  const flags = done.map((d) => `--input ${d.field}=${d.assetId}`).join(" ");
  return (
    `${message}\n` +
    `These files did upload — pass their ids to skip re-uploading them: ${flags}`
  );
}

/**
 * #1082: the one-line heads-up a run deserves when the workflow promises
 * NOTHING. Spelled once so the pre-launch warning and any test that pins it
 * can't drift.
 */
export const NO_DELIVERIES_WARNING =
  "Warning: this workflow has no Output node — the run will finish with no named " +
  "deliveries (nothing for --out to save, and nothing to send to a webhook).";

/**
 * #1082: decide, from the describe response the run flow already fetches,
 * whether to warn BEFORE the run is spent.
 *
 * The rule is deliberately conservative — "no deliveries" has to be a fact the
 * payload states, never something inferred:
 *   - `deliveries: []`      → warn (the backend says: no named slots).
 *   - `deliveries: [...]`   → silent.
 *   - no `deliveries` key   → silent. A pre-#1082 backend's `outputs: []` is
 *     NOT the same fact (codex review): `outputs` lists WIRED producers, so a
 *     workflow whose only Output node is unwired also reports `outputs: []`
 *     while still declaring a named (unfulfilled) slot — warning on it would
 *     tell that member their Output node doesn't exist. A false alarm before a
 *     real run is worse than no warning at all.
 */
export function noDeliveriesWarning(described: unknown): string | undefined {
  if (!isRecord(described)) return undefined;
  const deliveries = described["deliveries"];
  if (Array.isArray(deliveries)) {
    return deliveries.length === 0 ? NO_DELIVERIES_WARNING : undefined;
  }
  return undefined;
}

/**
 * #1082: fold the run-start response's optional `warnings: string[]` (an
 * additive server field) in with what the CLI already warned about locally,
 * dropping anything that would say the same thing twice.
 *
 * The local describe pre-check is the PRIMARY mechanism — it works against a
 * backend too old to send `warnings` at all — so on a tie the local wording
 * wins and the server's copy is dropped. Matching is on a punctuation-blind key
 * plus a topic guard, because the two sides word the same fact differently.
 */
export function serverWarningsToPrint(
  serverWarnings: unknown,
  alreadyPrinted: string[],
): string[] {
  if (!Array.isArray(serverWarnings)) return [];
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const printedKeys = new Set(alreadyPrinted.map(key));
  const saidNoDeliveries = alreadyPrinted.includes(NO_DELIVERIES_WARNING);
  const out: string[] = [];
  for (const raw of serverWarnings) {
    if (typeof raw !== "string") continue;
    const text = raw.trim();
    if (text === "") continue;
    const k = key(text);
    if (printedKeys.has(k)) continue;
    // Same fact, different words: our pre-check already covered it.
    if (saidNoDeliveries && (k.includes("no output node") || k.includes("no named deliver"))) {
      continue;
    }
    printedKeys.add(k);
    out.push(text);
  }
  return out;
}

/**
 * Turn the RAW `--input` values into the values the run route wants (Stage 3B).
 *
 * Asset Input fields (`source: "asset"` in describe) take a LOCAL FILE PATH:
 * the CLI uploads it and substitutes the returned assetId. Every other field
 * keeps the historical `@path` text-expansion. A required asset field with no
 * `--input` fails here, before a run is spent, naming the flag to pass — the
 * CLI has no interactive prompts by design.
 *
 * #1095: an asset field also accepts an http(s) URL. That one is relayed as
 * typed — intake fetches, validates and registers it server-side — so the CLI
 * neither stats nor uploads it.
 *
 * The describe fetch is a COURTESY preflight, but only for TEXT: if it fails we
 * fall through to the pre-3B behavior (expand `@path`, relay values verbatim)
 * — unless a value looks like a local file, in which case there is no honest
 * fallback (a path would ride as literal text, and `@./photo.png` would slurp
 * binary into the JSON body) and we stop instead of spending a doomed run.
 *
 * Uploads run in TWO passes: every local file is checked first, then — and only
 * then — the bytes move. That way a bad third file can't leave the first two
 * registered with nothing pointing at them.
 *
 * #1082: the same describe payload also answers "does this workflow promise
 * anything?", so the returned `warnings` ride back out with the prepared inputs
 * — the caller prints them to stderr before spending the run. Warnings never
 * block: they are said once and the launch continues.
 */
export interface PreparedRunInputs {
  inputs: Record<string, string>;
  /** #1082: pre-launch heads-ups, in the order they should be said. */
  warnings: string[];
}

export async function prepareRunInputs(
  workflowId: string,
  raw: Record<string, string>,
  deps: WorkflowRunDeps,
  note: (line: string) => void,
): Promise<PreparedRunInputs> {
  const described = await deps.get(`${DESCRIBE_PATH}?id=${encodeURIComponent(workflowId)}`);
  if (!described.ok) {
    const fileish = Object.keys(raw).filter((key) => looksLikeFileArgument(raw[key], deps));
    if (fileish.length > 0) {
      const reason = formatApiError(described).split("\n")[0];
      throw new Error(
        `--input ${fileish.join(", ")}: couldn't confirm this workflow's inputs ` +
          `(describe failed: ${reason}) — retry, or pass an already-uploaded asset id ` +
          `instead of a file path.`,
      );
    }
    const text: Record<string, string> = {};
    for (const [key, value] of Object.entries(raw)) {
      text[key] = expandInputValue(key, value, deps.readFile);
    }
    // Describe failed, so we know nothing about the exit contract either — no
    // warning, same as pre-#1082.
    return { inputs: text, warnings: [] };
  }

  // #1082: the exit-contract pre-check. Computed here (the only place describe
  // is read on the run path) and carried out with the inputs.
  const warnings: string[] = [];
  const noDeliveries = noDeliveriesWarning(described.data);
  if (noDeliveries) warnings.push(noDeliveries);

  const descriptors = (described.data as Partial<WorkflowDescribeResponse>).inputs ?? [];
  const assetFields = new Map<string, WorkflowInputDescriptor>();
  // #1150: the multi-choice fields, by key. Their answer is ONE string (the
  // picks comma-joined), and this is the only place the CLI knows which fields
  // those are — describe is what says so.
  const multiFields = new Set<string>();
  for (const descriptor of descriptors) {
    if (descriptor?.source === "asset") assetFields.set(descriptor.fieldName, descriptor);
    if (descriptor?.type === "multi-select") multiFields.add(descriptor.fieldName);
  }

  // #1259: this check used to be skipped for a `--terminal` (scoped) run, whose
  // closure might not contain the Asset Input node at all. #1222 repealed
  // partial runs — every run covers the whole graph — so a required file input
  // left blank is always a miss, and the check always runs.
  const missing = [...assetFields.values()].filter(
    (d) => d.required && (raw[d.fieldName] ?? "").trim() === "",
  );
  if (missing.length > 0) {
    const names = missing.map((d) => d.fieldName).join(", ");
    const first = missing[0];
    throw new Error(
      `Missing required file input(s): ${names}. Pass each one as a local file ` +
        `or a URL — e.g. --input ${first.fieldName}=./path/to/file or ` +
        `--input ${first.fieldName}=https://…` +
        (first.assetType ? ` (${acceptedLabel(first.assetType)})` : ""),
    );
  }

  // ── Pass 1: settle every value locally, collecting EVERY problem ─────────
  const prepared: Record<string, string> = {};
  const planned: PlannedAssetUpload[] = [];
  const problems: string[] = [];
  for (const [key, value] of Object.entries(raw)) {
    const descriptor = assetFields.get(key);
    if (!descriptor) {
      try {
        const expanded = expandInputValue(key, value, deps.readFile);
        // #1150: a multi-choice answer is normalized AFTER any @file expansion
        // — the list may well have come out of a file — so what leaves this CLI
        // is the same string the run dialog would have sent.
        prepared[key] = multiFields.has(key)
          ? normalizeMultiValue(expanded)
          : expanded;
      } catch (e) {
        problems.push(e instanceof Error ? e.message : String(e));
      }
      continue;
    }
    // #1095: an http(s) URL is a launch value the SERVER settles — intake
    // fetches, type/size-checks and registers it before the run starts. The
    // CLI's only job is to not mistake one for a file path (looksLikePath is
    // true for anything with a "/"), so relay it untouched.
    if (/^https?:\/\//i.test(value)) {
      prepared[key] = value;
      continue;
    }
    // A bare path is the natural argument for a file field, but someone in the
    // `@file` habit will type one anyway — strip a single leading "@" and treat
    // it as an explicit "this is a path" signal.
    const hinted = value.startsWith("@");
    const candidate = hinted ? value.slice(1) : value;
    const local = isLocalPath(candidate);
    const stat = local ? deps.statFile?.(candidate) : null;
    if (!stat) {
      // Path-shaped but not on disk = a typo. Failing here beats letting the
      // server reject it as an unreadable asset id.
      if (hinted || !local || looksLikePath(candidate)) {
        problems.push(`--input ${key}: file not found: ${candidate}`);
        continue;
      }
      // Otherwise it's an asset id from an earlier upload — relay it untouched.
      prepared[key] = value;
      continue;
    }
    try {
      planned.push(planAssetUpload(key, candidate, stat.size, descriptor.assetType, deps));
    } catch (e) {
      problems.push(e instanceof Error ? e.message : String(e));
    }
  }
  if (problems.length > 0) throw new Error(formatInputProblems(problems));

  // ── Pass 2: nothing can fail locally now, so move the bytes ──────────────
  const done: Array<{ field: string; assetId: string }> = [];
  for (const plan of planned) {
    let uploaded: { assetId: string; mediaType: WorkflowMediaType };
    try {
      uploaded = await pushAssetFile(plan, deps);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      throw new Error(withReusableAssetIds(message, done));
    }
    note(`  uploaded ${plan.name} → ${plan.field} (${uploaded.mediaType}, ${sizeLabel(plan.size)})`);
    prepared[plan.field] = uploaded.assetId;
    done.push({ field: plan.field, assetId: uploaded.assetId });
  }
  return { inputs: prepared, warnings };
}
