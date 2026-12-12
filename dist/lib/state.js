import fs from "node:fs";
import path from "node:path";
import { findParentRoot } from "./layout.js";
export function findWorkspaceRoot() {
    return findParentRoot();
}
function findStateDir(root) {
    return path.join(root ?? findWorkspaceRoot(), ".exodus");
}
function statePath(root) {
    return path.join(findStateDir(root), "state.json");
}
function readState(root) {
    const p = statePath(root);
    if (!fs.existsSync(p))
        return {};
    try {
        const parsed = JSON.parse(fs.readFileSync(p, "utf-8"));
        return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    }
    catch {
        return {};
    }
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
