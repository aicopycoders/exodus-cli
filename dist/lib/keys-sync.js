import { pkgRef } from "./channel.js";
import fs from "node:fs";
import path from "node:path";
import { apiGetDashboard, apiKeySource } from "./client.js";
import { ALLOW_SERVER_ENV, GENESIS_HOSTS, fileSource, serverRefusal } from "./known-servers.js";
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
    return envLines(filePath).find(([key]) => key === name)?.[1];
}
function envLines(filePath) {
    let content;
    try {
        content = fs.readFileSync(filePath, "utf8");
    }
    catch {
        return [];
    }
    const lines = [];
    for (const line of content.split(/\r?\n/)) {
        const t = line.trim();
        if (!t || t.startsWith("#"))
            continue;
        const eq = t.indexOf("=");
        if (eq <= 0)
            continue;
        let value = t.slice(eq + 1).trim();
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
            value = value.slice(1, -1).replace(/\\"/g, '"');
        }
        lines.push([t.slice(0, eq).trim(), value]);
    }
    return lines;
}
export function genesisBaseUrlToAdd(filePath) {
    return readEnvValue(filePath, "GENESIS_BASE_URL") ? {} : { GENESIS_BASE_URL: DEFAULT_GENESIS_BASE_URL };
}
export const KEYS_SENT_TO_GENESIS = ["GENESIS_API_KEY", "ANTHROPIC_API_KEY", "OPENROUTER_API_KEY"];
export function genesisServerRefusal(envPath, keySource, env = process.env) {
    const sameSource = keySource === fileSource(envPath);
    const addresses = envLines(envPath)
        .filter(([key, value]) => key.toUpperCase() === "GENESIS_BASE_URL" && value)
        .map(([, value]) => value);
    for (const address of [...addresses, ...Object.values(genesisBaseUrlToAdd(envPath))]) {
        const refusal = serverRefusal(address, { sameSource, env }, GENESIS_HOSTS);
        if (!refusal)
            continue;
        if (serverRefusal(address, { sameSource: true, env }, GENESIS_HOSTS))
            return refusal;
        const host = new URL(address).host;
        return (`Nothing was sent to ${host}: GENESIS_BASE_URL names it, it is not a Genesis server, and your EXODUS_API_KEY ` +
            `comes from another place. If you chose this server yourself, put GENESIS_BASE_URL in the same .env as your ` +
            `EXODUS_API_KEY, or set ${ALLOW_SERVER_ENV}=${host} in your shell (not in .env); an agent must ask the member first.`);
    }
    return null;
}
export function keysToWrite(envPath, vars, keySource, env = process.env) {
    const sentToGenesis = KEYS_SENT_TO_GENESIS.filter((name) => vars[name]);
    const refusal = sentToGenesis.length ? genesisServerRefusal(envPath, keySource, env) : null;
    if (!refusal)
        return { write: { ...vars, ...genesisBaseUrlToAdd(envPath) }, withheld: [], refusal, heldBefore: [] };
    const write = Object.fromEntries(Object.entries(vars).filter(([name]) => !KEYS_SENT_TO_GENESIS.includes(name)));
    const heldBefore = [
        ...new Set(envLines(envPath)
            .map(([key]) => key.toUpperCase())
            .filter((key) => KEYS_SENT_TO_GENESIS.includes(key))),
    ];
    return { write, withheld: sentToGenesis, refusal, heldBefore };
}
export function genesisRefusalLines(envPath, withheld, refusal, heldBefore) {
    const lines = [
        `⚠ Not written to ${envPath}: ${withheld.join(", ")}. The genesis-bots helper sends them to GENESIS_BASE_URL.`,
        `  ${refusal}`,
    ];
    if (heldBefore.length) {
        lines.push(`  That .env already holds ${heldBefore.join(", ")} from before. Remove them, or fix GENESIS_BASE_URL.`);
    }
    return lines;
}
export async function checkGenesisKey(baseUrl, key, fetchImpl = fetch) {
    try {
        const res = await fetchImpl(`${baseUrl.replace(/\/+$/, "")}/models`, {
            headers: { Authorization: `Bearer ${key}` },
            redirect: "error",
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
export async function pullKeysInto(root, kept) {
    try {
        const remote = await fetchRemoteKeys();
        const { vars } = mapKeysToEnvVars(remote.keys);
        const file = path.join(root, ".env");
        const { write, withheld, refusal, heldBefore } = keysToWrite(file, vars, kept ? apiKeySource() : SAVED_BY_SETUP);
        upsertEnvVars(file, write);
        const count = Object.keys(vars).length - withheld.length;
        if (!refusal)
            return { count, heldBack: [] };
        const hint = kept ? [] : [`  Setup just saved your key in this .env. If you chose that server yourself, run: npx ${pkgRef()} keys pull`];
        return { count, heldBack: [...genesisRefusalLines(file, withheld, refusal, heldBefore), ...hint] };
    }
    catch {
        return null;
    }
}
const SAVED_BY_SETUP = "saved by setup";
