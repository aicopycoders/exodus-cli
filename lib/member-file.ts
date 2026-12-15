// One reader for the local files a command sends for the member. It reads ordinary files inside the member's Exodus
// folder, and inside the system temp folder where the skills save their scratch files. A flag value that happens to
// name a hidden file, a key file or a settings file sends nothing.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findExodusRoot } from "./cli-log.js";
import { isLocalPath, readBytes } from "./read-bytes.js";
import { hasPrivateText } from "./redact-links.js";

export interface MemberFileRules {
  /** The largest file read, in bytes. */
  limit?: number;
  /**
   * The folder the file must sit in. Default: the Exodus folder around the current folder (the nearest one that holds
   * `.exodus/`, which set-up writes), else the current folder. A `.env` further up does not make a folder the member's.
   * With the default, a file in the system temp folder is read too.
   */
  root?: string;
  /** What a refusal calls that folder. */
  rootName?: string;
}

interface Place { root: string; name: string }

function placeOf(rules: MemberFileRules): Place {
  if (rules.root) return { root: rules.root, name: rules.rootName ?? "your Exodus folder" };
  const found = findExodusRoot();
  return found ? { root: found, name: "your Exodus folder" } : { root: process.cwd(), name: "the current folder" };
}

/**
 * The system temp folders. The skills an older folder still holds save scratch files there (`/tmp/genesis-seeds.txt`),
 * so a file there is read under the same rules. A test points `list` at its own folder.
 */
export const tempFolders = {
  list: (): string[] => [os.tmpdir(), ...(process.platform === "win32" ? [] : ["/tmp"])],
};

/** A whole disk, the home folder or a folder that holds it: never a folder files are read from, whatever set it. */
function tooBroad(real: string): boolean {
  let home = path.resolve(os.homedir());
  try {
    home = fs.realpathSync.native(home);
  } catch {
    // No such folder: the typed path still marks it.
  }
  return real === path.parse(real).root || real === home || below(real, home) !== null;
}

/** Those folders by their real path. */
function tempRoots(): string[] {
  const roots: string[] = [];
  for (const folder of tempFolders.list()) {
    try {
      const real = fs.realpathSync.native(folder);
      if (!tooBroad(real) && !roots.includes(real)) roots.push(real);
    } catch {
      // This computer has no such folder.
    }
  }
  return roots;
}

type Reason = "missing" | "unreadable" | "outside" | "broad" | "private";

/** A file input that was not read. `message` is one plain sentence that says what to do instead. */
export class MemberFileError extends Error {
  constructor(readonly reason: Reason, message: string) {
    super(message);
  }
}

const DEFAULT_LIMIT = 10 * 1024 * 1024;
/** File names that hold keys or sign-in details whatever folder they are in. */
const KEY_FILE_NAME = /\.(?:pem|key|p12|pfx)$|^id_(?:rsa|dsa|ecdsa|ed25519)|^credentials|^service-account.*\.json$/i;
/** `NAME=value`, as a settings file writes it. */
const SETTING_LINE = /^(?:export\s+)?[A-Z][A-Z0-9_]*\s*=\s*(?:"[^"]*"|'[^']*'|\S+)$/;
/** Names Windows opens as a device in any folder and with any extension. */
const DEVICE_NAME = /^(?:con|prn|aux|nul|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3]|conin\$|conout\$)\s*(?:\..*)?$/i;
/** The first line of a private key block: a key file whatever its name is. */
const KEY_BLOCK = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY/;

/** Rules for the files a package names: they sit in the package's own folder, at any size Node reads in one piece. */
export const packageFileRules = (folder: string): MemberFileRules =>
  ({ root: folder, rootName: "the package folder", limit: 2 ** 31 - 1 });

