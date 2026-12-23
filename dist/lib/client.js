import fs from "node:fs";
import path from "node:path";
import { resolveActiveBrand } from "./layout.js";
import { getCliTelemetryHeaders } from "./telemetry.js";
import { recordApiAnswer, recordApiNoAnswer } from "./api-outcome.js";
import { MISSING_API_KEY_MESSAGE, SETUP_REQUIRED_MESSAGE, apiConfigError, dashboardConfigError, formatNetworkError, formatNonJsonError, } from "./client-errors.js";
import { noteServer } from "./server-notice.js";
import { API_KEY_NAMES, API_URL_NAMES, dashboardOfBackend, envSetting, fileSource, serverRefusal } from "./known-servers.js";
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
    const envUrl = envSetting(API_URL_NAMES);
    const envKey = envSetting(API_KEY_NAMES);
    let dir = process.cwd();
    for (let i = 0; i < 8; i++) {
        const envPath = path.join(dir, ".env");
        if (fs.existsSync(envPath)) {
            const content = fs.readFileSync(envPath, "utf-8");
            const vars = parseEnvFile(content);
            const fileUrl = vars["EXODUS_API_URL"] ?? vars["CONVEX_SITE_URL"];
            const fileKey = vars["EXODUS_API_KEY"] ?? vars["VAD_API_KEY"];
            const apiUrl = fileUrl ?? envUrl.value;
            if (apiUrl) {
                return {
                    apiUrl: apiUrl.replace(/\/$/, ""),
                    apiKey: fileKey ?? envKey.value,
                    urlSource: fileUrl !== undefined ? fileSource(envPath) : envUrl.source,
                    keySource: fileKey !== undefined ? fileSource(envPath) : envKey.source,
                };
            }
        }
        const parent = path.dirname(dir);
        if (parent === dir)
            break;
        dir = parent;
    }
    return {
        apiUrl: envUrl.value.replace(/\/$/, ""),
        apiKey: envKey.value,
        urlSource: envUrl.source,
        keySource: envKey.source,
    };
}
function getConfig() {
    if (!cachedConfig) {
        cachedConfig = loadConfig();
    }
    return cachedConfig;
}
function apiRequestConfig() {
    const config = getConfig();
    const cfgErr = apiConfigError(config.apiUrl, config.apiKey) ??
        serverRefusal(config.apiUrl, { sameSource: config.urlSource === config.keySource });
    return { ...config, cfgErr };
}
function dashboardRequestConfig() {
    const config = getConfig();
    const override = envSetting(["EXODUS_DASHBOARD_URL"]);
    const cfgErr = dashboardConfigError(config.apiUrl, config.apiKey, override.value || undefined) ??
        (override.value ? serverRefusal(override.value, { sameSource: override.source === config.keySource }) : null);
    return { ...config, cfgErr };
}
export function apiRequestProblem() {
    return apiRequestConfig().cfgErr;
}
export function getApiUrl() {
    return getConfig().apiUrl;
}
export function getApiKey() {
    return getConfig().apiKey;
}
export function apiKeySource() {
    return getConfig().keySource;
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
    if (opts?.expectedWorkspaceId)
        headers["X-Exodus-Workspace"] = opts.expectedWorkspaceId;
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
    const { apiUrl, apiKey, cfgErr } = apiRequestConfig();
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
            ...(opts?.signal ? { signal: opts.signal } : {}),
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
    const { apiUrl, apiKey, cfgErr } = apiRequestConfig();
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
    const { apiUrl, apiKey, cfgErr } = apiRequestConfig();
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
            ...(opts?.signal ? { signal: opts.signal } : {}),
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
const PROD_DASHBOARD = "https://xo.copycoders.ai";
export function resolveDashboardUrl(opts) {
    if (opts.override)
        return opts.override.replace(/\/$/, "");
    return dashboardOfBackend(opts.apiUrl ?? "") ?? PROD_DASHBOARD;
}
export function knownDashboardFor(apiUrl) {
    return dashboardOfBackend(apiUrl);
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
    const { apiKey, cfgErr } = dashboardRequestConfig();
    if (cfgErr)
        throw new DashboardSetupError(cfgErr);
    return fetch(`${getDashboardUrl()}${path}`, { method: "GET", redirect: "error",
        headers: buildHeaders(apiKey, undefined, selectedBrand ? {} : { activeBrandOverride: "" }) });
}
const landersBrand = (path, override) => ["/api/v2/landers/", "/api/landers/", "/api/v2/member/landers/"].some(root => path.startsWith(root)) ? "" : override;
export async function apiGetDashboard(path, opts) {
    const { apiKey, cfgErr } = dashboardRequestConfig();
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
    const { apiKey, cfgErr } = dashboardRequestConfig();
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
    const { apiKey, cfgErr } = dashboardRequestConfig();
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
    const { apiKey, cfgErr } = dashboardRequestConfig();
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
