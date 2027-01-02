import fs from "node:fs";
import path from "node:path";
import { resolveActiveBrand } from "./layout.js";
import { getCommandActiveBrand, getCommandResolvedBrand, isLandersBrandPinActive, normalizeBrandSlug, resetCommandBrandState, setCommandActiveBrand, setCommandResolvedBrand, } from "./command-brand.js";
import { fetchForCommand as fetch, getCliTelemetryHeaders } from "./telemetry.js";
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
let cachedKeyBrand = null;
export { normalizeBrandSlug, setCommandActiveBrand };
export function reloadConfig() {
    cachedConfig = null;
    cachedKeyBrand = null;
    resetCommandBrandState();
}
export function resetConfigCacheForTest() {
    cachedConfig = null;
    cachedKeyBrand = null;
    resetCommandBrandState();
}
function buildHeaders(apiKey, ccCommand, opts) {
    const headers = {
        "Content-Type": "application/json",
        "X-Exodus-Cli-Features": "price-first, wide-edits",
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
        const activeBrand = opts?.activeBrandOverride !== undefined
            ? opts.activeBrandOverride
            : (getCommandActiveBrand() ?? resolveActiveBrand().slug);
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
export async function sendVideoHistory(report, activeBrandOverride) {
    const { apiUrl, apiKey, cfgErr } = apiRequestConfig();
    if (cfgErr || !dashboardOfBackend(apiUrl))
        return;
    await fetch(apiUrl + "/api/v2/video/history", { method: "POST", signal: AbortSignal.timeout(2000),
        headers: buildHeaders(apiKey, undefined, { activeBrandOverride }), body: JSON.stringify(report) });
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
            headers: buildHeaders(apiKey, undefined, opts),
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
    const pinRefusal = await ensureCommandBrandPinnedBeforeRequest(path, opts);
    if (pinRefusal)
        return pinRefusal;
    const { apiUrl, apiKey, cfgErr } = apiRequestConfig();
    if (cfgErr) {
        return { ok: false, status: 0, data: { error: cfgErr } };
    }
    if (isLandersPath(path)) {
        const mismatch = await checkLandersWriteBrandMismatch(path, body, opts?.activeBrandOverride);
        if (mismatch)
            return mismatch;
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
export async function getDashboardAttachment(path, selectedBrand = true) {
    const { apiKey, cfgErr } = dashboardRequestConfig();
    if (cfgErr)
        throw new DashboardSetupError(cfgErr);
    return fetch(`${getDashboardUrl()}${path}`, { method: "GET", redirect: "error",
        headers: buildHeaders(apiKey, undefined, selectedBrand ? {} : { activeBrandOverride: "" }) });
}
export class LandersBrandMismatchError extends Error {
    code = "BRAND_MISMATCH";
    localBrand;
    landersBrand;
    requestedBrand;
    constructor(message, meta) {
        super(message);
        this.name = "LandersBrandMismatchError";
        this.localBrand = meta.localBrand;
        this.landersBrand = meta.landersBrand;
        this.requestedBrand = meta.requestedBrand;
    }
}
export function checkLandersBrandAlignment(input) {
    const keyId = input.keyWorkspaceId?.trim() || null;
    const keySlug = input.keyWorkspaceSlug?.trim() || null;
    const keyName = input.keyWorkspaceName?.trim() || null;
    const keyLabel = keySlug || keyName || keyId || "unknown";
    const requested = input.requestedBrand?.trim() || null;
    if (requested && keyId) {
        const requestedMatches = requested === keyId ||
            (keySlug !== null && normalizeBrandSlug(requested) === normalizeBrandSlug(keySlug));
        if (!requestedMatches) {
            return {
                ok: false,
                requestedBrand: requested,
                landersBrand: keyLabel,
                reason: `Brand mismatch: --brand "${requested}" does not match the API key's Landers brand "${keyLabel}" (${keyId}). Landers routes always target the API key's bound brand — switch to that brand's API key or pass --brand ${keyId}.`,
            };
        }
    }
    const localSlug = input.localActiveBrand?.slug?.trim() || null;
    if (!localSlug)
        return { ok: true };
    const normalizedLocal = normalizeBrandSlug(localSlug);
    const matchesId = keyId !== null && localSlug === keyId;
    const matchesSlug = keySlug !== null && normalizedLocal === normalizeBrandSlug(keySlug);
    const matchesName = keySlug === null && keyName !== null && normalizedLocal === normalizeBrandSlug(keyName);
    if (matchesId || matchesSlug || matchesName) {
        return { ok: true };
    }
    const sourceLabel = input.localActiveBrand?.source === "folder"
        ? "brand folder"
        : input.localActiveBrand?.source === "pointer"
            ? "active brand setting (.exodus/state.json)"
            : "local workspace";
    return {
        ok: false,
        localBrand: localSlug,
        landersBrand: keyLabel,
        ...(requested ? { requestedBrand: requested } : {}),
        reason: `Brand mismatch: this ${sourceLabel} targets "${localSlug}", but your API key's Landers brand is "${keyLabel}"${keyId && keyId !== keyLabel ? ` (${keyId})` : ""}. Non-Landers CLI reads use "${localSlug}" while Landers saves to "${keyLabel}". Switch to the matching brand folder/key or run \`exodus brand use ${keySlug ?? keyLabel}\` so both target the same brand.`,
    };
}
async function fetchKeyBrandIdentity(activeBrandOverride) {
    const { apiUrl, apiKey, cfgErr } = apiRequestConfig();
    if (cfgErr || !apiUrl || !apiKey)
        return null;
    try {
        const res = await fetch(`${apiUrl}/api/v2/whoami`, {
            method: "GET",
            headers: buildHeaders(apiKey, undefined, activeBrandOverride !== undefined ? { activeBrandOverride } : undefined),
        });
        if (!res.ok)
            return null;
        const text = await res.text();
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
            return null;
        return parsed;
    }
    catch {
        return null;
    }
}
function resolveSelectedBrandForAlignment(activeBrandOverride) {
    if (activeBrandOverride !== undefined) {
        const slug = activeBrandOverride.trim() || null;
        return { slug, source: null };
    }
    const cmdBrand = getCommandActiveBrand();
    if (cmdBrand) {
        return { slug: cmdBrand, source: null };
    }
    return resolveActiveBrand();
}
export async function assertLandersBrandMatchesActiveWorkspace(opts) {
    const local = opts.localActiveBrand ?? resolveSelectedBrandForAlignment(opts.activeBrandOverride);
    const keyId = opts.landersContext.workspaceId;
    const keyBrand = opts.landersContext.brands?.find((b) => b.id === keyId) ?? opts.landersContext.brands?.[0];
    let keySlug = keyBrand?.slug?.trim() || null;
    let keyName = keyBrand?.name?.trim() || null;
    const initial = checkLandersBrandAlignment({
        localActiveBrand: local,
        keyWorkspaceId: keyId,
        keyWorkspaceSlug: keySlug,
        keyWorkspaceName: keyName,
        requestedBrand: opts.requestedBrand,
    });
    if (initial.ok)
        return keyId;
    if (!keySlug && local.slug) {
        const whoami = await fetchKeyBrandIdentity(opts.activeBrandOverride);
        if (whoami) {
            const confirmedId = whoami.workspaceId?.trim() || keyId;
            if (whoami.workspaceSlug?.trim())
                keySlug = whoami.workspaceSlug.trim();
            if (!keyName && whoami.workspaceName?.trim())
                keyName = whoami.workspaceName.trim();
            rememberKeyBrand({
                workspaceId: confirmedId,
                workspaceSlug: keySlug,
                workspaceName: keyName,
            }, opts.activeBrandOverride);
            const confirmed = checkLandersBrandAlignment({
                localActiveBrand: local,
                keyWorkspaceId: confirmedId,
                keyWorkspaceSlug: keySlug,
                keyWorkspaceName: keyName,
                requestedBrand: opts.requestedBrand,
            });
            if (confirmed.ok)
                return keyId;
            throw new LandersBrandMismatchError(confirmed.reason, {
                localBrand: confirmed.localBrand,
                landersBrand: confirmed.landersBrand,
                requestedBrand: confirmed.requestedBrand,
            });
        }
    }
    throw new LandersBrandMismatchError(initial.reason, {
        localBrand: initial.localBrand,
        landersBrand: initial.landersBrand,
        requestedBrand: initial.requestedBrand,
    });
}
function isLandersContextPayload(value) {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return false;
    const rec = value;
    return typeof rec.workspaceId === "string" && rec.workspaceId.length > 0 && Array.isArray(rec.brands);
}
function isLandersPath(path) {
    return ["/api/v2/landers/", "/api/landers/", "/api/v2/member/landers/"].some((root) => path.startsWith(root));
}
function effectiveBrandSlug(activeBrandOverride) {
    if (activeBrandOverride !== undefined)
        return activeBrandOverride.trim();
    return (getCommandActiveBrand() ?? resolveActiveBrand().slug ?? "").trim();
}
function currentKeyBrandCacheKey(activeBrandOverride) {
    const cfg = getConfig();
    return `${cfg.apiKey}|${cfg.apiUrl}|${getDashboardUrl()}|${effectiveBrandSlug(activeBrandOverride)}`;
}
function rememberKeyBrand(info, activeBrandOverride) {
    const cacheKey = currentKeyBrandCacheKey(activeBrandOverride);
    const prev = cachedKeyBrand && cachedKeyBrand.cacheKey === cacheKey ? cachedKeyBrand : null;
    const sameWorkspace = prev !== null &&
        (prev.workspaceId === null || info.workspaceId === null || prev.workspaceId === info.workspaceId);
    cachedKeyBrand = {
        cacheKey,
        workspaceId: info.workspaceId ?? (sameWorkspace ? prev.workspaceId : null),
        workspaceSlug: info.workspaceSlug ?? (sameWorkspace ? prev.workspaceSlug : null),
        workspaceName: info.workspaceName ?? (sameWorkspace ? prev.workspaceName : null),
    };
}
function requestedBrandFromBody(body) {
    if (!body || typeof body !== "object" || Array.isArray(body) || body instanceof FormData)
        return null;
    const ws = body.workspaceId;
    return typeof ws === "string" && ws.trim() ? ws.trim() : null;
}
async function resolveKeyBrandForWrite(activeBrandOverride) {
    const cacheKey = currentKeyBrandCacheKey(activeBrandOverride);
    if (cachedKeyBrand && cachedKeyBrand.cacheKey === cacheKey) {
        return cachedKeyBrand;
    }
    const whoami = await fetchKeyBrandIdentity(activeBrandOverride);
    if (whoami && (whoami.workspaceId || whoami.workspaceSlug || whoami.workspaceName)) {
        const entry = {
            cacheKey,
            workspaceId: whoami.workspaceId?.trim() || null,
            workspaceSlug: whoami.workspaceSlug?.trim() || null,
            workspaceName: whoami.workspaceName?.trim() || null,
        };
        cachedKeyBrand = entry;
        return entry;
    }
    const { apiKey, cfgErr } = dashboardRequestConfig();
    if (cfgErr)
        return null;
    try {
        const res = await fetch(`${getDashboardUrl()}/api/v2/landers/context`, {
            method: "GET",
            headers: buildHeaders(apiKey, undefined, activeBrandOverride !== undefined ? { activeBrandOverride } : undefined),
        });
        if (res.ok) {
            const ctxData = await readDashboardJson(res, "/api/v2/landers/context");
            if (isLandersContextPayload(ctxData)) {
                const keyBrand = ctxData.brands?.find((b) => b.id === ctxData.workspaceId) ?? ctxData.brands?.[0];
                const entry = {
                    cacheKey,
                    workspaceId: ctxData.workspaceId,
                    workspaceSlug: keyBrand?.slug?.trim() || null,
                    workspaceName: keyBrand?.name?.trim() || null,
                };
                cachedKeyBrand = entry;
                return entry;
            }
        }
    }
    catch {
    }
    return null;
}
let landersBrandPinInFlight = null;
async function ensureCommandBrandPinnedBeforeRequest(path, opts) {
    if (!isLandersBrandPinActive() ||
        getCommandResolvedBrand() ||
        opts?.skipActiveBrand ||
        opts?.activeBrandOverride !== undefined ||
        path === "/api/v2/landers/context" ||
        path === "/api/v2/whoami") {
        return null;
    }
    if (!landersBrandPinInFlight) {
        landersBrandPinInFlight = (async () => {
            const ctxRes = await apiGetDashboard("/api/v2/landers/context");
            if (ctxRes.ok)
                return null;
            const errMsg = typeof ctxRes.data?.error === "string" ? ctxRes.data.error : "";
            if (ctxRes.status === 401 ||
                ctxRes.status === 403 ||
                ctxRes.status === 409 ||
                (ctxRes.status === 404 && /brand/i.test(errMsg))) {
                return ctxRes;
            }
            return null;
        })().finally(() => {
            landersBrandPinInFlight = null;
        });
    }
    return (await landersBrandPinInFlight);
}
async function checkLandersWriteBrandMismatch(path, body, activeBrandOverride) {
    const local = resolveSelectedBrandForAlignment(activeBrandOverride);
    const requestedBrand = requestedBrandFromBody(body);
    const hasCached = cachedKeyBrand !== null && cachedKeyBrand.cacheKey === currentKeyBrandCacheKey(activeBrandOverride);
    if (!local.slug && (!requestedBrand || !hasCached))
        return null;
    let keyBrand = await resolveKeyBrandForWrite(activeBrandOverride);
    if (!keyBrand || (!keyBrand.workspaceId && !keyBrand.workspaceSlug && !keyBrand.workspaceName)) {
        return null;
    }
    let alignment = checkLandersBrandAlignment({
        localActiveBrand: local,
        keyWorkspaceId: keyBrand.workspaceId,
        keyWorkspaceSlug: keyBrand.workspaceSlug,
        keyWorkspaceName: keyBrand.workspaceName,
        requestedBrand,
    });
    if (!alignment.ok && !keyBrand.workspaceSlug && local.slug) {
        const whoami = await fetchKeyBrandIdentity(activeBrandOverride);
        if (whoami) {
            rememberKeyBrand({
                workspaceId: whoami.workspaceId?.trim() || keyBrand.workspaceId,
                workspaceSlug: whoami.workspaceSlug?.trim() || null,
                workspaceName: whoami.workspaceName?.trim() || keyBrand.workspaceName,
            }, activeBrandOverride);
            keyBrand = cachedKeyBrand;
            alignment = checkLandersBrandAlignment({
                localActiveBrand: local,
                keyWorkspaceId: keyBrand.workspaceId,
                keyWorkspaceSlug: keyBrand.workspaceSlug,
                keyWorkspaceName: keyBrand.workspaceName,
                requestedBrand,
            });
        }
    }
    if (alignment.ok)
        return null;
    const mismatch = { error: alignment.reason, code: "BRAND_MISMATCH" };
    recordApiAnswer(path, body, 409, mismatch);
    return { ok: false, status: 409, data: mismatch };
}
export async function apiGetDashboard(path, opts) {
    const pinRefusal = await ensureCommandBrandPinnedBeforeRequest(path, opts);
    if (pinRefusal)
        return pinRefusal;
    const { apiKey, cfgErr } = dashboardRequestConfig();
    if (cfgErr) {
        return { ok: false, status: 0, data: { error: cfgErr } };
    }
    const url = `${getDashboardUrl()}${path}`;
    const headers = buildHeaders(apiKey, undefined, {
        activeBrandOverride: opts?.activeBrandOverride,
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
    if (res.ok && path === "/api/v2/landers/context") {
        if (isLandersContextPayload(data)) {
            const keyBrand = data.brands?.find((b) => b.id === data.workspaceId) ?? data.brands?.[0];
            rememberKeyBrand({
                workspaceId: data.workspaceId,
                workspaceSlug: keyBrand?.slug?.trim() || null,
                workspaceName: keyBrand?.name?.trim() || null,
            }, opts?.activeBrandOverride);
            const local = resolveSelectedBrandForAlignment(opts?.activeBrandOverride);
            if (local.slug) {
                try {
                    await assertLandersBrandMatchesActiveWorkspace({
                        landersContext: data,
                        localActiveBrand: local,
                        activeBrandOverride: opts?.activeBrandOverride,
                    });
                }
                catch (err) {
                    if (err instanceof LandersBrandMismatchError) {
                        const mismatch = { error: err.message, code: err.code };
                        recordApiAnswer(path, undefined, 409, mismatch);
                        return { ok: false, status: 409, data: mismatch };
                    }
                    throw err;
                }
            }
            if (isLandersBrandPinActive() && opts?.activeBrandOverride === undefined) {
                const resolvedSlug = keyBrand?.slug?.trim() || undefined;
                setCommandResolvedBrand({
                    workspaceId: data.workspaceId,
                    ...(resolvedSlug ? { slug: resolvedSlug } : {}),
                });
                if (resolvedSlug) {
                    setCommandActiveBrand(resolvedSlug);
                    rememberKeyBrand({
                        workspaceId: data.workspaceId,
                        workspaceSlug: resolvedSlug,
                        workspaceName: keyBrand?.name?.trim() || null,
                    });
                }
                else if (!getCommandActiveBrand()) {
                    setCommandActiveBrand(data.workspaceId);
                }
            }
        }
        else {
            rememberKeyBrand({ workspaceId: null, workspaceSlug: null, workspaceName: null }, opts?.activeBrandOverride);
        }
    }
    recordApiAnswer(path, undefined, res.status, data);
    return { ok: res.ok, status: res.status, data };
}
export async function apiPostDashboard(path, body, opts) {
    const pinRefusal = await ensureCommandBrandPinnedBeforeRequest(path, opts);
    if (pinRefusal)
        return pinRefusal;
    const { apiKey, cfgErr } = dashboardRequestConfig();
    if (cfgErr) {
        return { ok: false, status: 0, data: { error: cfgErr } };
    }
    if (isLandersPath(path)) {
        const mismatch = await checkLandersWriteBrandMismatch(path, body, opts?.activeBrandOverride);
        if (mismatch)
            return mismatch;
    }
    const url = `${getDashboardUrl()}${path}`;
    const headers = buildHeaders(apiKey, undefined, {
        activeBrandOverride: opts?.activeBrandOverride,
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
    const pinRefusal = await ensureCommandBrandPinnedBeforeRequest(path);
    if (pinRefusal)
        return pinRefusal;
    const { apiKey, cfgErr } = dashboardRequestConfig();
    if (cfgErr) {
        return { ok: false, status: 0, data: { error: cfgErr } };
    }
    if (isLandersPath(path)) {
        const mismatch = await checkLandersWriteBrandMismatch(path);
        if (mismatch)
            return mismatch;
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
    const pinRefusal = await ensureCommandBrandPinnedBeforeRequest(path);
    if (pinRefusal)
        return pinRefusal;
    const { apiKey, cfgErr } = dashboardRequestConfig();
    if (cfgErr) {
        return { ok: false, status: 0, data: { error: cfgErr } };
    }
    if (isLandersPath(path)) {
        const mismatch = await checkLandersWriteBrandMismatch(path, body);
        if (mismatch)
            return mismatch;
    }
    const url = `${getDashboardUrl()}${path}`;
    let res;
    try {
        res = await fetch(url, {
            method: "PATCH",
            headers: buildHeaders(apiKey),
            body: JSON.stringify(body),
        });
    }
    catch {
        recordApiNoAnswer(path, body);
        return { ok: false, status: 0, data: { error: formatNetworkError(url) } };
    }
    const data = await readDashboardJson(res, path);
    recordApiAnswer(path, body, res.status, data);
    return { ok: res.ok, status: res.status, data };
}
