import fs from "node:fs";
import path from "node:path";
export function isSafeSkillName(name) {
    return (name.length > 0 &&
        name !== "." &&
        name !== ".." &&
        !name.includes("/") &&
        !name.includes("\\") &&
        !name.includes("\0"));
}
export function isInsideDir(parentReal, childReal) {
    return childReal.startsWith(parentReal + path.sep);
}
export function assertPathWithinRoot(root, targetPath, label) {
    const realRoot = fs.realpathSync(root);
    const realTarget = fs.realpathSync(targetPath);
    if (!isInsideDir(realRoot, realTarget)) {
        throw new Error(`Refusing to modify ${label} outside the workspace root (${realTarget})`);
    }
    return { realRoot, realTarget };
}
export function retiredSkillsDir(root, realRoot) {
    const exodusDir = path.join(root, ".exodus");
    const retiredDir = path.join(exodusDir, "retired-skills");
    for (const dir of [exodusDir, retiredDir]) {
        let stat = null;
        try {
            stat = fs.lstatSync(dir);
        }
        catch {
            stat = null;
        }
        if (!stat) {
            fs.mkdirSync(dir);
            continue;
        }
        if (stat.isSymbolicLink() || !stat.isDirectory())
            return null;
    }
    return isInsideDir(realRoot, fs.realpathSync(retiredDir)) ? retiredDir : null;
}
export function uniqueBackupPath(retiredDir, skillName, dateStamp, sep = "-") {
    const base = path.join(retiredDir, `${skillName}${sep}${dateStamp}`);
    if (!fs.existsSync(base))
        return base;
    for (let i = 2;; i++) {
        const candidate = `${base}-${i}`;
        if (!fs.existsSync(candidate))
            return candidate;
    }
}
export function safeExistingDir(dest, realDest, name) {
    if (!isSafeSkillName(name))
        return false;
    const target = path.join(dest, name);
    if (path.dirname(target) !== dest)
        return false;
    let stat;
    try {
        stat = fs.lstatSync(target);
    }
    catch {
        return false;
    }
    if (stat.isSymbolicLink() || !stat.isDirectory())
        return false;
    try {
        return isInsideDir(realDest, fs.realpathSync(target));
    }
    catch {
        return false;
    }
}
function tryMkdir(dir) {
    try {
        fs.mkdirSync(dir);
        return true;
    }
    catch {
        return false;
    }
}
export function lstatOrNull(p) {
    try {
        return fs.lstatSync(p);
    }
    catch {
        return null;
    }
}
export function sharedFolder(root, realRoot, folder) {
    let dir = root;
    for (const part of folder.split("/")) {
        dir = path.join(dir, part);
        const stat = lstatOrNull(dir);
        if (!stat) {
            if (!tryMkdir(dir))
                return null;
            continue;
        }
        if (stat.isSymbolicLink()) {
            try {
                if (!isInsideDir(realRoot, fs.realpathSync(dir)) || !fs.statSync(dir).isDirectory())
                    return null;
            }
            catch {
                return null;
            }
            continue;
        }
        if (!stat.isDirectory())
            return null;
    }
    return dir;
}
export function realDir(root, realRoot, parts) {
    let dir = root;
    for (const part of parts) {
        dir = path.join(dir, part);
        const stat = lstatOrNull(dir);
        if (!stat) {
            if (!tryMkdir(dir))
                return null;
            continue;
        }
        if (stat.isSymbolicLink() || !stat.isDirectory())
            return null;
    }
    return isInsideDir(realRoot, fs.realpathSync(dir)) ? dir : null;
}
export function backupsDir(root, realRoot, sub) {
    return realDir(root, realRoot, [".exodus", "backups", ...(sub ? [sub] : [])]);
}
