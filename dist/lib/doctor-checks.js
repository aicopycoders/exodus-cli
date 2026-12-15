import fs from "node:fs";
import path from "node:path";
import { isPlaceholderApiUrl } from "./backend-hint.js";
import { getApiUrl } from "./client.js";
import { pkgRef } from "./channel.js";
import { findWorkspaceRoot, inspectStateFile } from "./state.js";
export function checkStateFile(root) {
    const info = inspectStateFile(root);
    if (info.status !== "invalid")
        return null;
    return {
        ok: false,
        label: "Workspace state (.exodus/state.json)",
        detail: `not valid JSON (${info.error ?? "parse failed"}) — saved brand and settings are ignored`,
        fix: `fix the JSON in .exodus/state.json, or move it aside and run \`npx ${pkgRef()} init\``,
    };
}
export function checkEnvPermissions(root, platform = process.platform) {
    if (platform === "win32")
        return null;
    const envPath = path.join(root ?? findWorkspaceRoot(), ".env");
    if (!fs.existsSync(envPath))
        return null;
    let mode;
    try {
        mode = fs.statSync(envPath).mode;
    }
    catch {
        return null;
    }
    if (typeof mode !== "number")
        return null;
    const perm = mode & 0o777;
    if ((perm & 0o077) === 0)
        return null;
    const octal = `0${perm.toString(8).padStart(3, "0")}`;
    return {
        ok: true,
        warn: true,
        label: ".env permissions",
        detail: `mode ${octal} — readable by other local users`,
        fix: `run \`chmod 600 "${envPath}"\` (or \`chmod 600 .env\`)`,
    };
}
export function isInsideExodusRepo(cwd, pkgRoot) {
    const candidates = [pkgRoot, path.dirname(pkgRoot)];
    const repoRoot = candidates.find((dir) => fs.existsSync(path.join(dir, ".git")));
    if (!repoRoot)
        return false;
    try {
        const realCwd = fs.realpathSync(cwd);
        const realRepo = fs.realpathSync(repoRoot);
        return realCwd === realRepo || realCwd.startsWith(`${realRepo}${path.sep}`);
    }
    catch {
        const rel = path.relative(repoRoot, cwd);
        return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
    }
}
export function hasConfiguredApiUrl() {
    const url = typeof getApiUrl === "function" ? getApiUrl() : "";
    if (!url || isPlaceholderApiUrl(url))
        return false;
    try {
        const parsed = new URL(url);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
    }
    catch {
        return false;
    }
}
export function printDoctorResult(r) {
    const icon = r.todo
        ? "\x1b[36m▸\x1b[0m"
        : r.ok && r.warn
            ? "\x1b[33m⚠️\x1b[0m"
            : r.ok
                ? "\x1b[32m✅\x1b[0m"
                : "\x1b[31m❌\x1b[0m";
    const detail = r.detail ? ` — ${r.detail}` : "";
    console.log(`${icon} ${r.label}${detail}`);
    if ((!r.ok || r.warn || r.todo) && r.fix) {
        console.log(`   → ${r.fix}`);
    }
}
export function printDoctorJson(results) {
    const failures = results.filter((r) => !r.ok).length;
    const warnings = results.filter((r) => r.ok && r.warn && !r.todo).length;
    console.log(JSON.stringify({
        ok: failures === 0,
        failures,
        warnings,
        checks: results,
    }));
}
export function noAnswer(res) {
    if (res.status !== 0)
        return null;
    const error = res.data?.error;
    return typeof error === "string" && error.trim() ? error : "No answer from the server.";
}
export const SETUP_FIX = `check your connection, EXODUS_API_URL and EXODUS_API_KEY in .env or run npx ${pkgRef()} setup`;
export async function runDoctorNetworkChecks(runners) {
    const settled = await Promise.allSettled(runners.map((r) => r.run()));
    const out = [];
    for (let i = 0; i < settled.length; i++) {
        const item = settled[i];
        if (item.status === "fulfilled") {
            if (Array.isArray(item.value))
                out.push(...item.value);
            else
                out.push(item.value);
        }
        else {
            const err = item.reason;
            out.push({
                ok: false,
                label: runners[i].label,
                detail: err instanceof Error ? err.message : String(err),
            });
        }
    }
    return out;
}
