const MiB = 1024 * 1024;
export const UPLOAD_LIMITS = {
  archiveBytes: 25 * MiB, totalBytes: 25 * MiB, fileBytes: 16 * MiB, htmlBytes: 2 * MiB,
  fileCount: 512, pathLength: 240, compressionRatio: 200,
  // The draft's package readers (including Prep) allow 128 entries, including the entry HTML.
  assets: 127, previewCssBytes: 2 * MiB,
} as const;

export function uploadFileType(format: "html" | "zip" | "folder") {
  return format === "html" ? { filename: "upload.html", contentType: "text/html; charset=utf-8" }
    : { filename: "upload.zip", contentType: "application/zip" };
}

export const UPLOAD_WORDS = {
  malformed: "Invalid ZIP. Choose a standard, unencrypted ZIP archive.",
  uploadSize: `Choose a nonempty HTML file (up to ${UPLOAD_LIMITS.htmlBytes / MiB} MiB) or ZIP (up to ${UPLOAD_LIMITS.archiveBytes / MiB} MiB).`,
  noHtml: "The package does not contain an HTML page.",
  missingPage: "The selected HTML page is not in the package.",
  choosePage: "Choose which HTML page to open.",
  htmlSize: `The entry HTML must be nonempty and at most ${UPLOAD_LIMITS.htmlBytes / MiB} MiB.`,
  archiveSize: `The ZIP is bigger than ${UPLOAD_LIMITS.archiveBytes / MiB} MiB.`,
  entryCount: `A ZIP can contain at most ${UPLOAD_LIMITS.fileCount} entries.`,
  conflictingNames: "Conflicting names in a ZIP entry.",
  entryEncoding: "ZIP entry names must be valid UTF-8.",
  specialFiles: "ZIP links and special files are not allowed.",
  overlap: "ZIP entries overlap.",
  assetCount: `Upload up to ${UPLOAD_LIMITS.assets} assets plus one HTML page.`,
  unpackedSize: `This package unpacks to more than ${UPLOAD_LIMITS.totalBytes / MiB} MiB.`,
  cssSize: `This draft can preview up to ${UPLOAD_LIMITS.previewCssBytes / MiB} MiB of CSS per package.`,
  emptyHtml: "The entry HTML is empty.",
  htmlEncoding: "The entry HTML must be valid UTF-8.",
} as const;

/** Diagnostics that include a filename must be translated before being shown by a job view. */
export const UPLOAD_PATH_DIAGNOSTIC = {
  unsafe: "Unsafe package path: ",
  duplicate: "Duplicate package path: ",
  fileAndFolder: "A ZIP file is also used as a folder: ",
  contents: "Invalid or oversized ZIP contents: ",
  checksum: "ZIP length or checksum mismatch: ",
  expansion: "ZIP expansion limit exceeded: ",
} as const;

export class LanderUploadError extends Error {}

const uploadMessages: Record<string, string> = {
  [UPLOAD_WORDS.malformed]: "This ZIP couldn’t be opened. Create a new ZIP without a password and try again.",
  [UPLOAD_WORDS.uploadSize]: "Choose an HTML file up to 2 MB or a ZIP up to 25 MB. The file can’t be empty.",
  [UPLOAD_WORDS.noHtml]: "No HTML page was found. Include an .html or .htm file and try again.",
  [UPLOAD_WORDS.missingPage]: "That HTML page is missing. Choose a page from the files you uploaded.",
  [UPLOAD_WORDS.htmlSize]: "Choose an HTML page that isn’t empty and is 2 MB or smaller.",
  [UPLOAD_WORDS.archiveSize]: "This ZIP is too large. Reduce it to 25 MB or less and try again.",
  [UPLOAD_WORDS.entryCount]: "The ZIP contains too many files and folders. Remove unused ones and try again.",
  [UPLOAD_WORDS.conflictingNames]: "Some names in this ZIP don’t match. Create a new ZIP from the original files.",
  [UPLOAD_WORDS.entryEncoding]: "Some file names can’t be read. Rename those files and create a new ZIP.",
  [UPLOAD_WORDS.specialFiles]: "Use copies of the original files, not shortcuts or links, then create a new ZIP.",
  [UPLOAD_WORDS.overlap]: "This ZIP could not be unpacked. Create a new ZIP and try again.",
  [UPLOAD_WORDS.assetCount]: "Choose up to 128 files in total, including the HTML page.",
  [UPLOAD_WORDS.unpackedSize]: "The files are over 25 MB when unzipped. Remove unused files and try again.",
  [UPLOAD_WORDS.cssSize]: "The stylesheets are too large to preview. Reduce their combined size to 2 MB or less.",
  [UPLOAD_WORDS.emptyHtml]: "This HTML file is empty. Choose one that contains your page.",
  [UPLOAD_WORDS.htmlEncoding]: "Save the HTML file as UTF-8 text and choose it again.",
};
const badName = "Rename files and folders using short, simple names, then try again.";
const duplicateName = "Two files or folders share the same name. Rename one and try again.";
const unpack = "This ZIP could not be unpacked. Create a new ZIP and try again.";
const expansion = "The ZIP unpacks to too much data. Remove large files and try again.";
const memberMessages = new Set([...Object.values(uploadMessages), UPLOAD_WORDS.choosePage, badName, duplicateName, unpack, expansion]);

