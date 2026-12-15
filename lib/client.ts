import fs from "node:fs";
import path from "node:path";
import { resolveActiveBrand } from "./layout.js";
import { getCliTelemetryHeaders } from "./telemetry.js";
import { recordApiAnswer, recordApiNoAnswer } from "./api-outcome.js";
import {
  MISSING_API_KEY_MESSAGE,
  SETUP_REQUIRED_MESSAGE,
  apiConfigError,
  dashboardConfigError,
  formatNetworkError,
  formatNonJsonError,
} from "./client-errors.js";
import { noteServer } from "./server-notice.js";

export { MISSING_API_KEY_MESSAGE, SETUP_REQUIRED_MESSAGE };

export interface ApiResponse<T> {
  ok: boolean;
  status: number;
  data: T;
  etag?: string;
  notModified?: boolean;
}

interface Config {
  apiUrl: string;
  apiKey: string;
}

let cachedConfig: Config | null = null;

export function parseEnvFile(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let value = trimmed.slice(eqIdx + 1).trim();
    // Strip surrounding quotes (single or double)
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

function loadConfig(): Config {
  // Search up to 8 parent directories for a .env file (brand subfolders in
  // the multi-brand layout add depth below the install root).
  let dir = process.cwd();
  for (let i = 0; i < 8; i++) {
    const envPath = path.join(dir, ".env");
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, "utf-8");
      const vars = parseEnvFile(content);

      const apiUrl =
        vars["EXODUS_API_URL"] ??
        vars["CONVEX_SITE_URL"] ??
        process.env["EXODUS_API_URL"] ??
        process.env["CONVEX_SITE_URL"] ??
        "";

      const apiKey =
        vars["EXODUS_API_KEY"] ??
        vars["VAD_API_KEY"] ??
        process.env["EXODUS_API_KEY"] ??
        process.env["VAD_API_KEY"] ??
        "";

      if (apiUrl) {
        return { apiUrl: apiUrl.replace(/\/$/, ""), apiKey };
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) break; // reached filesystem root
    dir = parent;
  }

  // Fall back to environment variables only
  const apiUrl =
    process.env["EXODUS_API_URL"] ??
    process.env["CONVEX_SITE_URL"] ??
    "";
  const apiKey =
    process.env["EXODUS_API_KEY"] ??
    process.env["VAD_API_KEY"] ??
    "";

  return { apiUrl: apiUrl.replace(/\/$/, ""), apiKey };
}

function getConfig(): Config {
  if (!cachedConfig) {
    cachedConfig = loadConfig();
  }
  return cachedConfig;
}

/** The resolved EXODUS_API_URL (from .env or env vars). For error messaging. */
export function getApiUrl(): string {
  return getConfig().apiUrl;
}

/** The resolved EXODUS_API_KEY (from .env or env vars). Never log its value. */
export function getApiKey(): string {
  return getConfig().apiKey;
}

/** Read .env again on the next call: `exodus setup` just wrote a new key. */
export function reloadConfig(): void {
  cachedConfig = null;
}

/** Clear cached .env/env config between unit tests. */
export function resetConfigCacheForTest(): void {
  cachedConfig = null;
}

function buildHeaders(
  apiKey: string,
  ccCommand?: string,
  opts?: {
    skipActiveBrand?: boolean;
    activeBrandOverride?: string;
    ifNoneMatch?: string;
    poll?: boolean;
  },
): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    // #4736: what this CLI knows how to do. "price-first": a beta tester's `video start` without --yes gets the price
    // and nothing starts; --yes sends their yes. The server asks for the yes only from a CLI that says this.
    "X-Exodus-Cli-Features": "price-first",
    ...getCliTelemetryHeaders(opts?.poll),
  };
  if (apiKey) {
    headers["Authorization"] = `Bearer ${apiKey}`;
  }
  if (opts?.ifNoneMatch) {
    headers["If-None-Match"] = opts.ifNoneMatch;
  }
  // Active brand: one key + folder/pointer routing (lib/layout.ts) — the
  // brand subfolder you run from wins, else the `brand use` pointer.
  // Server-side auth honors this header for admin keys and for brands the
  // key's user OWNS; ignored otherwise (invited members stay locked to
  // their bound brand). Doctor's mismatch check sets skipActiveBrand to ask
  // whoami for the key's natural brand (without local override).
  // activeBrandOverride pins a single request to a specific brand — used by
  // `exodus update` to refresh every brand folder's profile in one pass.
  if (!opts?.skipActiveBrand) {
    const activeBrand =
      opts?.activeBrandOverride ?? resolveActiveBrand().slug;
    if (activeBrand) {
      headers["X-Active-Brand"] = activeBrand;
    }
  }
  if (ccCommand) {
    // HTTP headers must be single-line ASCII and reasonably sized.
    // Collapse whitespace, strip non-ASCII, and cap length so large --ad
    // payloads don't blow up the header.
    const sanitized = ccCommand
      .replace(/[\r\n\t]+/g, " ")
      .replace(/[^\x20-\x7e]/g, "")
      .slice(0, 500);
    if (sanitized) headers["X-CC-Command"] = sanitized;
  }
  return headers;
}

