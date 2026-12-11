/** Workflow CLI list and describe formatters and flows. Moved from exodus/commands/workflow.ts. */
import type { WorkflowInputDescriptor, WorkflowDeliveryDescriptor, WorkflowDescribeResponse, WorkflowListItem, WorkflowListResponse } from "./catalogTypes.js";
import { type WorkflowRunDeps, type FlowResult, LIST_PATH, DESCRIBE_PATH } from "./deps.js";
import { asErrorResult, resolveIdErrorResult, dateOnly, table, resolveWorkflowId } from "./shared.js";

export function formatWorkflowList(workflows: WorkflowListItem[]): string {
  if (workflows.length === 0) return "No workflows found for the active brand.";
  return table(
    ["name", "nodes", "edges", "updated", "id"],
    workflows.map((w) => [
      // Badge a cross-brand row so it's clear it lives in another brand (#523).
      w.isCrossBrand && w.homeBrandName ? `${w.name} · from ${w.homeBrandName}` : w.name,
      String(w.nodeCount),
      String(w.edgeCount),
      dateOnly(w.updatedAt),
      w._id,
    ]),
  );
}

// ── describe rendering (#506) ────────────────────────────────────────────

/**
 * #1013: the accepted-value hint for one typed input, worded exactly like the
 * server's launch rejection ("expected one of: a, b", "expected true or false")
 * so what describe promises and what a rejected run says line up. Undefined for
 * a plain text box and for a number (the type tag on the header line says it
 * all).
 */
function inputValueHint(input: WorkflowInputDescriptor): string | undefined {
  // #1150: an OPEN list ("Other…") accepts an answer that is on no list at all,
  // so the hint has to say so — otherwise describe reads as a closed menu and
  // nobody discovers the answer they actually want is allowed. A LIBRARY list
  // needs no extra words: describe already resolved the live rows into
  // `options`, so the ordinary "one of: …" IS the current, true list.
  const open = input.allowOther ? ", or your own answer" : "";
  if (input.type === "select") {
    const options = input.options ?? [];
    return options.length > 0 ? `one of: ${options.join(", ")}${open}` : undefined;
  }
  if (input.type === "multi-select") {
    // The value is ONE string: the picks comma-joined. Say the separator — it
    // is the difference between `--input key=a,b` and a rejected run.
    const options = input.options ?? [];
    return options.length > 0
      ? `one or more of: ${options.join(", ")} (comma-separated)${open}`
      : undefined;
  }
  if (input.type === "toggle") return "true or false";
  return undefined;
}

/**
 * #1082: the delivery slot's type in WORDS. The wire vocabulary
 * (text/structured/asset/collection) is authoring shorthand; describe is read by
 * people deciding what a run will hand back, so spell it.
 *
 * An unknown value (a newer backend growing a fifth type) prints verbatim rather
 * than being dropped or mislabelled.
 */
export function deliveryTypeWord(type: string): string {
  switch (type) {
    case "text":
      return "text";
    case "structured":
      return "structured data";
    case "asset":
      return "file";
    case "collection":
      return "set of files";
    default:
      return type;
  }
}

/**
 * #1082: the "Delivers" block — the workflow's EXIT contract, one line per named
 * slot in the author's presentation order, with the author's note indented under
 * it. Pure so the shape is unit-testable without a describe round-trip.
 *
 * Returns [] for `undefined` (a backend that predates the field — the caller
 * must then print nothing at all, keeping old output byte-for-byte), and the
 * plain "nothing" line for `[]` (a workflow with no Output node, which IS a
 * fact worth printing).
 */
export function deliveryContractLines(
  deliveries: WorkflowDeliveryDescriptor[] | undefined,
): string[] {
  if (deliveries === undefined) return [];
  if (deliveries.length === 0) return ["Delivers: nothing — no Output node."];
  const lines: string[] = [`Delivers (${deliveries.length}):`];
  // `order` is the author's presentation index; sort by it rather than trusting
  // array order, and fall back to array order for ties/missing values.
  const ordered = deliveries
    .map((delivery, index) => ({ delivery, index }))
    .sort((a, b) => (a.delivery.order ?? a.index) - (b.delivery.order ?? b.index) || a.index - b.index)
    .map((entry) => entry.delivery);
  for (const delivery of ordered) {
    lines.push(`  ${delivery.label} (${delivery.key}) — ${deliveryTypeWord(delivery.type)}`);
    if (delivery.description) lines.push(`      ${delivery.description}`);
  }
  return lines;
}