/** The same advice before upload and after inspection, without names or paths from the archive. */
export function uploadFailureWords(message: string): string | undefined {
  if (memberMessages.has(message)) return message;
  const { unsafe, duplicate, fileAndFolder, contents, checksum, expansion: tooLarge } = UPLOAD_PATH_DIAGNOSTIC;
  if (message.startsWith(unsafe)) return badName;
  if (message.startsWith(duplicate) || message.startsWith(fileAndFolder)) return duplicateName;
  if (message.startsWith(contents) || message.startsWith(checksum)) return unpack;
  if (message.startsWith(tooLarge)) return expansion;
  return Object.hasOwn(uploadMessages, message) ? uploadMessages[message] : undefined;
}

export function uploadPath(raw: string) {
  const path = raw.normalize("NFC");
  if (!path || path.length > UPLOAD_LIMITS.pathLength || /[\\\x00-\x1f\x7f?#:%]/.test(path) ||
      path.split("/").some(part => !part || part !== part.trim() || part === "." || part === "..")) {
    throw new LanderUploadError(`${UPLOAD_PATH_DIAGNOSTIC.unsafe}${raw.slice(0, 120)}`);
  }
  return path;
}

export type UploadPageChoice = { path: string; size: number };

export function uploadPageChoices(files: readonly UploadPageChoice[]) {
  const candidates = files.filter(({ path }) => /\.html?$/i.test(path) && !path.toLowerCase().startsWith("__macosx/"));
  if (!candidates.length) throw new LanderUploadError(UPLOAD_WORDS.noHtml);
  return candidates.sort((a, b) => a.path.localeCompare(b.path));
}

/** Swipes keep the same archive checks, but accept a larger page than an import. */
export type UploadPageLimit = { bytes: number; words: string };
const importPageLimit: UploadPageLimit = { bytes: UPLOAD_LIMITS.htmlBytes, words: UPLOAD_WORDS.htmlSize };

export function selectUploadPage(candidates: readonly UploadPageChoice[], requested?: string, limit = importPageLimit) {
  const path = requested ? uploadPath(requested) : candidates.length === 1 ? candidates[0].path : null;
  const page = candidates.find(candidate => candidate.path === path);
  if (!page) throw new LanderUploadError(requested ? UPLOAD_WORDS.missingPage : UPLOAD_WORDS.choosePage);
  if (!page.size || page.size > limit.bytes) throw new LanderUploadError(limit.words);
  return page.path;
}

// ZIP CRC-32. Browsers and Node 20 lack zlib.crc32.
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  return n;
});
/** Pass the previous result to continue over the next chunk. */
export function crc32(bytes: Uint8Array, previous = 0) {
  let crc = ~previous;
  for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[i]!) & 0xff]!;
  return ~crc >>> 0;
}

export type ZipEntry = { path: string; start: number; compressed: number; size: number; crc: number; method: 0 | 8; directory: boolean };