export async function apiGet<T>(
  path: string,
  opts?: {
    skipActiveBrand?: boolean;
    activeBrandOverride?: string;
    ifNoneMatch?: string;
    poll?: boolean;
    redirect?: "error";
  },
): Promise<ApiResponse<T>> {
  const { apiUrl, apiKey } = getConfig();
  const cfgErr = apiConfigError(apiUrl, apiKey);
  if (cfgErr) {
    return { ok: false, status: 0, data: { error: cfgErr } as T };
  }
  noteServer(apiUrl);
  const url = `${apiUrl}${path}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "GET",
      ...(opts?.redirect ? { redirect: opts.redirect } : {}),
      headers: buildHeaders(apiKey, undefined, { ...opts, activeBrandOverride: landersBrand(path, opts?.activeBrandOverride) }),
      ...(path === "/api/v2/member/channels" ? { redirect: "error" } : {}),
    });
  } catch {
    recordApiNoAnswer(path, undefined);
    return { ok: false, status: 0, data: { error: formatNetworkError(url) } as T };
  }

  const etag = res.headers?.get("etag") ?? undefined;
  if (res.status === 304 && opts?.ifNoneMatch) {
    recordApiAnswer(path, undefined, res.status, undefined);
    return {
      ok: true,
      status: 304,
      data: undefined as unknown as T,
      notModified: true,
      ...(etag ? { etag } : {}),
    };
  }

  const text = await res.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    data = {
      error: formatNonJsonError(res.status, path, text),
      httpStatus: res.status,
    };
  }
  recordApiAnswer(path, undefined, res.status, data);
  return {
    ok: res.ok,
    status: res.status,
    data: data as T,
    ...(etag ? { etag } : {}),
  };
}

/**
 * A GET that PRESERVES the raw response body as text — the counterpart to
 * `apiGet`, which JSON-parses every body (and mangles non-JSON into an error
 * object). Use this whenever the server renders a non-JSON payload the caller
 * must keep byte-for-byte — e.g. the canonical YAML from
 * `/api/v2/workflows/templates?key=…`, which `templates export` writes verbatim.
 * Reuses buildHeaders/getConfig exactly like apiGet; never parses `data`.
 */
export async function apiGetText(
  path: string,
  opts?: { skipActiveBrand?: boolean; activeBrandOverride?: string },
): Promise<ApiResponse<string>> {
  const { apiUrl, apiKey } = getConfig();
  const cfgErr = apiConfigError(apiUrl, apiKey);
  if (cfgErr) {
    return { ok: false, status: 0, data: cfgErr };
  }
  noteServer(apiUrl);
  const url = `${apiUrl}${path}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "GET",
      headers: buildHeaders(apiKey, undefined, opts),
    });
  } catch {
    recordApiNoAnswer(path, undefined);
    return { ok: false, status: 0, data: formatNetworkError(url) };
  }
  const text = await res.text();
  recordApiAnswer(path, undefined, res.status, undefined);
  return { ok: res.ok, status: res.status, data: text };
}

export async function apiPost<T>(
  path: string,
  body: unknown,
  opts?: { ccCommand?: string; activeBrandOverride?: string; workflowPicture?: Blob; copyImage?: Blob; redirect?: "error" }
): Promise<ApiResponse<T>> {
  const { apiUrl, apiKey } = getConfig();
  const cfgErr = apiConfigError(apiUrl, apiKey);
  if (cfgErr) {
    return { ok: false, status: 0, data: { error: cfgErr } as T };
  }
  noteServer(apiUrl);
  const url = `${apiUrl}${path}`;
  let res: Response;
  try {
    const headers = buildHeaders(apiKey, opts?.ccCommand, opts);
    if (opts?.copyImage) headers["Content-Type"] = opts.copyImage.type;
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
  } catch {
    recordApiNoAnswer(path, body);
    return { ok: false, status: 0, data: { error: formatNetworkError(url) } as T };
  }

  const text = await res.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    data = {
      error: formatNonJsonError(res.status, path, text),
      httpStatus: res.status,
    };
  }
  recordApiAnswer(path, body, res.status, data);
  return { ok: res.ok, status: res.status, data: data as T };
}

