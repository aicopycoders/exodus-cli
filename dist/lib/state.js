import fs from "node:fs";
import path from "node:path";
import { findParentRoot, readStateFile, resetStateWarningsForTest } from "./layout.js";
export { resetStateWarningsForTest };
export function findWorkspaceRoot() {
    return findParentRoot();
}
function findStateDir(root) {
    return path.join(root ?? findWorkspaceRoot(), ".exodus");
}
function statePath(root) {
    return path.join(findStateDir(root), "state.json");
}
export function inspectStateFile(root) {
    const p = statePath(root);
    if (!fs.existsSync(p))
        return { status: "missing", path: p };
    try {
        const raw = fs.readFileSync(p, "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
            return { status: "ok", path: p };
        }
        return { status: "invalid", path: p, error: "expected a JSON object" };
    }
    catch (err) {
        return {
            status: "invalid",
            path: p,
            error: err instanceof Error ? err.message : String(err),
        };
    }
}
function readState(root) {
    return readStateFile(root ?? findWorkspaceRoot());
}
function writeState(next, root) {
    const dir = findStateDir(root);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(statePath(root), JSON.stringify(next, null, 2) + "\n", "utf-8");
}
export function getActiveBrand() {
    return readState().activeBrand ?? null;
}
export function setActiveBrand(slug) {
    const s = readState();
    s.activeBrand = slug;
    writeState(s);
}
export function clearActiveBrand() {
    const s = readState();
    delete s.activeBrand;
    writeState(s);
}
export function getLayoutVersion() {
    return readState().layoutVersion ?? null;
}
export function setLayoutVersion(version) {
    const s = readState();
    s.layoutVersion = version;
    writeState(s);
}
export function getScaffoldVersion(root) {
    return readState(root).scaffoldVersion ?? null;
}
export function setScaffoldVersion(version, root) {
    const s = readState(root);
    s.scaffoldVersion = version;
    writeState(s, root);
}
export function getManagedSkills(root) {
    const raw = readState(root).managedSkills;
    if (!Array.isArray(raw))
        return null;
    return raw.filter((entry) => typeof entry === "string" && entry.length > 0);
}
export function setManagedSkills(skills, root) {
    const s = readState(root);
    s.managedSkills = [...new Set(skills)].sort();
    writeState(s, root);
}
export function getSkillHashes(root) {
    const raw = readState(root).skillHashes;
    if (raw === null || typeof raw !== "object" || Array.isArray(raw))
        return {};
    const out = {};
    for (const [key, value] of Object.entries(raw)) {
        if (typeof value === "string" && value.length > 0)
            out[key] = value;
    }
    return out;
}
export function setSkillHashes(hashes, root) {
    const s = readState(root);
    s.skillHashes = Object.fromEntries(Object.entries(hashes).sort(([a], [b]) => a.localeCompare(b)));
    writeState(s, root);
}
export function getCrashReportingPath(root) {
    return statePath(root);
}
export function getCrashReporting(root) {
    const val = readState(root).crashReporting;
    return typeof val === "boolean" ? val : null;
}
export function setCrashReporting(enabled, root) {
    const s = readState(root);
    s.crashReporting = enabled;
    writeState(s, root);
}
export function getReportsNoticeAt(root) {
    const val = readState(root).reportsNoticeAt;
    return typeof val === "number" && Number.isFinite(val) ? val : null;
}
export function setReportsNoticeAt(at, root) {
    const s = readState(root);
    s.reportsNoticeAt = at;
    writeState(s, root);
}