/** Inspect the original directory and local headers, before any decoder can rewrite names or collapse entries. */
export function inspectUploadZip(bytes: Uint8Array) {
  if (bytes.length > UPLOAD_LIMITS.archiveBytes) throw new LanderUploadError(UPLOAD_WORDS.archiveSize);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const { malformed } = UPLOAD_WORDS;
  const uint16 = (at: number) => view.getUint16(at, true);
  const uint32 = (at: number) => view.getUint32(at, true);
  const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  let end = bytes.length - 22;
  const firstEnd = Math.max(0, bytes.length - 65557);
  while (end >= firstEnd && (uint32(end) !== 0x06054b50 || end + 22 + uint16(end + 20) !== bytes.length)) end--;
  if (end < firstEnd) throw new LanderUploadError(malformed);
  const count = uint16(end + 10), central = uint32(end + 16);
  if (count > UPLOAD_LIMITS.fileCount) throw new LanderUploadError(UPLOAD_WORDS.entryCount);
  if (uint16(end + 4) || uint16(end + 6) || count !== uint16(end + 8) || central + uint32(end + 12) !== end) {
    throw new LanderUploadError(malformed);
  }

  function readName(start: number, length: number, extraEnd: number): string {
    try {
      const raw = utf8.decode(bytes.subarray(start, start + length));
      for (let extra = start + length; extra < extraEnd;) {
        if (extra + 4 > extraEnd) throw new LanderUploadError(malformed);
        const fieldEnd = extra + 4 + uint16(extra + 2);
        if (fieldEnd > extraEnd) throw new LanderUploadError(malformed);
        // Do not permit a supplementary name to identify a different path for another ZIP reader.
        if (uint16(extra) === 0x7075 && (fieldEnd < extra + 9 || utf8.decode(bytes.subarray(extra + 9, fieldEnd)) !== raw)) {
          throw new LanderUploadError(UPLOAD_WORDS.conflictingNames);
        }
        extra = fieldEnd;
      }
      return raw;
    } catch (error) {
      if (error instanceof LanderUploadError) throw error;
      throw new LanderUploadError(UPLOAD_WORDS.entryEncoding);
    }
  }

  const entries: ZipEntry[] = [], ranges: Array<{ start: number; end: number }> = [];
  const paths = new Map<string, boolean>();
  let cursor = central, total = 0, files = 0, cssBytes = 0;
  for (let i = 0; i < count; i++) {
    if (cursor + 46 > end || uint32(cursor) !== 0x02014b50) throw new LanderUploadError(malformed);
    const flags = uint16(cursor + 8), method = uint16(cursor + 10), crc = uint32(cursor + 16);
    const compressed = uint32(cursor + 20), size = uint32(cursor + 24), nameLength = uint16(cursor + 28);
    const extraEnd = cursor + 46 + nameLength + uint16(cursor + 30), next = extraEnd + uint16(cursor + 32);
    if (next > end || uint16(cursor + 34) || flags & ~0x080e || (method !== 0 && method !== 8)) throw new LanderUploadError(malformed);
    const raw = readName(cursor + 46, nameLength, extraEnd);
    const attrs = uint32(cursor + 38), mode = attrs >>> 28;
    if (mode !== 0 && mode !== 4 && mode !== 8) throw new LanderUploadError(UPLOAD_WORDS.specialFiles);
    const directory = raw.endsWith("/");
    const path = uploadPath(directory ? raw.slice(0, -1) : raw);
    if ((directory && (size || mode === 8)) || (!directory && (mode === 4 || (attrs & 0x10)))) throw new LanderUploadError(malformed);
    const key = path.toLowerCase();
    if (paths.has(key)) throw new LanderUploadError(`${UPLOAD_PATH_DIAGNOSTIC.duplicate}${path}`);
    paths.set(key, directory);
    total += size;
    if (total > UPLOAD_LIMITS.totalBytes) {
      throw new LanderUploadError(UPLOAD_WORDS.unpackedSize);
    }
    if (size > UPLOAD_LIMITS.fileBytes || size > Math.max(1024, compressed) * UPLOAD_LIMITS.compressionRatio ||
        (method === 0 && size !== compressed)) {
      throw new LanderUploadError(`${UPLOAD_PATH_DIAGNOSTIC.expansion}${path}`);
    }
    if (!directory) {
      files++;
      if (/\.css$/i.test(path)) cssBytes += size;
    }

    const local = uint32(cursor + 42);
    if (local + 30 > central || uint32(local) !== 0x04034b50 || uint16(local + 6) !== flags || uint16(local + 8) !== method) {
      throw new LanderUploadError(malformed);
    }
    const localNameLength = uint16(local + 26), start = local + 30 + localNameLength + uint16(local + 28);
    let recordEnd = start + compressed;
    if (recordEnd > central || readName(local + 30, localNameLength, start) !== raw) throw new LanderUploadError(malformed);
    if (flags & 8) {
      // The optional signature can also be a legitimate CRC; try both descriptor layouts.
      const matches = (at: number) => at + 12 <= central && uint32(at) === crc && uint32(at + 4) === compressed && uint32(at + 8) === size;
      if (recordEnd + 4 <= central && uint32(recordEnd) === 0x08074b50 && matches(recordEnd + 4)) recordEnd += 16;
      else if (matches(recordEnd)) recordEnd += 12;
      else throw new LanderUploadError(malformed);
    } else if (uint32(local + 14) !== crc || uint32(local + 18) !== compressed || uint32(local + 22) !== size) {
      throw new LanderUploadError(malformed);
    }
    ranges.push({ start: local, end: recordEnd });
    entries.push({ path, start, compressed, size, crc, method, directory });
    cursor = next;
  }
  if (cursor !== end) throw new LanderUploadError(malformed);
  let previousEnd = 0;
  for (const range of ranges.sort((a, b) => a.start - b.start)) {
    if (range.start < previousEnd) throw new LanderUploadError(UPLOAD_WORDS.overlap);
    previousEnd = range.end;
  }
  for (const path of paths.keys()) {
    for (let slash = path.indexOf("/"); slash !== -1; slash = path.indexOf("/", slash + 1)) {
      if (paths.get(path.slice(0, slash)) === false) throw new LanderUploadError(`${UPLOAD_PATH_DIAGNOSTIC.fileAndFolder}${path}`);
    }
  }
  if (files > UPLOAD_LIMITS.assets + 1) throw new LanderUploadError(UPLOAD_WORDS.assetCount);
  if (cssBytes > UPLOAD_LIMITS.previewCssBytes) throw new LanderUploadError(UPLOAD_WORDS.cssSize);
  return entries;
}
