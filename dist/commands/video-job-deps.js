import fs from "node:fs";
import path from "node:path";
import { apiGet, apiPost, getDashboardUrl } from "../lib/client.js";
import { probeDurationSec } from "../lib/preflight.js";
import { findWorkspaceRoot } from "../lib/state.js";
function workspaceCutScript() {
    try {
        return fs.readFileSync(path.join(findWorkspaceRoot(), ".claude", "skills", "exodus-video", "scripts", "first-cut.mjs"), "utf-8");
    }
    catch {
        return null;
    }
}
export function checkDownloadSize(received, headers) {
    if (received === 0)
        throw new Error("the download was empty");
    const encoding = headers.get("content-encoding");
    if (encoding && encoding !== "identity")
        return;
    const stated = Number(headers.get("content-length") ?? "");
    if (Number.isFinite(stated) && stated > 0 && stated !== received) {
        throw new Error(`the download came to ${received} bytes, not the ${stated} the server sent`);
    }
}
export const defaultDeps = {
    get: (p, options) => apiGet(p, options),
    post: (p, body, options) => apiPost(p, body, options),
    mkdirp: (dir) => {
        fs.mkdirSync(dir, { recursive: true });
    },
    writeFile: (filePath, text) => fs.writeFileSync(filePath, text, "utf-8"),
    downloadToFile: async (url, filePath) => {
        const res = await fetch(url);
        if (!res.ok)
            throw new Error(`HTTP ${res.status}`);
        const bytes = Buffer.from(await res.arrayBuffer());
        checkDownloadSize(bytes.length, res.headers);
        const part = `${filePath}.part`;
        try {
            fs.writeFileSync(part, bytes);
            fs.renameSync(part, filePath);
        }
        catch (err) {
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
        }
        catch {
            return null;
        }
    },
    uploadBytes: async (uploadUrl, contentType, bytes) => {
        const res = await fetch(uploadUrl, {
            method: "POST",
            headers: { "Content-Type": contentType },
            body: new Blob([bytes]),
        });
        if (!res.ok) {
            const body = await res.text().catch(() => "");
            return { ok: false, status: res.status, body };
        }
        const parsed = (await res.json().catch(() => ({})));
        return { ok: true, status: res.status, storageId: parsed.storageId };
    },
    probeDurationSec,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
    dashboardUrl: getDashboardUrl(),
    cutScriptOf: workspaceCutScript,
};
