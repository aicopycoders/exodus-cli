import path from "node:path";
const LIVE_BACKEND = "accomplished-tapir-106";
const DEV_BACKEND = "good-cod-360";
const LIVE_DASHBOARD = "https://xo.copycoders.ai";
const DEV_DASHBOARD = "https://dev.xo.copycoders.ai";
export const ALLOW_SERVER_ENV = "EXODUS_ALLOW_SERVER";
export const API_URL_NAMES = ["EXODUS_API_URL", "CONVEX_SITE_URL"];
export const API_KEY_NAMES = ["EXODUS_API_KEY", "VAD_API_KEY"];
export const FROM_SHELL = "shell";
export function fileSource(envPath) {
    return path.resolve(envPath);
}
const copiedFromFile = new Map();
export function noteCopiedFromFile(name, value, envPath) {
    copiedFromFile.set(name, { value, file: fileSource(envPath) });
}
export function forgetCopiedFromFileForTest() {
    copiedFromFile.clear();
}
export function envForChildCli() {
    const env = { ...process.env };
    for (const [name, copied] of copiedFromFile) {
        if (env[name] === copied.value)
            delete env[name];
    }
    return env;
}
function copiedFile(name, value) {
    const wanted = name.toUpperCase();
    for (const [copiedName, copied] of copiedFromFile) {
        if (copied.value === value && copiedName.toUpperCase() === wanted)
            return copied.file;
    }
    return null;
}
export function envSetting(names, env = process.env) {
    for (const name of names) {
        const value = env[name];
        if (value === undefined)
            continue;
        return { value, source: copiedFile(name, value) ?? FROM_SHELL };
    }
    return { value: "", source: FROM_SHELL };
}
const backendHosts = (deployment) => [`${deployment}.convex.site`, `${deployment}.convex.cloud`];
const LIVE_BACKEND_HOSTS = backendHosts(LIVE_BACKEND);
const DEV_BACKEND_HOSTS = backendHosts(DEV_BACKEND);
export const EXODUS_HOSTS = new Set([
    ...LIVE_BACKEND_HOSTS,
    ...DEV_BACKEND_HOSTS,
    new URL(LIVE_DASHBOARD).host,
    new URL(DEV_DASHBOARD).host,
]);
export const GENESIS_HOSTS = new Set(["gas.copycoders.ai", "genesis.copycoders.ai"]);
const THIS_COMPUTER = new Set(["localhost", "127.0.0.1", "[::1]"]);
function httpUrl(address) {
    try {
        const url = new URL(address);
        return url.protocol === "https:" || url.protocol === "http:" ? url : null;
    }
    catch {
        return null;
    }
}
export function dashboardOfBackend(apiUrl) {
    const url = httpUrl(apiUrl);
    if (url?.protocol !== "https:")
        return null;
    const host = url.host;
    if (LIVE_BACKEND_HOSTS.includes(host))
        return LIVE_DASHBOARD;
    if (DEV_BACKEND_HOSTS.includes(host))
        return DEV_DASHBOARD;
    return null;
}
const hasCredentials = (url) => Boolean(url.username || url.password);
function allowedOnPurpose(url, env) {
    for (const entry of (env[ALLOW_SERVER_ENV] ?? "").split(/[\s,]+/)) {
        if (!entry)
            continue;
        const allowed = httpUrl(entry.includes("://") ? entry : `https://${entry}`);
        if (allowed && !hasCredentials(allowed) && allowed.protocol === url.protocol && allowed.host === url.host)
            return true;
    }
    return false;
}
export function serverRefusal(address, from, known = EXODUS_HOSTS) {
    const url = httpUrl(address);
    if (!url)
        return "Nothing was sent: the server address is not a valid http(s) URL.";
    const refusal = hostRefusal(url, from, known);
    if (refusal || !hasCredentials(url))
        return refusal;
    return `Nothing was sent to ${url.host}: its address holds a name or password before the @. Remove them.`;
}
function hostRefusal(url, from, known) {
    if (THIS_COMPUTER.has(url.hostname) || allowedOnPurpose(url, from.env ?? process.env))
        return null;
    if (url.protocol === "http:") {
        if (known.has(url.host)) {
            return `Nothing was sent to ${url.host} because its address starts with http://. Change it to https://${url.host}.`;
        }
        return (`Nothing was sent to ${url.host} because its address starts with http://, and your key goes to another computer ` +
            `only over https. Change it to https://${url.host}, or, for a server on your own network, set ` +
            `${ALLOW_SERVER_ENV}=http://${url.host} in your shell (not in .env); an agent must ask the member first.`);
    }
    if (from.sameSource || known.has(url.host))
        return null;
    return (`Nothing was sent to ${url.host}: its address and your key come from different places. If you chose this server ` +
        `yourself, put its address and the key in the same .env, or set ${ALLOW_SERVER_ENV}=${url.host} in your shell ` +
        `(not in .env); an agent must ask the member first.`);
}
export function signInRefusal(dashboard, env = process.env) {
    const override = envSetting(["EXODUS_DASHBOARD_URL"], env);
    if (!override.value || override.source === FROM_SHELL)
        return null;
    const url = httpUrl(dashboard);
    if (!url)
        return "Setup does not sign in there: the dashboard address in .env is not a valid http(s) URL.";
    if (hasCredentials(url)) {
        return `Setup does not sign in at ${url.host}: its address in .env holds a name or password before the @. Remove them.`;
    }
    if (THIS_COMPUTER.has(url.hostname) || allowedOnPurpose(url, env))
        return null;
    if (EXODUS_HOSTS.has(url.host)) {
        if (url.protocol === "https:")
            return null;
        return `Setup does not sign in at ${url.host} because its address in .env starts with http://. Change it to https://${url.host}.`;
    }
    const allow = url.protocol === "https:" ? url.host : `http://${url.host}`;
    return (`Setup does not sign in at ${url.host}: a line in .env names it as the dashboard, and this CLI does not know it. ` +
        `If you chose this dashboard yourself, set ${ALLOW_SERVER_ENV}=${allow} in your shell (not in .env) and run setup ` +
        `again; an agent must ask the member first.`);
}
