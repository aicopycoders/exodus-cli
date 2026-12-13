import { isPlaceholderApiUrl } from "./backend-hint.js";
export const SETUP_REQUIRED_MESSAGE = "Exodus is not set up in this folder yet. Run exodus init and paste your .env block from Settings → Claude Code.";
export const MISSING_API_KEY_MESSAGE = "EXODUS_API_KEY is missing. Run exodus init and paste your .env block from Settings → Claude Code.";
export function hostOfUrl(url) {
    try {
        return new URL(url).host || url;
    }
    catch {
        return url;
    }
}
export function apiConfigError(apiUrl, apiKey) {
    if (!apiUrl || isPlaceholderApiUrl(apiUrl)) {
        return SETUP_REQUIRED_MESSAGE;
    }
    try {
        const parsed = new URL(apiUrl);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return `EXODUS_API_URL ("${apiUrl}") is not a valid http(s) URL. Check your .env or run exodus init.`;
        }
    }
    catch {
        return `EXODUS_API_URL ("${apiUrl}") is not a valid URL. Check your .env or run exodus init.`;
    }
    if (!apiKey) {
        return MISSING_API_KEY_MESSAGE;
    }
    return null;
}
export function dashboardConfigError(apiUrl, apiKey, dashboardOverride) {
    if (!dashboardOverride && (!apiUrl || isPlaceholderApiUrl(apiUrl))) {
        return SETUP_REQUIRED_MESSAGE;
    }
    if (dashboardOverride) {
        try {
            const parsed = new URL(dashboardOverride);
            if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
                return `EXODUS_DASHBOARD_URL ("${dashboardOverride}") is not a valid http(s) URL. Check your .env.`;
            }
        }
        catch {
            return `EXODUS_DASHBOARD_URL ("${dashboardOverride}") is not a valid URL. Check your .env.`;
        }
    }
    if (!apiKey) {
        return MISSING_API_KEY_MESSAGE;
    }
    return null;
}
export function formatNetworkError(url) {
    const host = hostOfUrl(url);
    const target = /\.convex\.(site|cloud)$/i.test(host) ? "the Exodus server" : host;
    return `Could not reach ${target}. Check your network connection or EXODUS_API_URL in .env.`;
}
export function formatNonJsonError(status, reqPath, text) {
    if (status === 502 || status === 503 || status === 504) {
        return `The Exodus server returned a temporary error (${status}). Try again in a moment.`;
    }
    const snippet = text.replace(/\s+/g, " ").trim().slice(0, 300);
    return `Non-JSON ${status} from ${reqPath}: ${snippet}`;
}
