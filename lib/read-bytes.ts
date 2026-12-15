import path from "node:path";
import fs from "node:fs";

export function readBytes(fd: number, size: number) {
  const bytes = Buffer.alloc(size);
  for (let read = 0, got = 1; read < size; read += got) {
    got = fs.readSync(fd, bytes, read, size - read, read);
    if (!got) throw Error("Could not read the file.");
  }
  return bytes;
}

// Inspect each existing component before creating folders or opening the file.
export function checkFolders(dir: string) {
  const root = path.parse(dir).root;
  let current = root || process.cwd();
  for (const part of dir.slice(root.length).split(/[\\/]/)) {
    if (!part || part === ".") continue;
    current = path.join(current, part);
    const stat = fs.lstatSync(current, { throwIfNoEntry: false });
    if (!stat || stat.isDirectory()) continue;
    // macOS exposes temporary folders through these system aliases.
    if (process.platform === "darwin" && ["/var", "/tmp"].includes(current) &&
        fs.realpathSync(current) === "/private" + current) continue;
    throw Error();
  }
}
