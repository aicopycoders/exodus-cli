/** Workflow CLI export, versions, import, and validate formatters and flows. Moved from exodus/commands/workflow.ts. */
import { requireLocalPath } from "../../lib/read-bytes.js";
import type { ApiResponse } from "../../lib/client.js";
import { formatApiError } from "../../lib/format.js";
import { workflowToYaml, parseWorkflowText } from "../../lib/workflowText.js";
import { missingRouteLine } from "../../lib/route-support.js";
import { getChannel, type Channel } from "../../lib/channel.js";
import type { WorkflowContractJson, WorkflowImportResult, GraphIssue } from "./contractTypes.js";
import type { WorkflowVersion, WorkflowVersionsResponse } from "./catalogTypes.js";
import { type WorkflowRunDeps, type FlowResult, EXPORT_PATH, IMPORT_PATH, VERSIONS_PATH, VERSIONS_CAP } from "./deps.js";
import { asErrorResult, resolveIdErrorResult, isRecord, dateOnly, resolveWorkflowId } from "./shared.js";

export function formatWorkflowVersions(versions: WorkflowVersion[]): string {
  if (versions.length === 0) {
    return "no saved versions yet — versions start recording on the workflow's next save";
  }
  // version numbers are REAL 1-based ids — printed verbatim, never a row index.
  const lines = versions.map((v) => {
    const by = v.savedByName ? ` · by ${v.savedByName}` : "";
    return `v${v.version} · ${v.name} · saved ${dateOnly(v.savedAt)}${by}`;
  });
  if (versions.length === VERSIONS_CAP) {
    lines.push("");
    lines.push(
      `(showing the ${VERSIONS_CAP} most recent versions — older versions may exist beyond this cap)`,
    );
  }
  return lines.join("\n");
}

export function formatImportSummary(
  result: WorkflowImportResult,
  mode: { dryRun?: boolean; update?: boolean; validate?: boolean } = {},
): string {
  const lines: string[] = [];
  // `validate` is import --dry-run under a different door (#879 ruling 3): same
  // server validation, only the heading changes from "dry-run preview" wording.
  const heading = mode.validate
    ? "Workflow validation passed:"
    : mode.dryRun
      ? "Workflow import preview:"
      : result.created
        ? "Workflow imported."
        : mode.update
          ? "Workflow updated."
          : "Workflow import preview:";
  lines.push(heading);
  lines.push(`name:        ${result.name}`);
  if (result.workflowId) lines.push(`workflowId:  ${result.workflowId}`);
  lines.push(`nodes:       ${result.nodeCount}`);
  lines.push(`edges:       ${result.edgeCount}`);

  // #921: report the trigger set this import installed, WARNING loudly on any
  // enabled one — a CLI import must never silently arm a background-run rule.
  // Older servers omit the field entirely (nothing to show); an empty array
  // means "no triggers", also nothing to warn about.
  if (result.triggers && result.triggers.length > 0) {
    lines.push("");
    const enabledCount = result.triggers.filter((t) => t.enabled).length;
    lines.push(`Triggers (${result.triggers.length}):`);
    for (const t of result.triggers) {
      const detail = t.type === "event" ? `event (${t.event})` : `cron (${t.cron})`;
      if (t.enabled) {
        const fires =
          t.type === "event"
            ? t.event === "winner-promoted"
              ? "fires on every promote"
              : `fires on ${t.event}`
            : `fires on schedule ${t.cron}`;
        lines.push(`  ⚠ ${detail} — ENABLED, ${fires}`);
      } else {
        lines.push(`  ${detail} — disabled`);
      }
    }
    if (enabledCount > 0) {
      lines.push(
        `  ⚠ ${enabledCount} enabled trigger${enabledCount === 1 ? "" : "s"} armed — a background run may start on the owner's keys. Disable with: exodus workflow triggers <id> disable <n>`,
      );
    }
  }

  if (result.unresolved.length > 0) {
    lines.push("");
    lines.push(`Unresolved references (${result.unresolved.length}):`);
    for (const ref of result.unresolved) {
      lines.push(`  ${ref.nodeId.padEnd(20)} ${ref.ref.padEnd(7)} ${ref.value} — ${ref.message}`);
    }
  }

  if (result.warnings.length > 0) {
    lines.push("");
    lines.push(`Warnings (${result.warnings.length}):`);
    for (const warning of result.warnings) lines.push(`  ${warning}`);
  }

  return lines.join("\n");
}

// ── import error rendering (#509/#510) ────────────────────────────────────

/** A compiler-style line per graph issue, with an indented remedy when present. */
function graphIssueLines(issue: GraphIssue): string[] {
  const node = issue.nodeId ? ` [node ${issue.nodeId}]` : "";
  const port = issue.portId ? ` [port ${issue.portId}]` : "";
  const edge = !issue.nodeId && issue.edgeId ? ` [edge ${issue.edgeId}]` : "";
  const out = [`${issue.code}${node}${edge}${port}: ${issue.message}`];
  if (issue.remedy) out.push(`  fix: ${issue.remedy}`);
  return out;
}

