/** Workflow CLI templates and schema formatters and flows. Moved from exodus/commands/workflow.ts. */
import { isLocalPath } from "../../lib/read-bytes.js";
import type { ApiResponse } from "../../lib/client.js";
import { formatApiError } from "../../lib/format.js";
import { missingRouteLine } from "../../lib/route-support.js";
import type { WorkflowTemplateListItem, WorkflowTemplatesResponse } from "./catalogTypes.js";
import { type WorkflowRunDeps, type FlowResult, TEMPLATES_PATH, SCHEMA_PATH } from "./deps.js";
import { asErrorResult, isRecord, resolveIdErrorResult, table } from "./shared.js";

// ── templates rendering (#892) ────────────────────────────────────────────

/** First line only — the list stays one row per template. */
function firstLine(text: string): string {
  const nl = text.indexOf("\n");
  return (nl === -1 ? text : text.slice(0, nl)).trim();
}

export function formatTemplatesList(templates: WorkflowTemplateListItem[]): string {
  if (templates.length === 0) return "No workflow templates available on this backend.";
  const lines = [
    table(
      ["key", "label", "description"],
      templates.map((t) => [
        t.key,
        // Badge a module-owned template so it's clear its runs start elsewhere.
        t.module ? `${t.label} [${t.module} module]` : t.label,
        firstLine(t.description ?? ""),
      ]),
    ),
  ];
  if (templates.some((t) => t.module)) {
    lines.push("");
    lines.push(
      "Templates badged [<module> module] are owned by a module (e.g. video) — " +
        "their runs start from the show surfaces, not `workflow run`. Export one to " +
        "study or adapt its graph.",
    );
  }
  lines.push("");
  lines.push("Export one to start authoring: exodus workflow templates export <key> --out my.yaml");
  return lines.join("\n");
}

// ── schema rendering (#892) ───────────────────────────────────────────────
// The schema payload is treated as opaque-ish JSON: rendered generically so a
// future additive server field never breaks the human view. Known sections are
// printed in the reference-doc order; anything else the server adds is ignored
// by the human view but always present under --json.

const SCHEMA_LABEL_KEYS = ["kind", "face", "type", "name", "id", "code", "key", "label"] as const;

/** The identifying key/value of a schema entry object, if it has one. */
function schemaEntryLabel(entry: Record<string, unknown>): { key: string; value: string } | undefined {
  for (const key of SCHEMA_LABEL_KEYS) {
    const v = entry[key];
    if (typeof v === "string" && v) return { key, value: v };
  }
  return undefined;
}

/** Generic, resilient renderer for any JSON value under a schema section. */
function schemaValueLines(value: unknown, indent: string): string[] {
  if (value === null || value === undefined) return [`${indent}(none)`];
  if (Array.isArray(value)) {
    if (value.length === 0) return [`${indent}(none)`];
    const lines: string[] = [];
    for (const el of value) {
      if (isRecord(el)) {
        const label = schemaEntryLabel(el);
        if (label) {
          // #1012: a PARKED node kind still ships in the schema (old graphs must
          // stay readable) — it just isn't offered as a new card. Flag it on the
          // header line instead of burying `parked: true` in the detail block.
          const parked = el["parked"] === true;
          lines.push(`${indent}- ${label.value}${parked ? " (parked)" : ""}`);
          const rest = { ...el };
          delete rest[label.key];
          if (parked) delete rest["parked"];
          lines.push(...schemaValueLines(rest, `${indent}    `));
        } else {
          lines.push(`${indent}-`);
          lines.push(...schemaValueLines(el, `${indent}    `));
        }
      } else {
        lines.push(`${indent}- ${String(el)}`);
      }
    }
    return lines;
  }
  if (isRecord(value)) {
    const entries = Object.entries(value);
    if (entries.length === 0) return [`${indent}(none)`];
    const lines: string[] = [];
    for (const [k, v] of entries) {
      if (isRecord(v) || Array.isArray(v)) {
        lines.push(`${indent}${k}:`);
        lines.push(...schemaValueLines(v, `${indent}    `));
      } else {
        lines.push(`${indent}${k}: ${String(v)}`);
      }
    }
    return lines;
  }
  return [`${indent}${String(value)}`];
}

