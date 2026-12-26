import { createHash } from 'node:crypto';
import { lstat, opendir } from 'node:fs/promises';
import path from 'node:path';
import { localFileName, readLocalBytes } from './landers-local-file.js';
import { pdfTooBig, swipeFileLimits, swipePageLimit } from './landers-swipe-file.js';
import { packedPageTooBig, packSavedPage, packSwipeSource, savedPageChoices, type SavedFiles } from './landers-swipe-pack.js';
import { LanderUploadError, selectUploadPage, UPLOAD_LIMITS, uploadFailureWords, uploadPageChoices, type UploadPageChoice } from './landers-upload-archive.js';
import { isIgnoredUploadPath } from './landers-upload-assets.js';
import { prepareUploadSource, uploadFolderLimits } from './landers-upload-source.js';

export type SavedSwipe = { source: string; entry?: string };

export function savedSwipeFlags(flags: Record<string, string | boolean>): SavedSwipe | undefined {
  const { source, entry } = flags;
  if (source === undefined && entry === undefined) return;
  if (typeof source !== 'string' || !source.trim()) throw Error('Use --source with a saved HTML file, ZIP, folder or PDF.');
  if (entry !== undefined && (typeof entry !== 'string' || !entry.trim() || /\.(?:pdf|html?)$/i.test(source))) {
    throw Error('Use --entry with the path of an HTML page inside a ZIP or folder.');
  }
  return { source, entry };
}

function pageToOpen(pages: UploadPageChoice[], entry?: string) {
  const own = savedPageChoices(pages);
  const main = own.length > 1 ? own.filter(page => /^index\.html?$/i.test(page.path)) : own;
  if (!entry && main.length !== 1) throw Error('Choose which HTML page to open with --entry EXACT/PAGE.html.');
  return selectUploadPage(pages, entry ?? main[0]!.path, swipePageLimit);
}

/** Files are listed by name only. The page decides which ones are opened. */
async function folderPage(root: string, entry?: string, companion?: string) {
  const files = new Map<string, () => Promise<Uint8Array>>(), pages: UploadPageChoice[] = [];
  const countFile = uploadFolderLimits();
  async function walk(parent: string) {
    for await (const item of await opendir(path.join(root, parent))) {
      const member = parent + item.name, name = path.join(root, member);
      if (item.isDirectory()) {
        if (!isIgnoredUploadPath(member, true)) await walk(member + '/');
      } else if (item.isFile()) {
        const { size } = await lstat(name), saved = member.normalize('NFC');
        countFile(saved, size);
        files.set(saved, () => readLocalBytes(name, swipePageLimit.bytes, { allowEmpty: true, tooBig: packedPageTooBig }));
        if (!companion && /\.html?$/i.test(member)) pages.push({ path: saved, size });
      }
    }
  }
  if (companion && entry) {
    // A single-file selection grants access only to this page and its own browser-saved files.
    countFile(entry, (await lstat(path.join(root, entry))).size);
    await walk(companion + '/');
    files.set(entry, () => readLocalBytes(path.join(root, entry), swipePageLimit.bytes, { tooBig: swipePageLimit.words }));
    return packSavedPage(files, entry);
  }
  await walk('');
  return packSavedPage(files satisfies SavedFiles, pageToOpen(uploadPageChoices(pages), entry));
}

async function savedPage(source: string, entry?: string) {
  const root = path.resolve(localFileName(source)), stat = await lstat(root);
  if (stat.isSymbolicLink()) throw Error('Choose the actual page or folder, not a symbolic link.');
  if (stat.isDirectory()) return folderPage(root, entry);
  if (/\.html?$/i.test(root)) {
    const { dir, base, name } = path.parse(root);
    const companion = `${name}_files`;
    const folder = await lstat(path.join(dir, companion)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
      return undefined;
    });
    if (folder?.isDirectory()) return folderPage(dir, base, companion);
    return readLocalBytes(root, swipePageLimit.bytes, { tooBig: swipePageLimit.words });
  }
  if (!/\.zip$/i.test(root)) throw Error('Choose a saved HTML file, ZIP, folder or PDF.');
  const bytes = await readLocalBytes(root, UPLOAD_LIMITS.archiveBytes, { tooBig: 'Choose a ZIP up to 25 MB.' });
  const zip = await prepareUploadSource([new File([new Uint8Array(bytes)], path.basename(root))], false, swipePageLimit);
  return new Uint8Array(await (await packSwipeSource(zip, pageToOpen(zip.pages, entry))).arrayBuffer());
}

export async function savedSwipeFile({ source, entry }: SavedSwipe) {
  const pdf = /\.pdf$/i.test(source) && !(await lstat(localFileName(source))).isDirectory();
  const contentType = pdf ? 'application/pdf' : 'text/html';
  let data: Uint8Array;
  try {
    data = pdf
      ? await readLocalBytes(source, swipeFileLimits[contentType], { tooBig: pdfTooBig })
      : await savedPage(source, entry);
  } catch (error) {
    throw error instanceof LanderUploadError ? Error(uploadFailureWords(error.message) ?? error.message) : error;
  }
  const bytes = new Uint8Array(data.buffer as ArrayBuffer, data.byteOffset, data.byteLength);
  return { bytes, metadata: { size: bytes.length, contentType, sha256: createHash('sha256').update(bytes).digest('hex') } };
}