/** Human rendering for every import error code (INVALID_GRAPH / CONFLICT / …). */
function formatImportError(res: ApiResponse<unknown>): string {
  const data = isRecord(res.data) ? res.data : {};
  const err = isRecord(data.error) ? data.error : {};
  const code = typeof err.code === "string" ? err.code : undefined;
  const message = typeof err.message === "string" ? err.message : "Import failed";

  if (code === "INVALID_GRAPH") {
    const issues = Array.isArray(data.issues) ? (data.issues as GraphIssue[]) : [];
    const lines = [`Import rejected — invalid graph: ${message}`];
    if (issues.length > 0) {
      lines.push("");
      lines.push(`Issues (${issues.length}):`);
      for (const issue of issues) lines.push(...graphIssueLines(issue));
    }
    return lines.join("\n");
  }

  if (code === "CONFLICT") {
    const lines = [`Import conflict — ${message}`];
    if (typeof data.currentUpdatedAt === "string") {
      lines.push(`current updatedAt: ${data.currentUpdatedAt}`);
    }
    const remedy =
      typeof data.remedy === "string"
        ? data.remedy
        : "Re-export the workflow, reapply your edits, and import again with the fresh updatedAt.";
    lines.push(`fix: ${remedy}`);
    return lines.join("\n");
  }

  // FORBIDDEN / NOT_FOUND / BAD_REQUEST / anything else → the shared clean render.
  return formatApiError(res);
}

export async function exportFlow(
  workflowRef: string,
  // #894: --version pins the export to a saved historical version (real 1-based
  // id). Omitted → the head export (the only export that carries triggers).
  opts: { out?: string; json?: boolean; version?: number },
  deps: WorkflowRunDeps,
): Promise<FlowResult> {
  let workflowId: string;
  try {
    if (opts.out) requireLocalPath(opts.out);
    workflowId = await resolveWorkflowId(workflowRef, deps);
  } catch (e) {
    // #931: honor --json — a name/id miss is a structured envelope, not a bare line.
    return resolveIdErrorResult(e, opts.json ?? false);
  }

  const versionParam =
    opts.version !== undefined ? `&version=${encodeURIComponent(String(opts.version))}` : "";
  const res = await deps.get(
    `${EXPORT_PATH}?id=${encodeURIComponent(workflowId)}${versionParam}`,
  );
  if (!res.ok) return asErrorResult(res, false);
  // The GET still returns the JSON contract; the wire form is chosen locally.
  // Default: canonical YAML (workflowToYaml). --json: the legacy pretty JSON,
  // byte-exact with every prior release, for tools that still parse it.
  const doc = opts.json
    ? JSON.stringify(res.data, null, 2)
    : workflowToYaml(res.data as WorkflowContractJson);
  if (opts.out) {
    // YAML from js-yaml already ends in a newline; JSON does not — normalize to
    // exactly one trailing newline either way.
    const text = doc.endsWith("\n") ? doc : `${doc}\n`;
    deps.writeFile(opts.out, text);
    return { code: 0, lines: [`Wrote workflow contract to ${opts.out}.`] };
  }
  // printResult console.logs each line (appending "\n") — strip the YAML dump's
  // own terminator so `export … > file` stays byte-identical to --out.
  return { code: 0, lines: [doc.endsWith("\n") ? doc.slice(0, -1) : doc] };
}

/**
 * Validate the `--version <n>` flag client-side: it must be a positive integer
 * (a real 1-based version id). Returns the parsed number, or undefined when the
 * flag is absent; throws with a clear message on a non-positive/non-integer.
 */
export function parseVersionFlag(flags: Record<string, string | boolean>): number | undefined {
  const raw = flags["version"];
  if (raw === undefined) return undefined;
  if (typeof raw !== "string") throw new Error("--version requires a positive integer");
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    throw new Error(`--version must be a positive integer (got "${raw}")`);
  }
  return n;
}

export async function versionsFlow(
  workflowRef: string,
  opts: { json: boolean },
  deps: WorkflowRunDeps,
  channel: Channel = getChannel(),
): Promise<FlowResult> {
  let workflowId: string;
  try {
    workflowId = await resolveWorkflowId(workflowRef, deps);
  } catch (e) {
    // #931: honor --json — a name/id miss is a structured envelope, not a bare line.
    return resolveIdErrorResult(e, opts.json ?? false);
  }

  const res = await deps.get(`${VERSIONS_PATH}?id=${encodeURIComponent(workflowId)}`);
  const unsupported = missingRouteLine(res, "workflow versions", channel);
  if (unsupported) return { code: 1, lines: [unsupported] };
  if (!res.ok) return asErrorResult(res, opts.json);
  if (opts.json) return { code: 0, lines: [JSON.stringify(res.data)] };

  // Some wrappers return a bare array instead of { versions: [...] }.
  const body = res.data;
  const versions = Array.isArray(body)
    ? (body as WorkflowVersion[])
    : ((body as WorkflowVersionsResponse).versions ?? []);
  return { code: 0, lines: [formatWorkflowVersions(versions)] };
}