// title → candidate payload keys, in the reference-doc section order.
const SCHEMA_SECTIONS: Array<{ title: string; keys: string[] }> = [
  { title: "Graph contract version", keys: ["graphVersion"] },
  { title: "Port types", keys: ["portTypes"] },
  { title: "Node kinds", keys: ["nodeKinds"] },
  { title: "Transform faces", keys: ["transformFaces"] },
  { title: "Collector policy", keys: ["collectorPolicy"] },
  { title: "Deposits", keys: ["deposits"] },
  { title: "Slots", keys: ["slots"] },
  { title: "Triggers", keys: ["triggers"] },
  { title: "Edge / graph rules", keys: ["edgeRules", "graphRules"] },
  {
    title: "Bots",
    keys: ["botsPointer", "botsPointerNote", "bots-pointer-note", "botsNote", "bots"],
  },
];

function schemaSectionValue(
  payload: Record<string, unknown>,
  keys: string[],
): { key: string; value: unknown } | undefined {
  for (const key of keys) {
    if (payload[key] !== undefined) return { key, value: payload[key] };
  }
  return undefined;
}

export function formatSchema(payload: Record<string, unknown>): string {
  const lines: string[] = [];
  const version = payload["version"];
  lines.push(`Workflow schema${version !== undefined ? ` (version ${version})` : ""}`);
  for (const section of SCHEMA_SECTIONS) {
    const found = schemaSectionValue(payload, section.keys);
    if (!found) continue;
    lines.push("");
    lines.push(`${section.title}:`);
    lines.push(...schemaValueLines(found.value, "  "));
  }
  return lines.join("\n");
}

/** Collect the identifiers of a schema list section (for filter miss messages). */
function schemaEntryIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids: string[] = [];
  for (const el of value) {
    if (isRecord(el)) {
      const label = schemaEntryLabel(el);
      if (label) ids.push(label.value);
    } else if (typeof el === "string") {
      ids.push(el);
    }
  }
  return ids;
}

/**
 * Render just one entry of a list-shaped schema section, matched by identifier.
 * `label` names the axis ("kind"/"face") for the not-found message. Returns a
 * FlowResult so the miss is a clean exit-1 line listing the valid values.
 */
function formatSchemaFilter(
  payload: Record<string, unknown>,
  sectionKeys: string[],
  axis: string,
  wanted: string,
): FlowResult {
  const found = schemaSectionValue(payload, sectionKeys);
  const list = found && Array.isArray(found.value) ? found.value : [];
  const match = list.find((el) => {
    if (!isRecord(el)) return typeof el === "string" && el === wanted;
    const label = schemaEntryLabel(el);
    return label?.value === wanted;
  });
  if (match === undefined) {
    const valid = schemaEntryIds(found?.value).join(", ") || "(none)";
    return { code: 1, lines: [`Unknown ${axis} "${wanted}". Valid ${axis}s: ${valid}`] };
  }
  const title = axis === "kind" ? "Node kind" : "Transform face";
  const lines = [`${title}: ${wanted}`];
  if (isRecord(match)) {
    const label = schemaEntryLabel(match);
    const rest = { ...match };
    if (label) delete rest[label.key];
    lines.push(...schemaValueLines(rest, "  "));
  }
  return { code: 0, lines };
}

// ── templates + schema flows (#892) ───────────────────────────────────────

export async function templatesListFlow(
  json: boolean,
  deps: WorkflowRunDeps,
): Promise<FlowResult> {
  const res = await deps.get(TEMPLATES_PATH);
  if (!res.ok) {
    const missing = missingRouteLine(res, "workflow templates");
    if (missing) return { code: 1, lines: [missing] };
    return asErrorResult(res, json);
  }
  const data = res.data as WorkflowTemplatesResponse;
  if (json) return { code: 0, lines: [JSON.stringify(data)] };
  return { code: 0, lines: [formatTemplatesList(data.templates ?? [])] };
}

