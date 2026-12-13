import fs from "node:fs";
import path from "node:path";
import { skillsDir } from "./assets.js";
import { getChannel, stampChannel } from "./channel.js";
import { assertPathWithinRoot, backupsDir, isInsideDir, isSafeSkillName, lstatOrNull, retiredSkillsDir, safeExistingDir, sharedFolder, uniqueBackupPath, } from "./scaffold-paths.js";
import { SHIPPED_SKILL_SHA256 } from "./shipped-hashes.js";
import { hashSkillDir } from "./skill-hash.js";
import { getManagedSkills, getSkillHashes, setManagedSkills, setSkillHashes } from "./state.js";
export const LEGACY_RETIRED_SKILLS = [
    "exodus-creative",
    "exodus-foundation",
    "exodus-idea",
    "exodus-swipe",
    "exodus-template",
    "segment-grid",
    "ugc-preproduction",
    "ugc-swipe",
    "ugc-template",
    "ugc-write",
];
export function stampTree(dir, channel) {
    if (channel !== "beta")
        return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            stampTree(p, channel);
            continue;
        }
        if (!entry.isFile())
            continue;
        const raw = fs.readFileSync(p, "utf8");
        const stamped = stampChannel(raw, channel);
        if (stamped !== raw)
            fs.writeFileSync(p, stamped);
    }
}
export const CLAUDE_SKILLS = ".claude/skills";
export const AGENTS_SKILLS = ".agents/skills";
export const GROK_SKILLS = ".grok/skills";
function backupTag(folder) {
    return folder === CLAUDE_SKILLS ? "skills" : `${folder.split("/")[0].replace(/^\./, "")}-skills`;
}
export function writeSkillsWithReport(root, srcOverride, channel = getChannel(), options = {}) {
    const src = skillsDir(srcOverride);
    const statePath = path.join(root, ".exodus", "state.json");
    const allowLegacyPrune = options.allowLegacyPrune ?? fs.existsSync(statePath);
    const previousManaged = getManagedSkills(root);
    const previousHashes = getSkillHashes(root);
    const now = options.now ?? new Date();
    const stamp = now.toISOString().replace(/[:.]/g, "-");
    const claudeDir = path.join(root, ".claude");
    const dest = path.join(claudeDir, "skills");
    const realRoot = fs.realpathSync(root);
    for (const checkPath of [claudeDir, dest]) {
        const st = lstatOrNull(checkPath);
        if (!st)
            continue;
        if (st.isSymbolicLink()) {
            let resolved;
            try {
                resolved = fs.realpathSync(checkPath);
            }
            catch {
                throw new Error(`Refusing to follow dangling symlink at ${checkPath}`);
            }
            if (!isInsideDir(realRoot, resolved)) {
                throw new Error(`Refusing to write or prune skills outside the workspace root (${resolved})`);
            }
        }
    }
    fs.mkdirSync(dest, { recursive: true });
    const { realTarget: realDest } = assertPathWithinRoot(root, dest, ".claude/skills");
    const copySkill = options.copySkill ??
        ((from, to) => {
            fs.cpSync(from, to, { recursive: true });
        });
    const moveSkill = options.moveSkill ??
        ((from, to) => {
            fs.renameSync(from, to);
        });
    const bundled = fs
        .readdirSync(src, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && isSafeSkillName(entry.name))
        .map((entry) => entry.name);
    const stampText = channel === "beta" ? (text) => stampChannel(text, channel) : undefined;
    const expected = new Map(bundled.map((name) => [name, hashSkillDir(path.join(src, name), stampText)]));
    const hashes = {};
    const skippedLinks = [];
    const backups = [];
    const leftAlone = [];
    const writeOne = (folder, folderDir, name, shared) => {
        const target = path.join(folderDir, name);
        if (path.dirname(target) !== folderDir)
            return false;
        const key = `${folder}/${name}`;
        const stat = lstatOrNull(target);
        if (stat?.isSymbolicLink()) {
            if (shared)
                leftAlone.push({ name, folder, reason: "other" });
            else
                skippedLinks.push(name);
            return false;
        }
        if (stat && !stat.isDirectory() && shared) {
            leftAlone.push({ name, folder, reason: "other" });
            return false;
        }
        if (stat?.isDirectory()) {
            const onDisk = hashSkillDir(target);
            const recorded = previousHashes[key];
            const ours = onDisk === expected.get(name) || onDisk === recorded || SHIPPED_SKILL_SHA256.has(onDisk);
            if (!ours) {
                if (shared && recorded === undefined) {
                    leftAlone.push({ name, folder, reason: "other" });
                    return false;
                }
                const dir = backupsDir(root, realRoot, backupTag(folder));
                if (!dir) {
                    leftAlone.push({ name, folder, reason: "no-backup" });
                    if (recorded !== undefined)
                        hashes[key] = recorded;
                    return false;
                }
                const backupPath = uniqueBackupPath(dir, name, stamp, ".");
                fs.cpSync(target, backupPath, { recursive: true });
                backups.push({ name, folder, backupPath: path.relative(root, backupPath).split(path.sep).join("/") });
            }
        }
        const staging = path.join(folderDir, `.${name}.exodus-new`);
        fs.rmSync(staging, { recursive: true, force: true });
        copySkill(path.join(src, name), staging);
        stampTree(staging, channel);
        fs.rmSync(target, { recursive: true, force: true });
        fs.renameSync(staging, target);
        hashes[key] = hashSkillDir(target);
        return true;
    };
    const written = bundled.filter((name) => writeOne(CLAUDE_SKILLS, dest, name, false)).sort();
    skippedLinks.sort();
    if (written.length === 0) {
        return {
            written: [],
            pruned: [],
            retiredMoves: [],
            skippedLinks,
            notMoved: [],
            folders: [],
            skippedFolders: [],
            backups,
            leftAlone,
            retiredOtherMoves: [],
        };
    }
    const folders = [CLAUDE_SKILLS];
    const skippedFolders = [];
    for (const folder of options.extraFolders ?? [AGENTS_SKILLS]) {
        const folderDir = sharedFolder(root, realRoot, folder);
        if (!folderDir) {
            skippedFolders.push(folder);
            continue;
        }
        folders.push(folder);
        for (const name of bundled)
            writeOne(folder, folderDir, name, true);
    }
    const bundledSet = new Set(written);
    const rawCandidates = previousManaged ?? (allowLegacyPrune ? LEGACY_RETIRED_SKILLS : []);
    const eligibleCandidates = [];
    for (const candidate of rawCandidates) {
        if (bundledSet.has(candidate))
            continue;
        if (!safeExistingDir(dest, realDest, candidate))
            continue;
        if (!eligibleCandidates.includes(candidate))
            eligibleCandidates.push(candidate);
    }
    eligibleCandidates.sort();
    const pruned = [];
    const retiredMoves = [];
    const notMoved = [];
    const retiredDir = eligibleCandidates.length > 0 ? retiredSkillsDir(root, realRoot) : null;
    if (eligibleCandidates.length > 0 && !retiredDir)
        notMoved.push(...eligibleCandidates);
    const dateStamp = now.toISOString().slice(0, 10);
    if (retiredDir) {
        for (const candidate of eligibleCandidates) {
            const target = path.join(dest, candidate);
            const backupPath = uniqueBackupPath(retiredDir, candidate, dateStamp);
            try {
                moveSkill(target, backupPath);
            }
            catch {
                notMoved.push(candidate);
                continue;
            }
            pruned.push(candidate);
            retiredMoves.push({ name: candidate, backupPath });
        }
    }
    const retiredOtherMoves = [];
    for (const folder of folders.slice(1)) {
        const folderDir = path.join(root, folder);
        const realFolder = fs.realpathSync(folderDir);
        for (const [key, hash] of Object.entries(previousHashes)) {
            if (!key.startsWith(`${folder}/`))
                continue;
            const name = key.slice(folder.length + 1);
            if (bundledSet.has(name) || !safeExistingDir(folderDir, realFolder, name))
                continue;
            const dir = retiredSkillsDir(root, realRoot);
            const backupPath = dir ? uniqueBackupPath(dir, `${backupTag(folder)}-${name}`, dateStamp) : null;
            try {
                if (!backupPath)
                    throw new Error("no retired-skills folder");
                moveSkill(path.join(folderDir, name), backupPath);
                retiredOtherMoves.push({ name: key, backupPath });
            }
            catch {
                hashes[key] = hash;
            }
        }
    }
    for (const [key, hash] of Object.entries(previousHashes)) {
        if (!(key in hashes) && !folders.some((f) => key.startsWith(`${f}/`)))
            hashes[key] = hash;
    }
    setManagedSkills([...written, ...notMoved], root);
    setSkillHashes(hashes, root);
    return {
        written,
        pruned,
        retiredMoves,
        skippedLinks,
        notMoved,
        folders,
        skippedFolders,
        backups,
        leftAlone,
        retiredOtherMoves,
    };
}
export function writeSkills(root, srcOverride, channel = getChannel()) {
    return writeSkillsWithReport(root, srcOverride, channel).written;
}