// ── Dashboard (Next.js) base URL — for pipelines hosted on the Next app
//    rather than on Convex HTTP. Used by image/template/pixar.
//
// Resolution order:
//   1. Explicit EXODUS_DASHBOARD_URL override — always wins.
//   2. Auto-derive from the resolved API URL: an install pointed at a known
//      DEV backend gets that backend's DEV dashboard, so the internal team
//      doesn't have to set a second env var to route dashboard commands to dev.
//   3. Otherwise the canonical PROD alias. A paying customer's config has no
//      dev marker in its API URL, so this is byte-for-byte the old behavior —
//      the auto-derive in (2) can never fire for them.
const DEV_BACKEND_DASHBOARDS: Array<{ match: string; dashboard: string }> = [
  { match: "good-cod-360", dashboard: "https://dev.xo.copycoders.ai" },
];
const PROD_DASHBOARD = "https://xo.copycoders.ai";

const PROD_BACKEND = "accomplished-tapir-106";

export function resolveDashboardUrl(opts: {
  override?: string;
  apiUrl?: string;
}): string {
  if (opts.override) return opts.override.replace(/\/$/, "");
  const api = opts.apiUrl ?? "";
  for (const { match, dashboard } of DEV_BACKEND_DASHBOARDS) {
    if (api.includes(match)) return dashboard;
  }
  return PROD_DASHBOARD;
}

/** The dashboard of a backend this CLI knows (live or dev), or null for any other server. */
export function knownDashboardFor(apiUrl: string): string | null {
  if (apiUrl.includes(PROD_BACKEND)) return PROD_DASHBOARD;
  return DEV_BACKEND_DASHBOARDS.find((d) => apiUrl.includes(d.match))?.dashboard ?? null;
}

export function getDashboardUrl(): string {
  return resolveDashboardUrl({
    override: process.env["EXODUS_DASHBOARD_URL"],
    apiUrl: getConfig().apiUrl, // resolved from .env / env via loadConfig()
  });
}

// Vercel/CDN error responses (504s, 502s, etc.) return HTML, not JSON.
// Surface them as a structured error instead of crashing on JSON.parse.
async function readDashboardJson<T>(res: Response, path: string): Promise<T> {
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    return {
      error: formatNonJsonError(res.status, path, text),
      httpStatus: res.status,
      contentType: res.headers.get("content-type") ?? undefined,
    } as T;
  }
}

export class DashboardSetupError extends Error {}

/** Authenticated dashboard attachment. Never send the member's key to a storage URL or redirect. */
export async function getDashboardAttachment(path: string, selectedBrand = false) {
  const { apiUrl, apiKey } = getConfig();
  const setup = dashboardConfigError(apiUrl, apiKey, process.env["EXODUS_DASHBOARD_URL"]);
  if (setup) throw new DashboardSetupError(setup);
  return fetch(`${getDashboardUrl()}${path}`, { method: "GET", redirect: "error",
    headers: buildHeaders(apiKey, undefined, selectedBrand ? {} : { activeBrandOverride: "" }) });
}

/**
 * Landers acts on the API key's own brand, and its routes refuse an X-Active-Brand header, so every Landers request
 * leaves it off. One command's calls then all reach the same brand.
 */
const landersBrand = (path: string, override?: string) =>
  ["/api/v2/landers/", "/api/landers/", "/api/v2/member/landers/"].some(root => path.startsWith(root)) ? "" : override;

