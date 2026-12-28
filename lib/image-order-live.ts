// What a picture order needs from the real world: the dashboard, the disk, the clock, and which brand the key opens.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { apiGet, apiGetDashboard, apiPostDashboard, apiRequestProblem, getDashboardAttachment, getDashboardUrl } from "./client.js";
import { refusal, unreadable, type Answer, type Brand, type ImageOrderDeps } from "./image-order-wait.js";
import { readMemberText } from "./member-file.js";
import { cutOrFault, isRecord } from "./post-and-wait.js";

const DOWNLOAD_MS = 120_000;
/** A picture's bytes. The key goes along only to the dashboard's own address, never to where the files are kept. */
async function download(url: string): Promise<Uint8Array> {
  const own = url.startsWith("/") ? url : url.startsWith(`${getDashboardUrl()}/`) ? url.slice(getDashboardUrl().length) : null;
  const res = own ? await getDashboardAttachment(own, true) : await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_MS) });
  if (!res.ok) throw Error(`The picture didn't download (${res.status}).`);
  return new Uint8Array(await res.arrayBuffer());
}

/** The brand the key opens here: the one of this folder, else the one picked with `brand use`, else the key's own. */
async function whose(): Promise<Brand | { error: string }> {
  const res = await apiGet<unknown>("/api/v2/whoami").catch(() => null);
  if (!res || cutOrFault(res) || unreadable(res) || (res.ok && !isRecord(res.data))) return { error: "Exodus didn't say which brand this is for. Try again in a minute." };
  if (!res.ok) return { error: refusal(res) };
  const { workspaceId, workspaceSlug } = res.data as Record<string, unknown>;
  if (typeof workspaceId !== "string") return { error: "This key isn't tied to a brand. Run the command from a brand folder, or pick one with: exodus brand use <slug>." };
  return { workspaceId, slug: typeof workspaceSlug === "string" ? workspaceSlug : null };
}

/** An empty name sends no brand, so the key's own one is used. */
const only = (brand?: Brand) => brand ? { activeBrandOverride: brand.slug ?? "" } : {};
export const liveDeps = (): ImageOrderDeps => ({
  post: (path, body, brand) => apiPostDashboard(path, body, { timeoutMs: 120_000, ...only(brand) }),
  get: (path, brand) => apiGetDashboard(path, { timeoutMs: 60_000, ...only(brand) }), whose, download,
  readText: (file) => readMemberText(file), readStdin: () => fs.readFileSync(0, "utf8"), sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
  now: Date.now, newId: randomUUID, say: (line) => console.error(line), cwd: process.cwd(),
  problem: apiRequestProblem, dashboardUrl: getDashboardUrl(),
});

/** The answer goes on stdout, a failure in words on stderr. */
export function print({ code, lines }: Answer, json: boolean): void {
  for (const line of lines) (code && !json ? console.error : console.log)(line);
  process.exitCode = code;
}
