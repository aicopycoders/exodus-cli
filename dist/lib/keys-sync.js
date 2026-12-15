import { pkgRef } from "./channel.js";
import fs from "node:fs";
import path from "node:path";
import { apiGetDashboard } from "./client.js";
export const PROVIDER_ENV_MAP = {
    genesis: "GENESIS_API_KEY",
    anthropic: "ANTHROPIC_API_KEY",
    openrouter: "OPENROUTER_API_KEY",
    elevenlabs: "ELEVENLABS_API_KEY",
    kie: "KIE_API_KEY",
};
export const SERVER_RESOLVED_PROVIDERS = new Set([
    "imgflip",
    "scrapecreators",
    "apify",
    "browserbase",
    "fal",
]);
export async function fetchRemoteKeys() {
    const res = await apiGetDashboard("/api/settings/keys");
    if (!res.ok) {
        const msg = res.data?.error ??
            `failed to fetch keys from dashboard (HTTP ${res.status})`;
        throw new Error(msg);
    }
    return { keys: res.data.keys ?? {}, failed: res.data.failed ?? [] };
}
export function resolveEnvFilePath() {
    let dir = process.cwd();
    for (let i = 0; i <= 5; i++) {
        const candidate = path.join(dir, ".env");
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
            return candidate;
        }
        const parent = path.dirname(dir);
        if (parent === dir)
            break;
        dir = parent;
    }
    return path.join(process.cwd(), ".env");
}
export function upsertEnvVars(filePath, vars) {
    let content = "";
    try {
        content = fs.readFileSync(filePath, "utf8");
    }
    catch (e) {
        if (e.code !== "ENOENT")
            throw e;
    }
    const lines = content.length ? content.split(/\r?\n/) : [];
    const results = [];
    for (const [name, value] of Object.entries(vars)) {
        const formatted = `${name}=${formatEnvValue(value)}`;
        const idx = lines.findIndex((l) => {
            const t = l.trim();
            if (!t || t.startsWith("#"))
                return false;
            const eq = t.indexOf("=");
            return eq > 0 && t.slice(0, eq).trim() === name;
        });
        if (idx === -1) {
            lines.push(formatted);
            results.push({ name, action: "added" });
        }
        else if (lines[idx] === formatted) {
            results.push({ name, action: "unchanged" });
        }
        else {
            lines[idx] = formatted;
            results.push({ name, action: "updated" });
        }
    }
    const existed = fs.existsSync(filePath);
    let out = lines.join("\n");
    if (!out.endsWith("\n"))
        out += "\n";
    fs.writeFileSync(filePath, out, { mode: 0o600 });
    if (!existed && process.platform !== "win32") {
        try {
            fs.chmodSync(filePath, 0o600);
        }
        catch {
        }
    }
    return results;
}
export function mapKeysToEnvVars(keys) {
    const vars = {};
    const serverResolved = [];
    const skipped = [];
    for (const [provider, value] of Object.entries(keys)) {
        const envName = PROVIDER_ENV_MAP[provider];
        if (envName)
            vars[envName] = value;
        else if (SERVER_RESOLVED_PROVIDERS.has(provider))
            serverResolved.push(provider);
        else
            skipped.push(provider);
    }
    return { vars, serverResolved, skipped };
}
function formatEnvValue(value) {
    if (/[\s#'"]/.test(value)) {
        return `"${value.replace(/"/g, '\\"')}"`;
    }
    return value;
}
export const DEFAULT_GENESIS_BASE_URL = "https://gas.copycoders.ai/api/v1";
export function readEnvValue(filePath, name) {
    let content;
    try {
        content = fs.readFileSync(filePath, "utf8");
    }
    catch {
        return undefined;
    }
    for (const line of content.split(/\r?\n/)) {
        const t = line.trim();
        if (!t || t.startsWith("#"))
            continue;
        const eq = t.indexOf("=");
        if (eq <= 0 || t.slice(0, eq).trim() !== name)
            continue;
        let value = t.slice(eq + 1).trim();
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
            value = value.slice(1, -1).replace(/\\"/g, '"');
        }
        return value;
    }
    return undefined;
}
export function genesisBaseUrlToAdd(filePath) {
    return readEnvValue(filePath, "GENESIS_BASE_URL") ? {} : { GENESIS_BASE_URL: DEFAULT_GENESIS_BASE_URL };
}
export async function checkGenesisKey(baseUrl, key, fetchImpl = fetch) {
    try {
        const res = await fetchImpl(`${baseUrl.replace(/\/+$/, "")}/models`, {
            headers: { Authorization: `Bearer ${key}` },
            signal: AbortSignal.timeout(10_000),
        });
        if (res.ok)
            return "accepted";
        if (res.status !== 401 && res.status !== 403)
            return "unchecked";
        const body = (await res.json());
        return body?.error?.type === "auth_error" ? "refused" : "unchecked";
    }
    catch {
        return "unchecked";
    }
}
export const GENESIS_KEY_REFUSED_LINES = [
    "Genesis did not accept the Genesis key from your dashboard, so the Genesis bots will not run with it.",
    "Get a new key: on the dashboard, open Settings → Developers. For Genesis, choose Refresh or Connect Genesis. Check the row menu if needed.",
    `Then run npx ${pkgRef()} keys pull again.`,
];
