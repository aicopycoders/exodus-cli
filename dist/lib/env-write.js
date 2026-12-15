import { pkgRef } from "./channel.js";
import fs from "node:fs";
import path from "node:path";
import { parseEnvFile } from "./client.js";
import { pendingDir } from "./device-login.js";
import { upsertEnvVars } from "./keys-sync.js";
export const KEY_NAMES = ["EXODUS_API_KEY", "VAD_API_KEY"];
export function envPathOf(root) {
    return path.join(root, ".env");
}
export function readFolderKey(root, env = process.env) {
    const vars = folderVars(root);
    const name = KEY_NAMES.find((n) => vars[n] !== undefined);
    if (!name || !vars[name])
        return null;
    const apiUrlInFile = (vars.EXODUS_API_URL ?? vars.CONVEX_SITE_URL) !== undefined;
    return { name, key: vars[name], apiUrl: apiUrlOf(vars, env), apiUrlInFile };
}
export function readFolderApiUrl(root, env = process.env) {
    return apiUrlOf(folderVars(root), env);
}
function folderVars(root) {
    try {
        return parseEnvFile(fs.readFileSync(envPathOf(root), "utf8"));
    }
    catch {
        return {};
    }
}
function apiUrlOf(vars, env) {
    const apiUrl = vars.EXODUS_API_URL ?? vars.CONVEX_SITE_URL ?? env.EXODUS_API_URL ?? env.CONVEX_SITE_URL ?? "";
    return apiUrl ? apiUrl.replace(/\/+$/, "") : null;
}
export function lastFour(key) {
    return `…${key.slice(-4)}`;
}
function lineName(line) {
    const t = line.trim();
    if (!t || t.startsWith("#"))
        return null;
    const eq = t.indexOf("=");
    return eq > 0 ? t.slice(0, eq).trim() : null;
}
function pruneEnvLines(file, drop, dedupe) {
    let content;
    try {
        content = fs.readFileSync(file, "utf8");
    }
    catch {
        return;
    }
    const lines = content.split(/\r?\n/);
    const seen = new Set();
    const kept = lines.filter((l) => {
        const name = lineName(l);
        if (name === null)
            return true;
        if (drop.includes(name))
            return false;
        if (!dedupe.includes(name))
            return true;
        if (seen.has(name))
            return false;
        seen.add(name);
        return true;
    });
    if (kept.length !== lines.length)
        fs.writeFileSync(file, kept.join("\n"));
}
export function tightenEnv(file) {
    if (process.platform === "win32")
        return;
    try {
        fs.chmodSync(file, 0o600);
    }
    catch {
    }
}
export function writeKey(root, key, apiUrl, dead) {
    const file = envPathOf(root);
    upsertEnvVars(file, { EXODUS_API_KEY: key, EXODUS_API_URL: apiUrl });
    pruneEnvLines(file, dead && dead.name !== "EXODUS_API_KEY" ? [dead.name] : [], ["EXODUS_API_KEY", "EXODUS_API_URL"]);
    tightenEnv(file);
}
export function otherKeyLine(root) {
    const vars = folderVars(root);
    const used = vars.EXODUS_API_KEY;
    const old = vars.VAD_API_KEY;
    if (!used || !old || old === used)
        return null;
    return { name: "VAD_API_KEY", lastFour: lastFour(old) };
}
export function ensureGitignoreLine(root, line) {
    const file = path.join(root, ".gitignore");
    if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink())
        return;
    const content = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
    if (content.split(/\r?\n/).some((l) => l.trim() === line))
        return;
    const body = content.replace(/\n+$/, "");
    fs.writeFileSync(file, `${body ? `${body}\n` : ""}${line}\n`);
}
export function folderProblem(root) {
    if (fs.lstatSync(path.join(root, ".env"), { throwIfNoEntry: false })?.isSymbolicLink()) {
        return `.env here is a link to another file, so setup does not write a key into it. Make .env a plain file in this folder, then run npx ${pkgRef()} setup again.`;
    }
    const exodus = fs.lstatSync(path.join(root, ".exodus"), { throwIfNoEntry: false });
    if (exodus && (!exodus.isDirectory() || !pendingDir(root))) {
        return `.exodus here is a link or not a folder, so setup cannot keep the sign-in. Make it a plain folder, then run npx ${pkgRef()} setup again.`;
    }
    return null;
}
export function sameHost(a, b) {
    try {
        return new URL(a).host === new URL(b).host;
    }
    catch {
        return false;
    }
}
