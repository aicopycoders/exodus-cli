import path from "node:path";
import fs from "node:fs";

// A single letter can be a Windows drive, even in C:photo.png.
const networkOrDevice = /^(?:(?:[a-z]:)?[\\/]{2}|[\\/](?:\?\?|Device|GLOBAL\?\?)[\\/])/i;
const scheme = /^[a-z][a-z0-9+.-]+:[\\/]/i;

function pathSpelling(file: string): string {
  // URL parsers ignore embedded tabs and line breaks in schemes.
  return file.replace(/[\t\r\n]/g, "").replace(/^[\s\p{Cc}]+/u, "");
}

// Check the original spelling before resolving paths or inspecting parent folders.
// A name like notes:v2.txt is a local file; a scheme followed by a slash is a link.
export function isLocalPath(file: string): boolean {
  const value = pathSpelling(file);
  return !networkOrDevice.test(value) && !scheme.test(value);
}

// For flags that also accept prose, only a clear single-line path warrants an error.
// File access always requires isLocalPath, even when a value can pass through as text.
export function isRemotePath(input: string): boolean {
  if (/[\r\n\u2028\u2029]/.test(input.trim())) return false;
  const value = pathSpelling(input);
  return !/^https?:\/\//i.test(value) && !isLocalPath(value);
}

// Let callers with an existing read-error handler keep their normal error and exit code.
export function requireLocalPath(file: string): string {
  if (!isLocalPath(file)) throw Error("Choose a path on this computer.");
  return file;
}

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
