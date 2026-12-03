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
export function formatScoutResult(data) {
    const lines = [];
    lines.push("## Scout Status");
    lines.push(`**Status:** ${displayRunStatus(data["status"])}`);
    const pipelineSlug = data["pipelineSlug"];
    if (pipelineSlug)
        lines.push(`**Pipeline:** ${pipelineSlug}`);
    const mode = data["mode"];
    if (mode)
        lines.push(`**Mode:** ${mode}`);
    const ideasGenerated = data["ideasGenerated"] ?? data["ideaCount"];
    if (ideasGenerated !== undefined)
        lines.push(`**Ideas Generated:** ${ideasGenerated}`);
    const ideas = data["ideas"];
    const ideasArr = Array.isArray(ideas)
        ? ideas.filter((i) => typeof i === "object" && i !== null)
        : [];
    const docIdeas = ideasArr.filter((i) => typeof i["googleDocUrl"] === "string" && i["googleDocUrl"].length > 0);
    if (docIdeas.length === 1) {
        lines.push(`**Doc:** ${docIdeas[0]["googleDocUrl"]}`);
    }
    const sheetUrl = data["sheetUrl"];
    if (sheetUrl)
        lines.push(`**Sheet:** ${sheetUrl}`);
    const sheetError = data["sheetError"];
    if (!sheetUrl && sheetError)
        lines.push(`**Sheet error:** ${sheetError}`);
    if (ideasArr.length > 0) {
        lines.push("");
        lines.push(`**Ideas (${ideasArr.length}):**`);
        for (const i of ideasArr) {
            const status = String(i["status"] ?? "?");
            const username = i["sourceUsername"] ?? "";
            const hook = i["hook"] ?? "";
            const docUrl = i["googleDocUrl"];
            const pipelineError = i["pipelineError"];
            const label = hook || username || i["sourceUrl"] || "(idea)";
            const truncated = label.length > 80 ? `${label.slice(0, 80)}…` : label;
            lines.push(`  • [${status}] ${truncated}`);
            if (docUrl)
                lines.push(`    ${docUrl}`);
            else if (pipelineError)
                lines.push(`    error: ${pipelineError}`);
        }
    }
    const scanSteps = data["scanSteps"];
    if (Array.isArray(scanSteps) && scanSteps.length > 0) {
        lines.push("");
        lines.push("Scan breakdown:");
        for (const step of scanSteps) {
            if (typeof step === "object" && step !== null) {
                const s = step;
                const label = String(s["label"] ?? s["key"] ?? "step");
                const detail = s["detail"] ? ` — ${s["detail"]}` : "";
                lines.push(`  ${label.padEnd(20)}${detail}`);
            }
        }
    }
    if (data["error"])
        lines.push(`**Error:** ${data["error"]}`);
    return lines.join("\n");
}
export function formatCreativeSuiteStatus(title, data) {
    const lines = [];
    lines.push(`## ${title}`);
    lines.push(`**Status:** ${displayRunStatus(data["status"])}`);
    const show = (label, key) => {
        const v = data[key];
        if (v !== undefined && v !== null && v !== "")
            lines.push(`**${label}:** ${v}`);
    };
    show("Engine", "engine");
    show("Mode", "mode");
    show("Render mode", "renderMode");
    show("Concepts", "totalConcepts");
    show("Detected ads", "detectedAdCount");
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
    if (data["errorMessage"])
        lines.push(`**Error:** ${data["errorMessage"]}`);
    else if (data["error"])
        lines.push(`**Error:** ${data["error"]}`);
    return lines.join("\n");
}
export async function run(flags) {
    const id = flags["id"];
    if (!id || typeof id !== "string") {
        console.error("Error: --id <runId> is required");
        process.exit(1);
    }
    const type = flags["type"] ?? "generation";
    if (type === "scout") {
        console.error(`--type scout has been retired. Check run status in the dashboard: ${getDashboardUrl()}/runs`);
        process.exit(1);
    }
    const pathMap = {
        generation: `/api/v2/generations?id=${id}`,
        genesis: `/api/v2/genesis?id=${id}`,
        creative: `/api/v2/creative?runId=${id}`,
        template: `/api/v2/template?runId=${id}`,
    };
    const path = pathMap[type];
    if (!path) {
        console.error(`Unknown type: "${type}". Valid types: generation, genesis, creative, template`);
        process.exit(1);
    }
    const res = await apiGet(path);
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
