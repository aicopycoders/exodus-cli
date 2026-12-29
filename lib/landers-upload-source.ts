import { resolvePackageAssets } from "./landers-upload-assets.ts";
import JSZip from "jszip";
// Turbopack reads the .ts source; the CLI compiler rewrites its extension to .js for Node.
import {
  crc32, inspectUploadZip, LanderUploadError, selectUploadPage, UPLOAD_LIMITS, UPLOAD_PATH_DIAGNOSTIC, UPLOAD_WORDS, uploadPageChoices, uploadPath, type UploadPageChoice, type UploadPageLimit, type ZipEntry,
} from "./landers-upload-archive.ts";

const archiveMaxBytes = UPLOAD_LIMITS.archiveBytes;
const tooBig = (what: string) => new LanderUploadError(`${what} is over ${archiveMaxBytes / 1024 / 1024} MB, the most Landers takes in one upload. Make it smaller and try again.`);

export type FolderFile = { path: string; file: File };
export type UploadSource = { name: string; filename: string; size: number; fileCount: number; pages: UploadPageChoice[] } & (
  { format: "html"; file: File } | { format: "zip"; bytes: ArrayBuffer; entries: ZipEntry[] } | { format: "folder"; entries: FolderFile[] }
);

export async function prepareUploadSource(files: readonly File[], folder: boolean, limit?: UploadPageLimit): Promise<UploadSource> {
  if (folder) return prepareUploadFolder(files.map(file => ({ path: file.webkitRelativePath, file })), limit);
  const first = files[0];
  if (!first || files.length !== 1) throw new LanderUploadError("Choose one HTML file, ZIP, or folder.");
  if (/\.html?$/i.test(first.name)) {
    const pages = uploadPageChoices([{ path: uploadPath(first.name), size: first.size }]);
    selectUploadPage(pages, undefined, limit);
    return { format: "html", file: first, pages, name: first.name.replace(/\.html?$/i, ""),
      filename: first.name, size: first.size, fileCount: 1 };
  }
  if (!/\.zip$/i.test(first.name)) throw new LanderUploadError("Choose an HTML file or ZIP archive.");
  if (first.size > archiveMaxBytes) throw tooBig("The ZIP");
  const bytes = await first.arrayBuffer();
  const entries = inspectUploadZip(new Uint8Array(bytes)).filter(entry => !entry.directory);
  const pages = uploadPageChoices(entries);
  if (pages.length === 1) selectUploadPage(pages, undefined, limit);
  return { format: "zip", bytes, entries, pages, name: first.name.replace(/\.zip$/i, ""),
    filename: first.name, size: first.size, fileCount: entries.length };
}

/** The folder limits, checked file by file so a walk can stop at the first one too many. */
export function uploadFolderLimits() {
  const utf8 = new TextEncoder();
  let files = 0, packaged = 22, cssBytes = 0;
  return (path: string, size: number) => {
    if (++files > UPLOAD_LIMITS.assets + 1) throw new LanderUploadError(UPLOAD_WORDS.assetCount);
    const length = utf8.encode(path).length;
    // STORE ZIP: 30 byte local + 46 byte central header, both with the name and JSZip's Unicode extra field.
    packaged += size + 76 + 2 * (length + (length === path.length ? 0 : 9 + length));
    if (packaged > archiveMaxBytes) throw tooBig("The folder");
    if (/\.css$/i.test(path) && (cssBytes += size) > UPLOAD_LIMITS.previewCssBytes) throw new LanderUploadError(UPLOAD_WORDS.cssSize);
  };
}

export function prepareUploadFolder(files: readonly FolderFile[], limit?: UploadPageLimit): UploadSource {
  if (!files.length) throw new LanderUploadError("Choose a folder that contains an HTML page.");
  const firstPath = files[0].path;
  const slash = firstPath.indexOf("/");
  if (slash < 1) throw new LanderUploadError("Choose a folder, not single files.");
  const root = firstPath.slice(0, slash);
  uploadPath(root);
  const names = new Set<string>();
  let size = 0;
  const entries = files.map(({ path: relativePath, file }) => {
    if (!relativePath.startsWith(`${root}/`)) throw new LanderUploadError("Every file must be inside the chosen folder.");
    const path = uploadPath(relativePath.slice(slash + 1));
    const key = path.toLowerCase();
    if (names.has(key)) throw new LanderUploadError(`${UPLOAD_PATH_DIAGNOSTIC.duplicate}${path}`);
    names.add(key);
    size += file.size;
    return { path, file };
  });
  const pages = uploadPageChoices(entries.map(({ path, file }) => ({ path, size: file.size })));
  if (pages.length === 1) selectUploadPage(pages, undefined, limit);
  return { format: "folder", entries, pages, name: root, filename: root, size, fileCount: entries.length };
}

type FileReader = () => Promise<ArrayBuffer>;

