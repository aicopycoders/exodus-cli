import { apiGet, getDashboardUrl } from "../lib/client.js";
import { formatGeneration, formatGenesisRun, formatError, displayRunStatus } from "../lib/format.js";

export const helpText = `
exodus status — Check the status of a pipeline run

Usage:
  exodus status --id <runId> [--type <pipeline>]

Required:
  --id <runId>           The generation or run ID returned by a prior exodus command

Options:
  --type <pipeline>      Pipeline type: generation (default) | genesis | creative | template
                         Spark, Viral, Mirror, Remix runs use --type generation (default).
                         Creative-suite (native/copy-derived/ref-match/meme)
                         use --type creative; Template uses --type template.
`.trim();

export function formatScoutResult(data: Record<string, unknown>): string {
  const lines: string[] = [];
  lines.push("## Scout Status");
  lines.push(`**Status:** ${displayRunStatus(data["status"])}`);

  const pipelineSlug = data["pipelineSlug"] as string | undefined;
  if (pipelineSlug) lines.push(`**Pipeline:** ${pipelineSlug}`);

  const mode = data["mode"] as string | undefined;
  if (mode) lines.push(`**Mode:** ${mode}`);

  const ideasGenerated = data["ideasGenerated"] ?? data["ideaCount"];
  if (ideasGenerated !== undefined) lines.push(`**Ideas Generated:** ${ideasGenerated}`);

  // Child idea Docs — surfaced by convex/scout.getRunInternal as a joined
  // ideas[] array. For the common from-bank single-idea dispatch this is
  // the operator's only path to the Doc URL.
  const ideas = data["ideas"];
  const ideasArr = Array.isArray(ideas)
    ? (ideas.filter((i) => typeof i === "object" && i !== null) as Record<string, unknown>[])
    : [];
  const docIdeas = ideasArr.filter((i) => typeof i["googleDocUrl"] === "string" && (i["googleDocUrl"] as string).length > 0);

  if (docIdeas.length === 1) {
    lines.push(`**Doc:** ${docIdeas[0]["googleDocUrl"]}`);
  }

  const sheetUrl = data["sheetUrl"] as string | undefined;
  if (sheetUrl) lines.push(`**Sheet:** ${sheetUrl}`);
  const sheetError = data["sheetError"] as string | undefined;
  if (!sheetUrl && sheetError) lines.push(`**Sheet error:** ${sheetError}`);

  if (ideasArr.length > 0) {
    lines.push("");
    lines.push(`**Ideas (${ideasArr.length}):**`);
    for (const i of ideasArr) {
      const status = String(i["status"] ?? "?");
      const username = (i["sourceUsername"] as string | undefined) ?? "";
      const hook = (i["hook"] as string | undefined) ?? "";
      const docUrl = i["googleDocUrl"] as string | undefined;
      const pipelineError = i["pipelineError"] as string | undefined;
      const label = hook || username || (i["sourceUrl"] as string | undefined) || "(idea)";
      const truncated = label.length > 80 ? `${label.slice(0, 80)}…` : label;
      lines.push(`  • [${status}] ${truncated}`);
      if (docUrl) lines.push(`    ${docUrl}`);
      else if (pipelineError) lines.push(`    error: ${pipelineError}`);
    }
  }

  const scanSteps = data["scanSteps"];
  if (Array.isArray(scanSteps) && scanSteps.length > 0) {
    lines.push("");
    lines.push("Scan breakdown:");
    for (const step of scanSteps) {
      if (typeof step === "object" && step !== null) {
        const s = step as Record<string, unknown>;
        const label = String(s["label"] ?? s["key"] ?? "step");
        const detail = s["detail"] ? ` — ${s["detail"]}` : "";
        lines.push(`  ${label.padEnd(20)}${detail}`);
      }
    }
  }

  if (data["error"]) lines.push(`**Error:** ${data["error"]}`);
  return lines.join("\n");
}

// Shared formatter for the new image/video pipelines (Max R3 #8). Each returns
// a different run shape, so we print the status plus whichever known fields are
// present rather than assuming one schema.
export function formatCreativeSuiteStatus(
  title: string,
  data: Record<string, unknown>,
): string {
  const lines: string[] = [];
  lines.push(`## ${title}`);
  lines.push(`**Status:** ${displayRunStatus(data["status"])}`);
  const show = (label: string, key: string) => {
    const v = data[key];
    if (v !== undefined && v !== null && v !== "") lines.push(`**${label}:** ${v}`);
  };
  show("Engine", "engine");
  show("Mode", "mode");
  show("Render mode", "renderMode");
  show("Concepts", "totalConcepts");
  show("Detected ads", "detectedAdCount");
  // creativeSuiteRuns track completedImages/totalImages; template runs track
  // completedImageCount/failedImageCount.
  if (data["totalImages"] !== undefined) {
    lines.push(`**Images:** ${data["completedImages"] ?? 0}/${data["totalImages"]}`);
  }
  if (data["completedImageCount"] !== undefined) {
    const failed = data["failedImageCount"] ? ` (${data["failedImageCount"]} failed)` : "";
    lines.push(`**Images:** ${data["completedImageCount"]}${failed}`);
  }
  show("Final video", "finalVideoUrl");
  show("Video", "videoUrl");
  show("Cost (cents)", "totalCostCents");
  if (data["errorMessage"]) lines.push(`**Error:** ${data["errorMessage"]}`);
  else if (data["error"]) lines.push(`**Error:** ${data["error"]}`);
  return lines.join("\n");
}

export async function run(flags: Record<string, string | boolean>): Promise<void> {
  const id = flags["id"];
  if (!id || typeof id !== "string") {
    console.error("Error: --id <runId> is required");
    process.exit(1);
  }

  const type = (flags["type"] as string | undefined) ?? "generation";

  // RETIRED: --type scout called deleted route (/api/v2/scout). #1904
  if (type === "scout") {
    console.error(`--type scout has been retired. Check run status in the dashboard: ${getDashboardUrl()}/runs`);
    process.exit(1);
  }

  const pathMap: Record<string, string> = {
    generation: `/api/v2/generations?id=${id}`,
    genesis: `/api/v2/genesis?id=${id}`,
    creative: `/api/v2/creative?runId=${id}`,
    template: `/api/v2/template?runId=${id}`,
  };

  const path = pathMap[type];
  if (!path) {
    console.error(
      `Unknown type: "${type}". Valid types: generation, genesis, creative, template`,
    );
    process.exit(1);
  }

  const res = await apiGet<Record<string, unknown>>(path);

  if (!res.ok) {
    console.log(formatError(res));
    process.exit(1);
  }

  switch (type) {
    case "generation":
      console.log(formatGeneration(res.data));
      break;
    case "genesis":
      console.log(formatGenesisRun(res.data));
      break;
    case "creative":
      console.log(formatCreativeSuiteStatus("Creative Suite Status", res.data));
      break;
    case "template":
      console.log(formatCreativeSuiteStatus("Template Status", res.data));
      break;
  }
}
