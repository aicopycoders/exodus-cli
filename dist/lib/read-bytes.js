import path from "node:path";
import fs from "node:fs";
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
