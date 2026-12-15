import path from "node:path";
import fs from "node:fs";
const networkOrDevice = /^(?:(?:[a-z]:)?[\\/]{2}|[\\/](?:\?\?|Device|GLOBAL\?\?)[\\/])/i;
const scheme = /^[a-z][a-z0-9+.-]+:[\\/]/i;
function pathSpelling(file) {
    return file.replace(/[\t\r\n]/g, "").replace(/^[\s\p{Cc}]+/u, "");
}
export function isLocalPath(file) {
    const value = pathSpelling(file);
    return !networkOrDevice.test(value) && !scheme.test(value);
}
export function isRemotePath(input) {
    if (/[\r\n\u2028\u2029]/.test(input.trim()))
        return false;
    const value = pathSpelling(input);
    return !/^https?:\/\//i.test(value) && !isLocalPath(value);
}
export function requireLocalPath(file) {
    if (!isLocalPath(file))
        throw Error("Choose a path on this computer.");
    return file;
}
export function readBytes(fd, size) {
    const bytes = Buffer.alloc(size);
    for (let read = 0, got = 1; read < size; read += got) {
        got = fs.readSync(fd, bytes, read, size - read, read);
        if (!got)
            throw Error("Could not read the file.");
    }
    return bytes;
}
export function checkFolders(dir) {
    const root = path.parse(dir).root;
    let current = root || process.cwd();
    for (const part of dir.slice(root.length).split(/[\\/]/)) {
        if (!part || part === ".")
            continue;
        current = path.join(current, part);
        const stat = fs.lstatSync(current, { throwIfNoEntry: false });
        if (!stat || stat.isDirectory())
            continue;
        if (process.platform === "darwin" && ["/var", "/tmp"].includes(current) &&
            fs.realpathSync(current) === "/private" + current)
            continue;
        throw Error();
    }
}
