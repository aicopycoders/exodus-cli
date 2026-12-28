import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { apiGet, apiGetDashboard, apiPostDashboard, apiRequestProblem, getDashboardAttachment, getDashboardUrl } from "./client.js";
import { refusal, unreadable } from "./image-order-wait.js";
import { readMemberText } from "./member-file.js";
import { cutOrFault, isRecord } from "./post-and-wait.js";
const DOWNLOAD_MS = 120_000;
async function download(url) {
    const own = url.startsWith("/") ? url : url.startsWith(`${getDashboardUrl()}/`) ? url.slice(getDashboardUrl().length) : null;
    const res = own ? await getDashboardAttachment(own, true) : await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_MS) });
    if (!res.ok)
        throw Error(`The picture didn't download (${res.status}).`);
    return new Uint8Array(await res.arrayBuffer());
}
async function whose() {
    const res = await apiGet("/api/v2/whoami").catch(() => null);
    if (!res || cutOrFault(res) || unreadable(res) || (res.ok && !isRecord(res.data)))
        return { error: "Exodus didn't say which brand this is for. Try again in a minute." };
    if (!res.ok)
        return { error: refusal(res) };
    const { workspaceId, workspaceSlug } = res.data;
    if (typeof workspaceId !== "string")
        return { error: "This key isn't tied to a brand. Run the command from a brand folder, or pick one with: exodus brand use <slug>." };
    return { workspaceId, slug: typeof workspaceSlug === "string" ? workspaceSlug : null };
}
const only = (brand) => brand ? { activeBrandOverride: brand.slug ?? "" } : {};
export const liveDeps = () => ({
    post: (path, body, brand) => apiPostDashboard(path, body, { timeoutMs: 120_000, ...only(brand) }),
    get: (path, brand) => apiGetDashboard(path, { timeoutMs: 60_000, ...only(brand) }), whose, download,
    readText: (file) => readMemberText(file), readStdin: () => fs.readFileSync(0, "utf8"), sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
    now: Date.now, newId: randomUUID, say: (line) => console.error(line), cwd: process.cwd(),
    problem: apiRequestProblem, dashboardUrl: getDashboardUrl(),
});
export function print({ code, lines }, json) {
    for (const line of lines)
        (code && !json ? console.error : console.log)(line);
    process.exitCode = code;
}