export async function templatesExportFlow(
  key: string,
  opts: { out?: string; json?: boolean },
  deps: WorkflowRunDeps,
): Promise<FlowResult> {
  if (opts.out && !isLocalPath(opts.out)) {
    return resolveIdErrorResult(Error("Choose an output file on this computer."), !!opts.json);
  }
  // ?key= returns canonical YAML by default; &format=json returns the contract
  // JSON. Fetch as RAW TEXT and pass it through untouched — the server is the
  // single renderer (no client-side re-render via lib/workflowText.ts), so a
  // `templates export` file is byte-identical to what /export?format=yaml
  // produces for the imported result (#892 trap).
  const query = opts.json
    ? `?key=${encodeURIComponent(key)}&format=json`
    : `?key=${encodeURIComponent(key)}`;
  const res = await deps.getText(`${TEMPLATES_PATH}${query}`);
  if (!res.ok) {
    // The raw-text seam delivers even an app-level apiError 404 (unknown key)
    // as a JSON STRING body; missingRouteLine (route-support) inspects object
    // shapes, so parse first or the semantic 404 would read as a missing route.
    let parsedBody: unknown = res.data;
    try {
      parsedBody = JSON.parse(res.data);
    } catch {
      // Not JSON — leave the raw string; a router 404 stays a missing route.
    }
    const missing = missingRouteLine(
      { ...res, data: parsedBody },
      "workflow templates export",
    );
    if (missing) return { code: 1, lines: [missing] };
    return { code: 1, lines: [formatTextError(res)] };
  }

  const doc = res.data;
  if (opts.out) {
    // Match exportFlow's parity: exactly one trailing newline in the file.
    const text = doc.endsWith("\n") ? doc : `${doc}\n`;
    deps.writeFile(opts.out, text);
    return { code: 0, lines: [`Wrote template "${key}" to ${opts.out}.`] };
  }
  // printResult console.logs the line (re-appending "\n"); strip one trailing
  // newline so `templates export … > file` stays byte-identical to --out.
  return { code: 0, lines: [doc.endsWith("\n") ? doc.slice(0, -1) : doc] };
}

/**
 * Render an error from a RAW-text endpoint. The body is a string; if it parses
 * to our apiError envelope, reuse the clean one-liner render (#913: surfaces the
 * 404's message, e.g. templates "unknown key" naming the valid keys — NOT the
 * legacy `## Error` markdown block). Otherwise print the raw body so nothing is
 * swallowed.
 */
function formatTextError(res: ApiResponse<string>): string {
  const body = res.data;
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    const snippet = body.replace(/\s+/g, " ").trim().slice(0, 300);
    return formatApiError({ ok: false, status: res.status, data: snippet || "(empty response)" });
  }
  return formatApiError({ ok: false, status: res.status, data: parsed });
}

export async function schemaFlow(
  opts: { json: boolean; kind?: string; face?: string },
  deps: WorkflowRunDeps,
): Promise<FlowResult> {
  const res = await deps.get(SCHEMA_PATH);
  if (!res.ok) {
    const missing = missingRouteLine(res, "workflow schema");
    if (missing) return { code: 1, lines: [missing] };
    return asErrorResult(res, opts.json);
  }
  // --json emits the raw payload verbatim, whatever additive fields it carries.
  if (opts.json) return { code: 0, lines: [JSON.stringify(res.data)] };

  const payload = isRecord(res.data) ? res.data : {};
  if (opts.kind !== undefined) {
    return formatSchemaFilter(payload, ["nodeKinds"], "kind", opts.kind);
  }
  if (opts.face !== undefined) {
    return formatSchemaFilter(payload, ["transformFaces"], "face", opts.face);
  }
  return { code: 0, lines: [formatSchema(payload)] };
}
