import { isPlaceholderApiUrl } from "./backend-hint.js";

/** Plain error when the folder has no EXODUS_API_URL configured yet (C-F1). */
export const SETUP_REQUIRED_MESSAGE =
  "Exodus is not set up in this folder yet. Run exodus init and paste your .env block from Settings → Claude Code.";

/** Plain error when EXODUS_API_URL is set but EXODUS_API_KEY is missing (C-F2). */
export const MISSING_API_KEY_MESSAGE =
  "EXODUS_API_KEY is missing. Run exodus init and paste your .env block from Settings → Claude Code.";

export function hostOfUrl(url: string): string {
  try {
    return new URL(url).host || url;
  } catch {
    return url;
  }
}

/** Validate EXODUS_API_URL and EXODUS_API_KEY before building a Convex API request. */
export function apiConfigError(apiUrl: string, apiKey: string): string | null {
  if (!apiUrl || isPlaceholderApiUrl(apiUrl)) {
    return SETUP_REQUIRED_MESSAGE;
  }
  try {
    const parsed = new URL(apiUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return `EXODUS_API_URL ("${apiUrl}") is not a valid http(s) URL. Check your .env or run exodus init.`;
    }
  } catch {
    return `EXODUS_API_URL ("${apiUrl}") is not a valid URL. Check your .env or run exodus init.`;
  }
  if (!apiKey) {
    return MISSING_API_KEY_MESSAGE;
  }
  return null;
}

/** Validate config before a dashboard (Next.js) request. */
export function dashboardConfigError(
  apiUrl: string,
  apiKey: string,
  dashboardOverride?: string,
): string | null {
  if (!dashboardOverride && (!apiUrl || isPlaceholderApiUrl(apiUrl))) {
    return SETUP_REQUIRED_MESSAGE;
  }
  if (dashboardOverride) {
    try {
      const parsed = new URL(dashboardOverride);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return `EXODUS_DASHBOARD_URL ("${dashboardOverride}") is not a valid http(s) URL. Check your .env.`;
      }
    } catch {
      return `EXODUS_DASHBOARD_URL ("${dashboardOverride}") is not a valid URL. Check your .env.`;
    }
  }
  if (!apiKey) {
    return MISSING_API_KEY_MESSAGE;
  }
  return null;
}

/** Plain message when a fetch fails because the server cannot be reached (C-F6). */
export function formatNetworkError(url: string): string {
  const host = hostOfUrl(url);
  const target = /\.convex\.(site|cloud)$/i.test(host) ? "the Exodus server" : host;
  return `Could not reach ${target}. Check your network connection or EXODUS_API_URL in .env.`;
}

/** Plain message for non-JSON responses, with friendly copy for transient gateway 502/503/504 (C-F6). */
export function formatNonJsonError(
  status: number,
  reqPath: string,
  text: string,
): string {
  if (status === 502 || status === 503 || status === 504) {
    return `The Exodus server returned a temporary error (${status}). Try again in a moment.`;
  }
  const snippet = text.replace(/\s+/g, " ").trim().slice(0, 300);
  return `Non-JSON ${status} from ${reqPath}: ${snippet}`;
}