/** Inflate only a requested member, bounded by its checked size even if the ZIP header lies. */
async function readEntry(bytes: ArrayBuffer, entry: ZipEntry) {
  if (entry.size > UPLOAD_LIMITS.fileBytes) throw new LanderUploadError(UPLOAD_WORDS.malformed);
  const input = new Uint8Array(bytes, entry.start, entry.compressed);
  let output: Uint8Array<ArrayBuffer>;
  if (entry.method === 0) output = input.slice();
  else {
    const stream = new Blob([input]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const reader = stream.getReader();
    const chunks: Uint8Array[] = [];
    let offset = 0;
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        if (!chunk.value?.byteLength) continue;
        offset += chunk.value.byteLength;
        if (offset > entry.size || offset > UPLOAD_LIMITS.fileBytes) {
          await reader.cancel().catch(() => undefined);
          throw new LanderUploadError(UPLOAD_WORDS.malformed);
        }
        chunks.push(chunk.value);
      }
    } catch (error) {
      await reader.cancel().catch(() => undefined);
      if (error instanceof LanderUploadError) throw error;
      throw new LanderUploadError(UPLOAD_WORDS.malformed);
    }
    if (offset !== entry.size) throw new LanderUploadError(UPLOAD_WORDS.malformed);
    output = new Uint8Array(offset);
    let pos = 0;
    for (const part of chunks) {
      output.set(part, pos);
      pos += part.byteLength;
    }
  }
  if (output.length !== entry.size || crc32(output) !== entry.crc) throw new LanderUploadError(UPLOAD_WORDS.malformed);
  return output.buffer;
}

function readFolderFile(file: File) {
  if (file.size > UPLOAD_LIMITS.fileBytes) throw new LanderUploadError(`${UPLOAD_PATH_DIAGNOSTIC.expansion}${file.name}`);
  return file.arrayBuffer();
}

export async function checkUpload(source: UploadSource, requested?: string, added: readonly FolderFile[] = []) {
  const entry = selectUploadPage(source.pages, requested);
  const readers = new Map<string, FileReader>();
  if (source.format === 'html') readers.set(entry, () => source.file.arrayBuffer());
  else if (source.format === 'zip') {
    for (const item of source.entries) readers.set(item.path, () => readEntry(source.bytes, item));
  } else {
    for (const item of source.entries) readers.set(item.path, () => readFolderFile(item.file));
  }
  for (const { path, file } of added) readers.set(uploadPath(path), () => readFolderFile(file));
  const format = added.length && source.format === 'html' ? 'folder' : source.format;
  return { ...await checkPackage(entry, format, readers), format };

}

export async function checkPackage(entry: string, format: UploadSource['format'], readers: ReadonlyMap<string, FileReader>) {
  const page = await readers.get(entry)!();
  let html: string;
  try { html = new TextDecoder('utf-8', { fatal: true }).decode(page); }
  catch { throw new LanderUploadError(UPLOAD_WORDS.htmlEncoding); }
  if (!html.trim()) throw new LanderUploadError(UPLOAD_WORDS.emptyHtml);
  const cache = new Map<string, ArrayBuffer>([[entry, page]]);
  let cssSize = 0;
  const plan = await resolvePackageAssets(entry, html, new Set(readers.keys()), async path => {
    const bytes = await readers.get(path)!();
    if ((cssSize += bytes.byteLength) > UPLOAD_LIMITS.previewCssBytes) throw new LanderUploadError(UPLOAD_WORDS.cssSize);
    cache.set(path, bytes);
    return new TextDecoder().decode(bytes);
  });
  if (plan.disallowed.length) throw new LanderUploadError(`Unsupported files: ${plan.disallowed.slice(0, 10).join(', ')}. Remove these references from the page.`);
  const used = new Set(plan.assets.values());
  const leftOut = [...readers.keys()].filter(path => !used.has(path)).sort();
  const files = [...plan.assets.keys()].sort();
  if (files.length > UPLOAD_LIMITS.assets + 1) throw new LanderUploadError(UPLOAD_WORDS.assetCount);
  const { title, missing, missingLinks, missingImages, placeholderImages } = plan;
  const missingStylesheets = missing.filter(path => /\.css$/i.test(path));
  const report = { page: entry, files, leftOut, missing, missingImages, missingStylesheets, missingLinks, placeholderImages,
    ...(plan.removedMetadata.length && { removedMetadata: plan.removedMetadata }) };
  const marked = plan.markedHtml === html ? page : new TextEncoder().encode(plan.markedHtml).buffer;
  if (marked.byteLength > UPLOAD_LIMITS.htmlBytes) throw new LanderUploadError(UPLOAD_WORDS.htmlSize);
  if (format === 'html') return { bytes: marked, report, title };
  cache.set(entry, marked);
  for (const [path, css] of plan.markedCss) cache.set(path, new TextEncoder().encode(css).buffer);
  const zip = new JSZip();
  const count = uploadFolderLimits();
  const date = new Date('1980-01-01T00:00:00Z');
  for (const path of files) {
    const original = plan.assets.get(path)!;
    const data = cache.get(original) ?? await readers.get(original)!();
    count(uploadPath(path), data.byteLength);
    zip.file(path, data, { createFolders: false, date });
  }
  const bytes = await zip.generateAsync({ type: 'arraybuffer', compression: 'STORE' });
  inspectUploadZip(new Uint8Array(bytes));
  return { bytes, report, title };
}

export async function uploadPacket(source: UploadSource, requested?: string) {
  return (await checkUpload(source, requested)).bytes;
}
