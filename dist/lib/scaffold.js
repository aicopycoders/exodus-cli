import fs from "node:fs";
import path from "node:path";
import { referencesDir, docsDir, templatesDir } from "./assets.js";
import { getChannel, stampChannel } from "./channel.js";
import { ensureGitignoreLine } from "./env-write.js";
import { stampTree } from "./scaffold-skills.js";
import { backupsDir, lstatOrNull, uniqueBackupPath } from "./scaffold-paths.js";
import { SHIPPED_CLAUDE_MD_SHA256, SHIPPED_PIPELINES_MD_SHA256 } from "./shipped-hashes.js";
import { sha256Text } from "./skill-hash.js";
export { LEGACY_RETIRED_SKILLS, writeSkills, writeSkillsWithReport, } from "./scaffold-skills.js";
export const ENV_SCAFFOLD = `# Exodus config — paste your dashboard .env block below this line.
# If setup asks for a key, use Settings -> Developers -> "Copy .env block".
# ONE key covers every brand you own; switch brands with brand subfolders or
# \`npx @aicopycoders/exodus brand use <slug>\`, never by editing this file.
`;
export function writeEnvScaffold(root, channel = getChannel()) {
    const envPath = path.join(root, ".env");
    if (fs.existsSync(envPath))
        return { created: false };
    fs.writeFileSync(envPath, stampChannel(ENV_SCAFFOLD, channel), { mode: 0o600 });
    if (process.platform !== "win32") {
        try {
            fs.chmodSync(envPath, 0o600);
        }
        catch {
        }
    }
    return { created: true };
}
const LOCAL_FILES = [".exodus/cli-log.json", ".exodus/tmp/"];
export function ensureGitignore(root) {
    const giPath = path.join(root, ".gitignore");
    const lines = fs.existsSync(giPath)
        ? fs.readFileSync(giPath, "utf8").split("\n")
        : ["node_modules/", "output/*", "!output/.gitkeep"];
    if (!lines.some((l) => l.trim() === ".env"))
        lines.push(".env");
    fs.writeFileSync(giPath, lines.join("\n").replace(/\n+$/, "") + "\n");
    for (const line of LOCAL_FILES)
        ensureGitignoreLine(root, line);
}
export function writeReferences(root, srcOverride, channel = getChannel()) {
    let src;
    try {
        src = referencesDir(srcOverride);
    }
    catch {
        return;
    }
    if (!fs.existsSync(src))
        return;
    const dest = path.join(root, "references");
    fs.rmSync(dest, { recursive: true, force: true });
    fs.cpSync(src, dest, { recursive: true });
    stampTree(dest, channel);
}
function isBundledDoc(existing, bundledRaw) {
    return (existing === bundledRaw ||
        existing === stampChannel(bundledRaw, "latest") ||
        existing === stampChannel(bundledRaw, "beta"));
}
const GUIDE_FILES = {
    "CLAUDE.md": { written: path.join(".exodus", "claude-md-written.sha256"), shipped: SHIPPED_CLAUDE_MD_SHA256 },
    "PIPELINES.md": { written: path.join(".exodus", "pipelines-md-written.sha256"), shipped: SHIPPED_PIPELINES_MD_SHA256 },
    "AGENTS.md": { written: path.join(".exodus", "agents-md-written.sha256"), shipped: new Set() },
};
function lastWritten(root, hashFile) {
    try {
        return fs.readFileSync(path.join(root, hashFile), "utf8").trim() || null;
    }
    catch {
        return null;
    }
}
function recordWritten(root, hashFile, written) {
    const dir = path.join(root, ".exodus");
    const stat = lstatOrNull(dir);
    if (!stat)
        fs.mkdirSync(dir);
    else if (stat.isSymbolicLink() || !stat.isDirectory())
        return;
    const file = path.join(root, hashFile);
    fs.rmSync(file, { force: true });
    fs.writeFileSync(file, `${sha256Text(written)}\n`);
}
function readShown(p) {
    try {
        return fs.readFileSync(p, "utf8");
    }
    catch {
        return null;
    }
}
function linksToGuideHere(destPath, realRoot) {
    try {
        const real = fs.realpathSync(destPath);
        return path.dirname(real) === realRoot && path.basename(real) in GUIDE_FILES;
    }
    catch {
        return false;
    }
}
export function writeDocsWithReport(root, srcOverride, channel = getChannel(), now = new Date()) {
    let src;
    try {
        src = docsDir(srcOverride);
    }
    catch {
        return { written: [], claudeMdBackup: null, agentsMdBackup: null, leftAlone: [] };
    }
    if (!fs.existsSync(src))
        return { written: [], claudeMdBackup: null, agentsMdBackup: null, leftAlone: [] };
    const realRoot = fs.realpathSync(root);
    const gemini = path.join(root, "GEMINI.md");
    if (fs.existsSync(path.join(src, "AGENTS.md")) && !lstatOrNull(gemini)) {
        fs.writeFileSync(gemini, "@AGENTS.md\n", { flag: "wx" });
    }
    const names = [];
    const leftAlone = [];
    const backups = {};
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.endsWith(".md"))
            continue;
        const content = fs.readFileSync(path.join(src, entry.name), "utf8");
        const destPath = path.join(root, entry.name);
        const guide = GUIDE_FILES[entry.name];
        const stat = lstatOrNull(destPath);
        const isLink = stat?.isSymbolicLink() === true;
        const existing = guide && stat && !(isLink && linksToGuideHere(destPath, realRoot)) ? readShown(destPath) : null;
        if (guide && existing !== null) {
            const hash = sha256Text(existing);
            if (!isBundledDoc(existing, content) && hash !== lastWritten(root, guide.written) && !guide.shipped.has(hash)) {
                const backupDir = backupsDir(root, realRoot);
                if (!backupDir) {
                    leftAlone.push(entry.name);
                    continue;
                }
                const stamp = now.toISOString().replace(/[:.]/g, "-");
                const backupName = path.basename(uniqueBackupPath(backupDir, entry.name, stamp, "."));
                fs.writeFileSync(path.join(backupDir, backupName), existing, "utf8");
                backups[entry.name] = path.posix.join(".exodus", "backups", backupName);
            }
        }
        if (isLink)
            fs.rmSync(destPath);
        const written = stampChannel(content, channel);
        fs.writeFileSync(destPath, written);
        if (guide)
            recordWritten(root, guide.written, written);
        names.push(entry.name);
    }
    return {
        written: names.sort(),
        claudeMdBackup: backups["CLAUDE.md"] ?? null,
        agentsMdBackup: backups["AGENTS.md"] ?? null,
        leftAlone,
    };
}
export function writeDocs(root, srcOverride, channel = getChannel()) {
    return writeDocsWithReport(root, srcOverride, channel).written;
}
export function writeStandards(root, srcOverride, channel = getChannel()) {
    const dest = path.join(root, "STANDARDS.md");
    if (fs.existsSync(dest))
        return { created: false };
    let src;
    try {
        src = templatesDir(srcOverride);
    }
    catch {
        return { created: false };
    }
    const template = path.join(src, "STANDARDS.md");
    if (!fs.existsSync(template))
        return { created: false };
    fs.writeFileSync(dest, stampChannel(fs.readFileSync(template, "utf8"), channel));
    return { created: true };
}
export function ensureBaseDirs(root) {
    const out = path.join(root, "output");
    fs.mkdirSync(out, { recursive: true });
    const keep = path.join(out, ".gitkeep");
    if (!fs.existsSync(keep))
        fs.writeFileSync(keep, "");
    fs.mkdirSync(path.join(root, "state"), { recursive: true });
    fs.mkdirSync(path.join(root, "inputs"), { recursive: true });
    const exodusDir = path.join(root, ".exodus");
    fs.mkdirSync(exodusDir, { recursive: true });
    const statePath = path.join(exodusDir, "state.json");
    if (!fs.existsSync(statePath)) {
        fs.writeFileSync(statePath, JSON.stringify({ layoutVersion: 2, managedSkills: [] }, null, 2) + "\n");
    }
}
