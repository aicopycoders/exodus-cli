import { apiGet, getDashboardUrl } from "./client.js";
import { displayRunStatus, formatError } from "./format.js";
export const dashboardUrlForRun = (runId) => `${getDashboardUrl()}/creative-suite/template/sessions/${runId}`;
export function formatRenderLines(renders) {
    if (!renders || renders.length === 0)
        return [];
    const lines = [`renders:      ${renders.length} (URLs below)`];
    renders.forEach(({ url, adType, story }, i) => {
        const what = [adType, story && `story ${story.number}, page ${story.page}`].filter(Boolean).join(", ");
        lines.push(`  ${String(i + 1).padStart(2)}. ${url}${what ? `   (${what})` : ""}`);
    });
    return lines;
}
export async function runStatus(flags) {
    const runId = typeof flags["id"] === "string" ? flags["id"] : undefined;
    if (!runId) {
        console.error("Error: template status requires --id <runId>.");
        process.exit(1);
        return;
    }
    const res = await apiGet(`/api/v2/template?runId=${encodeURIComponent(runId)}`);
    if (!res.ok) {
        console.error(formatError(res));
        process.exit(1);
        return;
    }
    const d = res.data;
    console.log(`runId:        ${d._id ?? runId}`);
    if (d.name)
        console.log(`name:         ${d.name}`);
    console.log(`status:       ${displayRunStatus(d.status, "—")}`);
    if (d.completedImageCount !== undefined || d.requestedImageCount !== undefined) {
        console.log(`progress:     ${d.completedImageCount ?? 0} / ${d.requestedImageCount ?? "?"} completed${d.failedImageCount ? `, ${d.failedImageCount} failed` : ""}`);
    }
    if (d.errorMessage)
        console.log(`error:        ${d.errorMessage}`);
    for (const line of formatRenderLines(d.renders))
        console.log(line);
    console.log(`dashboard:    ${dashboardUrlForRun(runId)}`);
}
