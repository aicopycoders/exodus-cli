import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findExodusRoot } from "./cli-log.js";
import { isLocalPath, readBytes } from "./read-bytes.js";
import { hasPrivateText } from "./redact-links.js";
function placeOf(rules) {
    if (rules.root)
        return { root: rules.root, name: rules.rootName ?? "your Exodus folder" };
    const found = findExodusRoot();
    return found ? { root: found, name: "your Exodus folder" } : { root: process.cwd(), name: "the current folder" };
}
export const tempFolders = {
    list: () => [os.tmpdir(), ...(process.platform === "win32" ? [] : ["/tmp"])],
};
function tooBroad(real) {
    let home = path.resolve(os.homedir());
    try {
        home = fs.realpathSync.native(home);
    }
    catch {
    }
    return real === path.parse(real).root || real === home || below(real, home) !== null;
}
function tempRoots() {
    const roots = [];
    for (const folder of tempFolders.list()) {
        try {
            const real = fs.realpathSync.native(folder);
            if (!tooBroad(real) && !roots.includes(real))
                roots.push(real);
        }
        catch {
        }
    }
    return roots;
}
export class MemberFileError extends Error {
    reason;
    constructor(reason, message) {
        super(message);
        this.reason = reason;
    }
}
const DEFAULT_LIMIT = 10 * 1024 * 1024;
const KEY_FILE_NAME = /\.(?:pem|key|p12|pfx)$|^id_(?:rsa|dsa|ecdsa|ed25519)|^credentials|^service-account.*\.json$/i;
const SETTING_LINE = /^(?:export\s+)?[A-Z][A-Z0-9_]*\s*=\s*(?:"[^"]*"|'[^']*'|\S+)$/;
const DEVICE_NAME = /^(?:con|prn|aux|nul|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3]|conin\$|conout\$)\s*(?:\..*)?$/i;
const KEY_BLOCK = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY/;
export const packageFileRules = (folder) => ({ root: folder, rootName: "the package folder", limit: 2 ** 31 - 1 });
function sentence(reason, rules, text) {
    const { root, name: folder } = placeOf(rules);
    switch (reason) {
        case "missing":
            return "File not found.";
        case "outside":
            return `That file is not in ${folder}: copy it into ${root} and pass the copy.`;
        case "broad":
            return "Files are never read from your whole home folder or a whole disk: put the file in a folder of its own, such as your Exodus folder (where you ran `exodus init`), and run from there.";
        case "private":
            return `Hidden files and key files are never read: use an ordinary file inside ${folder}.`;
        case "content":
            return "That file holds a key, a private link or NAME=value settings, so it was not read: put only the text to send in a new file.";
        default:
            return `Use a regular ${text ? "UTF-8 text " : ""}file on this computer, not a link, up to ${(rules.limit ?? DEFAULT_LIMIT).toLocaleString("en-US")} bytes.`;
    }
}
function below(folder, file) {
    const rel = path.relative(folder, file);
    const up = rel === ".." || rel.startsWith(`..${path.sep}`);
    return rel !== "" && !up && !path.isAbsolute(rel) ? rel : null;
}
function locate(file, rules, text) {
    const refuse = (reason) => new MemberFileError(reason, sentence(reason, rules, text));
    if (!file.trim() || !isLocalPath(file))
        throw refuse("unreadable");
    const typed = path.resolve(file);
    if (process.platform === "win32" && typed.split(/[\\/]/).some((part) => DEVICE_NAME.test(part.replace(/[. ]+$/, "")))) {
        throw refuse("unreadable");
    }
    let real, roots, stat, broad;
    try {
        if (fs.lstatSync(file).isSymbolicLink() || fs.lstatSync(typed).isSymbolicLink())
            throw refuse("unreadable");
        real = fs.realpathSync.native(typed);
        const own = fs.realpathSync.native(placeOf(rules).root);
        broad = tooBroad(own);
        roots = [...(broad ? [] : [own]), ...(rules.root ? [] : tempRoots())];
        for (let dir = path.dirname(typed); dir !== path.dirname(dir); dir = path.dirname(dir)) {
            if (!fs.lstatSync(dir).isSymbolicLink())
                continue;
            const parent = fs.realpathSync.native(path.dirname(dir));
            if (roots.some((root) => parent === root || below(root, parent)))
                throw refuse("unreadable");
        }
        stat = fs.lstatSync(real);
    }
    catch (error) {
        if (error instanceof MemberFileError)
            throw error;
        throw refuse(error.code === "ENOENT" ? "missing" : "unreadable");
    }
    const parts = roots.map((root) => below(root, real)).find((rel) => rel)?.split(path.sep);
    if (!parts)
        throw refuse(broad ? "broad" : "outside");
    const name = parts[parts.length - 1].replace(/[. ]+$/, "");
    if (parts.some((part) => part.startsWith(".")) || KEY_FILE_NAME.test(name))
        throw refuse("private");
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > (rules.limit ?? DEFAULT_LIMIT))
        throw refuse("unreadable");
    return { real, stat };
}
function read(file, rules, text) {
    const { real, stat } = locate(file, rules, text);
    try {
        const fd = fs.openSync(real, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
        try {
            const current = fs.fstatSync(fd);
            if (!current.isFile() || current.nlink !== 1 || current.dev !== stat.dev || current.ino !== stat.ino ||
                current.size !== stat.size)
                throw Error();
            const bytes = readBytes(fd, stat.size);
            if (fs.readSync(fd, Buffer.alloc(1), 0, 1, stat.size))
                throw Error();
            if (fs.realpathSync.native(real) !== real)
                throw Error();
            return bytes;
        }
        finally {
            fs.closeSync(fd);
        }
    }
    catch {
        throw new MemberFileError("unreadable", sentence("unreadable", rules, text));
    }
}
function looksLikeSettings(text) {
    const lines = text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));
    const settings = lines.filter((line) => SETTING_LINE.test(line)).length;
    return settings >= 2 && settings * 2 >= lines.length;
}
export function readMemberBytes(file, rules = {}) {
    return read(file, rules, false);
}
export function readMemberText(file, rules = {}) {
    const bytes = read(file, rules, true);
    let text;
    try {
        text = new TextDecoder("utf8", { fatal: true, ignoreBOM: true }).decode(bytes);
    }
    catch {
        throw new MemberFileError("unreadable", sentence("unreadable", rules, true));
    }
    if (text.includes("\0"))
        throw new MemberFileError("unreadable", sentence("unreadable", rules, true));
    if (hasPrivateText(text) || KEY_BLOCK.test(text) || looksLikeSettings(text)) {
        throw new MemberFileError("private", sentence("content", rules, true));
    }
    return text;
}
export function memberTextIfFile(value, rules = {}) {
    try {
        if (!isLocalPath(value) || fs.lstatSync(path.resolve(value)).isDirectory())
            return undefined;
    }
    catch {
        return undefined;
    }
    return readMemberText(value, rules);
}
export function memberFileProblem(file, rules = {}) {
    try {
        locate(file, rules, false);
        return undefined;
    }
    catch (error) {
        return error;
    }
}
export function withFileRefusal(work, onRefused) {
    try {
        return work();
    }
    catch (error) {
        if (error instanceof MemberFileError)
            return onRefused(error.message);
        throw error;
    }
}
