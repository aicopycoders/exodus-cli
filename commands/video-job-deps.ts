/**
 * What a CLI video command is handed and gives back: the HTTP calls, the file calls and their real versions.
 * COP-590 moved them out of video.ts, which keeps only the old commands' one-line pointers and the worker's names,
 * so `exodus video job` no longer imports the old video file.
 */
import fs from "node:fs";
import path from "node:path";
import { apiGet, apiPost, getDashboardUrl, type ApiResponse } from "../lib/client.js";
import { probeDurationSec } from "../lib/preflight.js";
import { findWorkspaceRoot } from "../lib/state.js";

/** The workspace's own first-cut, as `exodus update` last wrote it, or null when there is none to read. */
function workspaceCutScript(): string | null {
  try {
    return fs.readFileSync(path.join(findWorkspaceRoot(), ".claude", "skills", "exodus-video", "scripts", "first-cut.mjs"), "utf-8");
  } catch {
    return null;
  }
}

export interface FlowResult {
  code: number;
  lines: string[];
  /** Set when `lines` is a usage error, printed on stderr the way `usage` does. */
  usage?: true;
}

/**
 * A pulled file is whole: some bytes came, and as many as the server said it sent. A body the server compressed is
 * counted after it is unpacked, so its stated size is not compared.
 */
export function checkDownloadSize(received: number, headers: Pick<Headers, "get">): void {
  if (received === 0) throw new Error("the download was empty");
  const encoding = headers.get("content-encoding");
  if (encoding && encoding !== "identity") return;
  const stated = Number(headers.get("content-length") ?? "");
  if (Number.isFinite(stated) && stated > 0 && stated !== received) {
    throw new Error(`the download came to ${received} bytes, not the ${stated} the server sent`);
  }
}

interface RequestOptions { signal?: AbortSignal; activeBrandOverride?: string; expectedWorkspaceId?: string }
export interface VideoDeps {
  get: (path: string, options?: RequestOptions) => Promise<ApiResponse<unknown>>;
  post: (path: string, body: unknown, options?: RequestOptions) => Promise<ApiResponse<unknown>>;
  mkdirp: (dir: string) => void;
  writeFile: (filePath: string, text: string) => void;
  downloadToFile: (url: string, filePath: string) => Promise<void>;
  /**
   * #4589 landing review: the worker's own cut (scout auto-cut.ts) pulls the pieces it cuts from, never a finished
   * video, whatever the run says of its cut.
   */
  piecesOnly?: true;
  readFile: (filePath: string) => string;
  readFileBytes: (filePath: string) => Uint8Array;
  statFile: (filePath: string) => { size: number; mtimeMs?: number } | null;
  uploadBytes: (
    uploadUrl: string,
    contentType: string,
    bytes: Uint8Array,
  ) => Promise<{ ok: boolean; status: number; storageId?: string; body?: string }>;
  probeDurationSec: (filePath: string) => number | null;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  dashboardUrl: string;
  /** P4f cut: the workspace's own first-cut script, or null when there is none to read (the worker cuts with its own). */
  cutScriptOf?: () => string | null;
}

export const defaultDeps: VideoDeps = {
  get: (p, options) => apiGet<unknown>(p, options),
  post: (p, body, options) => apiPost<unknown>(p, body, options),
  mkdirp: (dir) => {
    fs.mkdirSync(dir, { recursive: true });
  },
  writeFile: (filePath, text) => fs.writeFileSync(filePath, text, "utf-8"),
  downloadToFile: async (url, filePath) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    checkDownloadSize(bytes.length, res.headers);
    // Written beside the file first, so a download that fails never leaves part of a file where a whole one was.
    const part = `${filePath}.part`;
    try {
      fs.writeFileSync(part, bytes);
      fs.renameSync(part, filePath);
    } catch (err) {
      fs.rmSync(part, { force: true });
      throw err;
    }
  },
  readFile: (filePath) => fs.readFileSync(filePath, "utf-8"),
  readFileBytes: (filePath) => fs.readFileSync(filePath),
  statFile: (filePath) => {
    try {
      const stat = fs.statSync(filePath);
      return stat.isFile() ? { size: stat.size, mtimeMs: stat.mtimeMs } : null;
    } catch {
      return null;
    }
  },
  uploadBytes: async (uploadUrl, contentType, bytes) => {
    const res = await fetch(uploadUrl, {
      method: "POST",
      headers: { "Content-Type": contentType },
      body: new Blob([bytes as BlobPart]),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return { ok: false, status: res.status, body };
    }
    const parsed = (await res.json().catch(() => ({}))) as { storageId?: string };
    return { ok: true, status: res.status, storageId: parsed.storageId };
  },
  probeDurationSec,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now(),
  dashboardUrl: getDashboardUrl(),
  cutScriptOf: workspaceCutScript,
};