function sentence(reason: Reason | "content", rules: MemberFileRules, text: boolean): string {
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

/** The path of `file` below `folder`, or null when it is the folder itself or outside it. */
function below(folder: string, file: string): string | null {
  const rel = path.relative(folder, file);
  const up = rel === ".." || rel.startsWith(`..${path.sep}`);
  return rel !== "" && !up && !path.isAbsolute(rel) ? rel : null;
}

/** Checks the name and the place of `file` without reading it, and answers its real path. */
function locate(file: string, rules: MemberFileRules, text: boolean): { real: string; stat: fs.Stats } {
  const refuse = (reason: Reason) => new MemberFileError(reason, sentence(reason, rules, text));
  if (!file.trim() || !isLocalPath(file)) throw refuse("unreadable");
  const typed = path.resolve(file);
  if (process.platform === "win32" && typed.split(/[\\/]/).some((part) => DEVICE_NAME.test(part.replace(/[. ]+$/, "")))) {
    throw refuse("unreadable");
  }
  let real: string, roots: string[], stat: fs.Stats, broad: boolean;
  try {
    // The first look at the disk uses the path as the member wrote it; `..` after a linked folder can name another file.
    if (fs.lstatSync(file).isSymbolicLink() || fs.lstatSync(typed).isSymbolicLink()) throw refuse("unreadable");
    real = fs.realpathSync.native(typed);
    // The member's folder first, then the temp folders. A caller that names its own folder gets that folder only.
    const own = fs.realpathSync.native(placeOf(rules).root);
    broad = tooBroad(own);
    roots = [...(broad ? [] : [own]), ...(rules.root ? [] : tempRoots())];
    // A linked folder inside one of those folders is refused too, wherever it points.
    for (let dir = path.dirname(typed); dir !== path.dirname(dir); dir = path.dirname(dir)) {
      if (!fs.lstatSync(dir).isSymbolicLink()) continue;
      const parent = fs.realpathSync.native(path.dirname(dir));
      if (roots.some((root) => parent === root || below(root, parent))) throw refuse("unreadable");
    }
    stat = fs.lstatSync(real);
  } catch (error) {
    if (error instanceof MemberFileError) throw error;
    throw refuse((error as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : "unreadable");
  }
  // The real path decides: a path that only passes through a temp folder and ends elsewhere is outside.
  const parts = roots.map((root) => below(root, real)).find((rel) => rel)?.split(path.sep);
  if (!parts) throw refuse(broad ? "broad" : "outside");
  // Some systems open `name.pem.` and `name.pem ` as `name.pem`, so the dots and spaces at the end do not count.
  const name = parts[parts.length - 1].replace(/[. ]+$/, "");
  if (parts.some((part) => part.startsWith(".")) || KEY_FILE_NAME.test(name)) throw refuse("private");
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > (rules.limit ?? DEFAULT_LIMIT)) throw refuse("unreadable");
  return { real, stat };
}

function read(file: string, rules: MemberFileRules, text: boolean): Buffer<ArrayBuffer> {
  const { real, stat } = locate(file, rules, text);
  try {
    const fd = fs.openSync(real, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
      const current = fs.fstatSync(fd);
      if (!current.isFile() || current.nlink !== 1 || current.dev !== stat.dev || current.ino !== stat.ino ||
          current.size !== stat.size) throw Error();
      const bytes = readBytes(fd, stat.size);
      if (fs.readSync(fd, Buffer.alloc(1), 0, 1, stat.size)) throw Error();
      if (fs.realpathSync.native(real) !== real) throw Error();
      return bytes;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    throw new MemberFileError("unreadable", sentence("unreadable", rules, text));
  }
}

/** A settings file is mostly NAME=value lines; notes that quote one such line are not. */
function looksLikeSettings(text: string): boolean {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));
  const settings = lines.filter((line) => SETTING_LINE.test(line)).length;
  return settings >= 2 && settings * 2 >= lines.length;
}

/** The bytes of an ordinary file inside the member's folder. Anything else throws a MemberFileError. */
export function readMemberBytes(file: string, rules: MemberFileRules = {}): Buffer<ArrayBuffer> {
  return read(file, rules, false);
}

/** The text of an ordinary UTF-8 file inside the member's folder that holds no private text. */
export function readMemberText(file: string, rules: MemberFileRules = {}): string {
  const bytes = read(file, rules, true);
  let text: string;
  try {
    text = new TextDecoder("utf8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new MemberFileError("unreadable", sentence("unreadable", rules, true));
  }
  // Text has no zero bytes; a file with them is some other kind of file, or text in another encoding.
  if (text.includes("\0")) throw new MemberFileError("unreadable", sentence("unreadable", rules, true));
  if (hasPrivateText(text) || KEY_BLOCK.test(text) || looksLikeSettings(text)) {
    throw new MemberFileError("private", sentence("content", rules, true));
  }
  return text;
}

/**
 * For a flag that takes text or a file: the file's text when `value` names an existing file, undefined when it names
 * none. A file that may not be read throws, so the value is never sent as a file and never silently as text.
 */
export function memberTextIfFile(value: string, rules: MemberFileRules = {}): string | undefined {
  try {
    if (!isLocalPath(value) || fs.lstatSync(path.resolve(value)).isDirectory()) return undefined;
  } catch {
    return undefined;
  }
  return readMemberText(value, rules);
}

/** Why `file` would not be read, or undefined when it would. Reads nothing. */
export function memberFileProblem(file: string, rules: MemberFileRules = {}): MemberFileError | undefined {
  try {
    locate(file, rules, false);
    return undefined;
  } catch (error) {
    return error as MemberFileError;
  }
}

/** Runs `work`. A refused file input becomes `onRefused(sentence)`; any other error is thrown on. */
export function withFileRefusal<T>(work: () => T, onRefused: (sentence: string) => T): T {
  try {
    return work();
  } catch (error) {
    if (error instanceof MemberFileError) return onRefused(error.message);
    throw error;
  }
}