/**
 * Build the import request body from a file (#863). Shared verbatim by `import`
 * and `validate` (#879 ruling 3) so both send a byte-identical body — the alias
 * is pinned by test. Returns either the ready `body` or a terminal FlowResult
 * for the read/parse/anchor failures (identical messages either door hits).
 */
function buildImportBody(
  file: string,
  opts: { dryRun: boolean; update?: string },
  deps: WorkflowRunDeps,
): { body: Record<string, unknown> } | { error: FlowResult } {
  let text: string;
  try {
    text = (deps.readWorkflowFile ?? deps.readFile)(requireLocalPath(file));
  } catch {
    return { error: { code: 1, lines: [`Error: file not found: ${file}`] } };
  }

  // Accept EITHER a canonical YAML export or a legacy JSON file (#863). The
  // parsed value is a plain JSON tree that gets posted as a JSON body unchanged,
  // so YAML files import against the CURRENT deployed API with zero server work.
  let parsed: unknown;
  try {
    parsed = parseWorkflowText(text);
  } catch (e) {
    // parseWorkflowText throws "workflow file is not valid YAML or JSON[: detail]";
    // re-prefix with the file name, keeping only the parser's detail so the phrase
    // isn't doubled.
    const raw = e instanceof Error ? e.message : String(e);
    const detail = raw.replace(/^workflow file is not valid YAML or JSON:?\s*/, "");
    const suffix = detail ? `: ${detail}` : "";
    return { error: { code: 1, lines: [`Error: ${file} is not valid YAML or JSON${suffix}`] } };
  }

  if (!isRecord(parsed)) {
    return {
      error: {
        code: 1,
        lines: [`Error: ${file} is not a workflow contract (expected a JSON object).`],
      },
    };
  }

  // The contract carries workflowId/updatedAt as meta (the backend peels them
  // into meta); strip only the transport control fields so a hand-edited file
  // can't smuggle them in.
  const body: Record<string, unknown> = { ...parsed };
  delete body.dryRun;
  delete body.targetWorkflowId;
  delete body.expectedUpdatedAt;
  if (opts.dryRun) body.dryRun = true;

  if (opts.update) {
    const updatedAt = typeof parsed.updatedAt === "string" ? parsed.updatedAt : undefined;
    if (!updatedAt) {
      return {
        error: {
          code: 1,
          lines: [
            `Error: ${file} has no "updatedAt" anchor, so drift can't be detected. ` +
              `Re-export the workflow first (exodus workflow export <id> --out ${file}) and retry --update.`,
          ],
        },
      };
    }
    body.targetWorkflowId = opts.update;
    body.expectedUpdatedAt = updatedAt;
  }

  return { body };
}

/**
 * The shared import/validate runtime: build the body, POST it, render the
 * result. `validate` (#879 ruling 3) is exactly this with dryRun forced on and
 * a "validation" heading — no non-dry-run door — so it can't diverge from
 * `import --dry-run`.
 */
async function runImport(
  file: string,
  opts: { dryRun: boolean; json: boolean; update?: string; validate?: boolean },
  deps: WorkflowRunDeps,
): Promise<FlowResult> {
  const built = buildImportBody(file, { dryRun: opts.dryRun, update: opts.update }, deps);
  if ("error" in built) return built.error;

  const res = await deps.post(IMPORT_PATH, built.body);
  if (!res.ok) {
    return {
      code: 1,
      lines: opts.json
        ? [JSON.stringify({ ok: false, status: res.status, data: res.data })]
        : [formatImportError(res)],
    };
  }
  const data = res.data as WorkflowImportResult;
  return {
    code: 0,
    lines: opts.json
      ? [JSON.stringify(data)]
      : [
          formatImportSummary(data, {
            dryRun: opts.dryRun,
            update: !!opts.update,
            validate: opts.validate,
          }),
        ],
  };
}

export async function importFlow(
  file: string,
  opts: { dryRun: boolean; json: boolean; update?: string },
  deps: WorkflowRunDeps,
): Promise<FlowResult> {
  return runImport(file, opts, deps);
}

/**
 * `workflow validate <file>` — an alias of `import --dry-run` (#879 ruling 3):
 * the SAME body builder, the same server validation, the same issue rendering
 * and exit codes, just a validation heading and no write path. Network + login
 * required; there is no vendored graph validator in the CLI, ever.
 */
export async function validateFlow(
  file: string,
  opts: { json: boolean; update?: string },
  deps: WorkflowRunDeps,
): Promise<FlowResult> {
  return runImport(
    file,
    { dryRun: true, json: opts.json, update: opts.update, validate: true },
    deps,
  );
}
