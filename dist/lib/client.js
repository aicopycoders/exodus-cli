import fs from "node:fs";
import path from "node:path";
import { resolveActiveBrand } from "./layout.js";
import { getCliTelemetryHeaders } from "./telemetry.js";
import { recordApiAnswer, recordApiNoAnswer } from "./api-outcome.js";
import { MISSING_API_KEY_MESSAGE, SETUP_REQUIRED_MESSAGE, apiConfigError, dashboardConfigError, formatNetworkError, formatNonJsonError, } from "./client-errors.js";
import { noteServer } from "./server-notice.js";
export { MISSING_API_KEY_MESSAGE, SETUP_REQUIRED_MESSAGE };
let cachedConfig = null;
export function parseEnvFile(content) {
    const result = {};
    for (const line of content.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#"))
            continue;
        const eqIdx = trimmed.indexOf("=");
        if (eqIdx === -1)
            continue;
        const key = trimmed.slice(0, eqIdx).trim();
        let value = trimmed.slice(eqIdx + 1).trim();
        if ((value.startsWith('"') && value.endsWith('"')) ||
            (value.startsWith("'") && value.endsWith("'"))) {
            value = value.slice(1, -1);
        }
        result[key] = value;
    }
    return result;
}
function loadConfig() {
    let dir = process.cwd();
    for (let i = 0; i < 8; i++) {
        const envPath = path.join(dir, ".env");
        if (fs.existsSync(envPath)) {
            const content = fs.readFileSync(envPath, "utf-8");
            const vars = parseEnvFile(content);
            const apiUrl = vars["EXODUS_API_URL"] ??
                vars["CONVEX_SITE_URL"] ??
                process.env["EXODUS_API_URL"] ??
                process.env["CONVEX_SITE_URL"] ??
                "";
            const apiKey = vars["EXODUS_API_KEY"] ??
                vars["VAD_API_KEY"] ??
                process.env["EXODUS_API_KEY"] ??
                process.env["VAD_API_KEY"] ??
                "";
            if (apiUrl) {
                return { apiUrl: apiUrl.replace(/\/$/, ""), apiKey };
            }
        }
        const parent = path.dirname(dir);
        if (parent === dir)
            break;
        dir = parent;
    }
    const apiUrl = process.env["EXODUS_API_URL"] ??
        process.env["CONVEX_SITE_URL"] ??
        "";
    const apiKey = process.env["EXODUS_API_KEY"] ??
        process.env["VAD_API_KEY"] ??
        "";
    return { apiUrl: apiUrl.replace(/\/$/, ""), apiKey };
}
function getConfig() {
    if (!cachedConfig) {
        cachedConfig = loadConfig();
    }
    return cachedConfig;
}
export function getApiUrl() {
    return getConfig().apiUrl;
}
export function getApiKey() {
    return getConfig().apiKey;
}
export function reloadConfig() {
    cachedConfig = null;
}
export function resetConfigCacheForTest() {
    cachedConfig = null;
}
function buildHeaders(apiKey, ccCommand, opts) {
    const headers = {
        "Content-Type": "application/json",
        "X-Exodus-Cli-Features": "price-first",
        ...getCliTelemetryHeaders(opts?.poll),
    };
    if (apiKey) {
        headers["Authorization"] = `Bearer ${apiKey}`;
    }
    if (opts?.ifNoneMatch) {
        headers["If-None-Match"] = opts.ifNoneMatch;
    }
    if (!opts?.skipActiveBrand) {
        const activeBrand = opts?.activeBrandOverride ?? resolveActiveBrand().slug;
        if (activeBrand) {
            headers["X-Active-Brand"] = activeBrand;
        }
    }
    if (ccCommand) {
        const sanitized = ccCommand
            .replace(/[\r\n\t]+/g, " ")
            .replace(/[^\x20-\x7e]/g, "")
            .slice(0, 500);
        if (sanitized)
            headers["X-CC-Command"] = sanitized;
    }
    return headers;
}
export async function apiGet(path, opts) {
    const { apiUrl, apiKey } = getConfig();
    const cfgErr = apiConfigError(apiUrl, apiKey);
    if (cfgErr) {
        return { ok: false, status: 0, data: { error: cfgErr } };
    }
    noteServer(apiUrl);
    const url = `${apiUrl}${path}`;
    let res;
    try {
        res = await fetch(url, {
            method: "GET",
            ...(opts?.redirect ? { redirect: opts.redirect } : {}),
            headers: buildHeaders(apiKey, undefined, { ...opts, activeBrandOverride: landersBrand(path, opts?.activeBrandOverride) }),
            ...(path === "/api/v2/member/channels" ? { redirect: "error" } : {}),
        });
    }
    catch {
        recordApiNoAnswer(path, undefined);
        return { ok: false, status: 0, data: { error: formatNetworkError(url) } };
    }
    const etag = res.headers?.get("etag") ?? undefined;
    if (res.status === 304 && opts?.ifNoneMatch) {
        recordApiAnswer(path, undefined, res.status, undefined);
        return {
            ok: true,
            status: 304,
            data: undefined,
            notModified: true,
            ...(etag ? { etag } : {}),
        };
    }
    const text = await res.text();
    let data;
    try {
        data = JSON.parse(text);
    }
    catch {
        data = {
            error: formatNonJsonError(res.status, path, text),
            httpStatus: res.status,
        };
    }
    recordApiAnswer(path, undefined, res.status, data);
    return {
        ok: res.ok,
        status: res.status,
        data: data,
        ...(etag ? { etag } : {}),
    };
}
export async function apiGetText(path, opts) {
    const { apiUrl, apiKey } = getConfig();
    const cfgErr = apiConfigError(apiUrl, apiKey);
    if (cfgErr) {
        return { ok: false, status: 0, data: cfgErr };
    }
    noteServer(apiUrl);
    const url = `${apiUrl}${path}`;
    let res;
    try {
        res = await fetch(url, {
            method: "GET",
            headers: buildHeaders(apiKey, undefined, opts),
        });
    }
    catch {
        recordApiNoAnswer(path, undefined);
        return { ok: false, status: 0, data: formatNetworkError(url) };
    }
    const text = await res.text();
    recordApiAnswer(path, undefined, res.status, undefined);
    return { ok: res.ok, status: res.status, data: text };
}
export async function apiPost(path, body, opts) {
    const { apiUrl, apiKey } = getConfig();
    const cfgErr = apiConfigError(apiUrl, apiKey);
    if (cfgErr) {
        return { ok: false, status: 0, data: { error: cfgErr } };
    }
    noteServer(apiUrl);
    const url = `${apiUrl}${path}`;
    let res;
    try {
        const headers = buildHeaders(apiKey, opts?.ccCommand, opts);
        if (opts?.copyImage)
            headers["Content-Type"] = opts.copyImage.type;
        if (opts?.workflowPicture) {
            headers["Content-Type"] = opts.workflowPicture.type;
            headers["X-Workflow-Picture"] = JSON.stringify(body);
        }
        res = await fetch(url, {
            method: "POST",
            headers,
            body: opts?.copyImage ?? opts?.workflowPicture ?? JSON.stringify(body),
            ...(opts?.redirect || ["/api/v2/member/workflow/", "/api/v2/member/copy/", "/api/v2/member/presets/",
                "/api/v2/member/channels/", "/api/v2/member/settings/"].some((p) => path.startsWith(p)) ||
                path === "/api/v2/member/library/upload"
                ? { redirect: "error" } : {}),
        });
    }
    catch {
        recordApiNoAnswer(path, body);
        return { ok: false, status: 0, data: { error: formatNetworkError(url) } };
    }
    const text = await res.text();
    let data;
    try {
        data = JSON.parse(text);
    }
    catch {
        data = {
            error: formatNonJsonError(res.status, path, text),
            httpStatus: res.status,
        };
    }
    recordApiAnswer(path, body, res.status, data);
    return { ok: res.ok, status: res.status, data: data };
}
const DEV_BACKEND_DASHBOARDS = [
    { match: "good-cod-360", dashboard: "https://dev.xo.copycoders.ai" },
];
const PROD_DASHBOARD = "https://xo.copycoders.ai";
const PROD_BACKEND = "accomplished-tapir-106";
export function resolveDashboardUrl(opts) {
    if (opts.override)
        return opts.override.replace(/\/$/, "");
    const api = opts.apiUrl ?? "";
    for (const { match, dashboard } of DEV_BACKEND_DASHBOARDS) {
        if (api.includes(match))
            return dashboard;
    }
    return PROD_DASHBOARD;
}
export function knownDashboardFor(apiUrl) {
    if (apiUrl.includes(PROD_BACKEND))
        return PROD_DASHBOARD;
    return DEV_BACKEND_DASHBOARDS.find((d) => apiUrl.includes(d.match))?.dashboard ?? null;
}
export function getDashboardUrl() {
    return resolveDashboardUrl({
        override: process.env["EXODUS_DASHBOARD_URL"],
        apiUrl: getConfig().apiUrl,
    });
}
async function readDashboardJson(res, path) {
    const text = await res.text();
    try {
        return JSON.parse(text);
    }
    catch {
        return {
            error: formatNonJsonError(res.status, path, text),
            httpStatus: res.status,
            contentType: res.headers.get("content-type") ?? undefined,
        };
    }
}
export class DashboardSetupError extends Error {
}
export async function getDashboardAttachment(path, selectedBrand = false) {
    const { apiUrl, apiKey } = getConfig();
    const setup = dashboardConfigError(apiUrl, apiKey, process.env["EXODUS_DASHBOARD_URL"]);
    if (setup)
        throw new DashboardSetupError(setup);
    return fetch(`${getDashboardUrl()}${path}`, { method: "GET", redirect: "error",
        headers: buildHeaders(apiKey, undefined, selectedBrand ? {} : { activeBrandOverride: "" }) });
}
const landersBrand = (path, override) => ["/api/v2/landers/", "/api/landers/", "/api/v2/member/landers/"].some(root => path.startsWith(root)) ? "" : override;
export async function apiGetDashboard(path, opts) {
    const { apiUrl, apiKey } = getConfig();
    const cfgErr = dashboardConfigError(apiUrl, apiKey, process.env["EXODUS_DASHBOARD_URL"]);
    if (cfgErr) {
        return { ok: false, status: 0, data: { error: cfgErr } };
    }
    const url = `${getDashboardUrl()}${path}`;
    const headers = buildHeaders(apiKey, undefined, {
        activeBrandOverride: landersBrand(path, opts?.activeBrandOverride),
        poll: opts?.poll,
    });
    const controller = opts?.timeoutMs ? new AbortController() : undefined;
    const timer = controller
        ? setTimeout(() => controller.abort(), opts.timeoutMs)
        : undefined;
    let res;
    try {
        res = await fetch(url, {
            method: "GET",
            headers,
            signal: controller?.signal,
        });
    }
    catch {
        recordApiNoAnswer(path, undefined);
        return { ok: false, status: 0, data: { error: formatNetworkError(url) } };
    }
    finally {
        if (timer)
            clearTimeout(timer);
    }
    const data = await readDashboardJson(res, path);
    recordApiAnswer(path, undefined, res.status, data);
    return { ok: res.ok, status: res.status, data };
}
export async function apiPostDashboard(path, body, opts) {
    const { apiUrl, apiKey } = getConfig();
    const cfgErr = dashboardConfigError(apiUrl, apiKey, process.env["EXODUS_DASHBOARD_URL"]);
    if (cfgErr) {
        return { ok: false, status: 0, data: { error: cfgErr } };
    }
    const url = `${getDashboardUrl()}${path}`;
    const headers = buildHeaders(apiKey, undefined, {
        activeBrandOverride: landersBrand(path, opts?.activeBrandOverride),
    });
    const multipart = opts?.checkoutMultipart === true;
    if (multipart) {
        if (path !== "/api/v2/landers/image-plan" || !(body instanceof FormData)) {
            throw new Error("Expected the private checkout Build form on the Landers image-plan route.");
        }
        delete headers["Content-Type"];
    }
    const controller = opts?.timeoutMs ? new AbortController() : undefined;
    const timer = controller
        ? setTimeout(() => controller.abort(), opts.timeoutMs)
        : undefined;
    let res;
    try {
        res = await fetch(url, {
            method: "POST",
            headers,
            body: multipart ? body : JSON.stringify(body),
            ...(multipart || path === "/api/v2/member/workflow/doc" ? { redirect: "error" } : {}),
            signal: controller?.signal,
        });
    }
    catch {
        recordApiNoAnswer(path, body);
        return { ok: false, status: 0, data: { error: formatNetworkError(url) } };
    }
    finally {
        if (timer)
            clearTimeout(timer);
    }
    const data = await readDashboardJson(res, path);
    recordApiAnswer(path, body, res.status, data);
    return { ok: res.ok, status: res.status, data };
}
export async function apiDeleteDashboard(path) {
    const { apiUrl, apiKey } = getConfig();
    const cfgErr = dashboardConfigError(apiUrl, apiKey, process.env["EXODUS_DASHBOARD_URL"]);
    if (cfgErr) {
        return { ok: false, status: 0, data: { error: cfgErr } };
    }
    const url = `${getDashboardUrl()}${path}`;
    let res;
    try {
        res = await fetch(url, {
            method: "DELETE",
            headers: buildHeaders(apiKey),
        });
    }
    catch {
        recordApiNoAnswer(path, undefined);
        return { ok: false, status: 0, data: { error: formatNetworkError(url) } };
    }
    const data = await readDashboardJson(res, path);
    recordApiAnswer(path, undefined, res.status, data);
    return { ok: res.ok, status: res.status, data };
}
export async function apiPatchDashboard(path, body) {
    const { apiUrl, apiKey } = getConfig();
    const cfgErr = dashboardConfigError(apiUrl, apiKey, process.env["EXODUS_DASHBOARD_URL"]);
    if (cfgErr) {
        return { ok: false, status: 0, data: { error: cfgErr } };
    }
    const url = `${getDashboardUrl()}${path}`;
    let res;
    try {
        res = await fetch(url, { method: "PATCH", headers: buildHeaders(apiKey), body: JSON.stringify(body) });
    }
    catch {
        recordApiNoAnswer(path, body);
        return { ok: false, status: 0, data: { error: formatNetworkError(url) } };
    }
    const data = await readDashboardJson(res, path);
    recordApiAnswer(path, body, res.status, data);
    return { ok: res.ok, status: res.status, data };
}