export async function apiGetDashboard<T>(
  path: string,
  opts?: { timeoutMs?: number; activeBrandOverride?: string; poll?: boolean },
): Promise<ApiResponse<T>> {
  const { apiUrl, apiKey } = getConfig();
  const cfgErr = dashboardConfigError(apiUrl, apiKey, process.env["EXODUS_DASHBOARD_URL"]);
  if (cfgErr) {
    return { ok: false, status: 0, data: { error: cfgErr } as T };
  }
  const url = `${getDashboardUrl()}${path}`;
  const headers = buildHeaders(apiKey, undefined, {
    activeBrandOverride: landersBrand(path, opts?.activeBrandOverride),
    poll: opts?.poll,
  });
  // Optional abort timeout so callers (e.g. `update`'s brand lookups) can't hang
  // indefinitely on a slow/unreachable dashboard. Omitted elsewhere = unchanged.
  const controller = opts?.timeoutMs ? new AbortController() : undefined;
  const timer = controller
    ? setTimeout(() => controller.abort(), opts!.timeoutMs)
    : undefined;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "GET",
      headers,
      signal: controller?.signal,
    });
  } catch {
    recordApiNoAnswer(path, undefined);
    return { ok: false, status: 0, data: { error: formatNetworkError(url) } as T };
  } finally {
    if (timer) clearTimeout(timer);
  }

  const data = await readDashboardJson<T>(res, path);
  recordApiAnswer(path, undefined, res.status, data);
  return { ok: res.ok, status: res.status, data };
}

export async function apiPostDashboard<T>(
  path: string,
  body: unknown,
  opts?: { timeoutMs?: number; activeBrandOverride?: string; checkoutMultipart?: true },
): Promise<ApiResponse<T>> {
  const { apiUrl, apiKey } = getConfig();
  const cfgErr = dashboardConfigError(apiUrl, apiKey, process.env["EXODUS_DASHBOARD_URL"]);
  if (cfgErr) {
    return { ok: false, status: 0, data: { error: cfgErr } as T };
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
    delete headers["Content-Type"]; // Fetch supplies the boundary for this exact form.
  }
  // Optional abort timeout so callers can bound a long-running dashboard route
  // (e.g. the sessions chat route's 300s maxDuration). Omitted elsewhere =
  // unchanged: no signal, so existing call sites behave exactly as before.
  const controller = opts?.timeoutMs ? new AbortController() : undefined;
  const timer = controller
    ? setTimeout(() => controller.abort(), opts!.timeoutMs)
    : undefined;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers,
      body: multipart ? (body as FormData) : JSON.stringify(body),
      ...(multipart || path === "/api/v2/member/workflow/doc" ? { redirect: "error" } : {}),
      signal: controller?.signal,
    });
  } catch {
    recordApiNoAnswer(path, body);
    return { ok: false, status: 0, data: { error: formatNetworkError(url) } as T };
  } finally {
    if (timer) clearTimeout(timer);
  }

  const data = await readDashboardJson<T>(res, path);
  recordApiAnswer(path, body, res.status, data);
  return { ok: res.ok, status: res.status, data };
}

export async function apiDeleteDashboard<T>(path: string): Promise<ApiResponse<T>> {
  const { apiUrl, apiKey } = getConfig();
  const cfgErr = dashboardConfigError(apiUrl, apiKey, process.env["EXODUS_DASHBOARD_URL"]);
  if (cfgErr) {
    return { ok: false, status: 0, data: { error: cfgErr } as T };
  }
  const url = `${getDashboardUrl()}${path}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "DELETE",
      headers: buildHeaders(apiKey),
    });
  } catch {
    recordApiNoAnswer(path, undefined);
    return { ok: false, status: 0, data: { error: formatNetworkError(url) } as T };
  }
  const data = await readDashboardJson<T>(res, path);
  recordApiAnswer(path, undefined, res.status, data);
  return { ok: res.ok, status: res.status, data };
}

/** PATCH a dashboard route with a JSON body (`exodus brand mechanisms edit`). Same headers and errors as the POST. */
export async function apiPatchDashboard<T>(path: string, body: unknown): Promise<ApiResponse<T>> {
  const { apiUrl, apiKey } = getConfig();
  const cfgErr = dashboardConfigError(apiUrl, apiKey, process.env["EXODUS_DASHBOARD_URL"]);
  if (cfgErr) {
    return { ok: false, status: 0, data: { error: cfgErr } as T };
  }
  const url = `${getDashboardUrl()}${path}`;
  let res: Response;
  try {
    res = await fetch(url, { method: "PATCH", headers: buildHeaders(apiKey), body: JSON.stringify(body) });
  } catch {
    recordApiNoAnswer(path, body);
    return { ok: false, status: 0, data: { error: formatNetworkError(url) } as T };
  }
  const data = await readDashboardJson<T>(res, path);
  recordApiAnswer(path, body, res.status, data);
  return { ok: res.ok, status: res.status, data };
}