export function formatDescribe(res: WorkflowDescribeResponse): string {
  const lines: string[] = [];
  lines.push(`Workflow — ${res.name}`);
  lines.push(`workflowId:  ${res.workflowId}`);
  if (res.description) lines.push(`description:  ${res.description}`);
  lines.push(`updated:     ${dateOnly(res.updatedAt)}`);

  // #518: warnings go FIRST — above Inputs, right under the identity block —
  // because they change how everything below reads. The motivating case is a
  // stale workflow whose own saved input description says the swipe bundle is
  // "read to build the brand primer": member-authored prose in the database
  // that describe copies verbatim (see the `input.description` line below).
  // That sentence can't be rewritten from here, and shouldn't be — so the
  // warning at the top is what makes it readable in context.
  // Absent field (a pre-#518 backend) prints nothing at all; `[]` prints
  // nothing either — describe renders exactly as it always did.
  if (res.warnings && res.warnings.length > 0) {
    lines.push("");
    lines.push(`✗ ${res.warnings.length === 1 ? "Warning" : "Warnings"}:`);
    for (const warning of res.warnings) lines.push(`  ✗ ${warning}`);
  }

  lines.push("");
  lines.push(`Inputs (${res.inputs.length}):`);
  if (res.inputs.length === 0) {
    lines.push("  (none — this workflow takes no run inputs)");
  } else {
    for (const input of res.inputs) {
      const req = input.required ? "required" : "optional";
      // #1013: a Brief that declares a widget (select/number/toggle) is always a
      // TEXT-sourced field, so the tag refines the source rather than replacing
      // it. Omitted for a plain text box — that line renders exactly as pre-#1013.
      const type = input.type && input.type !== "text" ? ` (${input.type})` : "";
      const bundle =
        input.bundleSize !== undefined ? `, bundle=${input.bundleSize}` : "";
      // An asset field takes a FILE, so name the family it accepts — that's the
      // difference between "--input hero=text" and "--input hero=./hero.png".
      const family = input.source === "asset" && input.assetType ? ` (${input.assetType})` : "";
      // #1072: the authored question, when there is one. The KEY still leads —
      // that is what `--input key=value` takes — and the label just says what
      // the key is asking for.
      const label = input.label ? ` (${input.label})` : "";
      lines.push(
        `  ${input.fieldName}${label} — ${input.source}${family}${type}, ${req}${bundle}`,
      );
      const hint = inputValueHint(input);
      if (hint) lines.push(`      ${hint}`);
      // #518: this is the AUTHOR'S OWN prose out of the saved graph
      // (config.description on the Brief node), printed verbatim. It can be
      // stale or plain wrong — the #518 workflow's says its swipe bundle is
      // "read to build the brand primer", which is exactly the thing that no
      // longer runs. Rewriting a member's words in the database is not on the
      // table, so the honesty lives in the warning block at the TOP instead.
      if (input.description) lines.push(`      ${input.description}`);
    }
  }

  lines.push("");
  lines.push(`Prerequisites (${res.prerequisites.length}):`);
  if (res.prerequisites.length === 0) {
    lines.push("  (none — no stored primers required)");
  } else {
    for (const prereq of res.prerequisites) {
      const mark = prereq.stored ? "✓ stored" : "✗ MISSING";
      lines.push(`  ${mark}  ${prereq.primerKind} primer  (nodes: ${prereq.nodeIds.join(", ")})`);
    }
    const missing = res.prerequisites.filter((p) => !p.stored);
    if (missing.length > 0) {
      lines.push("");
      lines.push(
        `  ✗ ${missing.length} primer(s) not stored for this brand — add ${missing
          .map((p) => `"${p.primerKind}"`)
          .join(", ")} before running, or those nodes fail.`,
      );
    }
  }

  lines.push("");
  lines.push(`Outputs (${res.outputs.length}):`);
  if (res.outputs.length === 0) {
    lines.push("  (none wired into an Output node)");
  } else {
    for (const output of res.outputs) {
      const slug = output.botSlug ? ` (${output.botSlug})` : "";
      lines.push(`  ${output.label} [${output.type}]${slug}`);
    }
  }

  // #1082: the EXIT contract, under the raw collected-outputs bag above. Only
  // when the backend actually sent the field — against a pre-#1082 backend this
  // block is absent entirely and describe prints exactly what it always did.
  const delivers = deliveryContractLines(res.deliveries);
  if (delivers.length > 0) {
    lines.push("");
    lines.push(...delivers);
  }

  return lines.join("\n");
}

export async function listFlow(json: boolean, deps: WorkflowRunDeps): Promise<FlowResult> {
  const res = await deps.get(LIST_PATH);
  if (!res.ok) return asErrorResult(res, json);
  const data = res.data as WorkflowListResponse;
  return {
    code: 0,
    lines: json ? [JSON.stringify(data)] : [formatWorkflowList(data.workflows ?? [])],
  };
}

export async function describeFlow(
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

  const res = await deps.get(`${DESCRIBE_PATH}?id=${encodeURIComponent(workflowId)}`);
  if (!res.ok) return asErrorResult(res, opts.json);
  if (opts.json) return { code: 0, lines: [JSON.stringify(res.data)] };
  return { code: 0, lines: [formatDescribe(res.data as WorkflowDescribeResponse)] };
}
