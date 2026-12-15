import fs from "node:fs";
import { apiGet, apiGetText, apiPost, apiPostDashboard, getDashboardUrl } from "../../lib/client.js";
import { MemberFileError, readMemberText } from "../../lib/member-file.js";
import { pollUntilDone } from "../../lib/poll.js";
export const LIST_PATH = "/api/v2/workflows";
export const RUN_PATH = "/api/v2/workflows/run";
export const STATUS_PATH = "/api/v2/workflow";
export const EXPORT_PATH = "/api/v2/workflows/export";
export const IMPORT_PATH = "/api/v2/workflows/import";
export const DESCRIBE_PATH = "/api/v2/workflows/describe";
export const ASSET_UPLOAD_URL_PATH = "/api/v2/workflows/asset-upload-url";
export const ASSETS_PATH = "/api/v2/workflows/assets";
export const CATALOG_PATH = "/api/v2/workflows/catalog";
export const TRIGGERS_SET_ENABLED_PATH = "/api/v2/workflows/triggers/set-enabled";
export const TRIGGERS_FIRE_PATH = "/api/v2/workflows/triggers/fire";
export const TEMPLATES_PATH = "/api/v2/workflows/templates";
export const SCHEMA_PATH = "/api/v2/workflows/schema";
export const VERSIONS_PATH = "/api/v2/workflows/versions";
export const VERSIONS_CAP = 50;
export const INBOX_PATH = "/api/v2/workflow/inbox";
export const APPROVE_PATH = "/api/v2/workflow/approve";
export const CANCEL_PATH = "/api/v2/workflow/cancel";
export const ANSWER_PATH = "/api/v2/workflow/answer";
export const REPAIR_RETRY_PATH = "/api/v2/workflow/repair/retry";
export const REPAIR_SKIP_PATH = "/api/v2/workflow/repair/skip";
export const CHECKPOINT_RETRY_PATH = "/api/v2/workflow/checkpoint/retry";
export const CHECKPOINT_EDIT_PATH = "/api/v2/workflow/checkpoint/edit";
export const CHECKPOINT_RESOLVE_ITEMS_PATH = "/api/v2/workflow/checkpoint/resolve-items";
export const RUN_PAGE_PREFIX = "/runs/";
export function defaultMkdirp(dir) {
    fs.mkdirSync(dir, { recursive: true });
}
export async function defaultDownloadToFile(url, path) {
    const res = await fetch(url);
    if (!res.ok)
        throw new Error(`download failed with HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(path, buf);
}
export function readInputFile(file) {
    try {
        return readMemberText(file);
    }
    catch (error) {
        if (error instanceof MemberFileError && error.reason === "missing") {
            throw new Error(`ENOENT: no such file or directory, open '${file}'`);
        }
        throw error;
    }
}
export const defaultDeps = {
    get: (path) => apiGet(path),
    getText: (path) => apiGetText(path),
    post: (path, body) => apiPost(path, body),
    readFile: readInputFile,
    readWorkflowFile: (path) => fs.readFileSync(path, "utf-8"),
    writeFile: (path, text) => fs.writeFileSync(path, text, "utf-8"),
    poll: (opts) => pollUntilDone(opts),
    mkdirp: defaultMkdirp,
    downloadToFile: defaultDownloadToFile,
    postDashboard: (path, body, opts) => apiPostDashboard(path, body, opts),
    dashboardUrl: getDashboardUrl(),
    statFile: (filePath) => {
        try {
            const stat = fs.statSync(filePath);
            return stat.isFile() ? { size: stat.size } : null;
        }
        catch {
            return null;
        }
    },
    readFileBytes: (filePath) => fs.readFileSync(filePath),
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
};
