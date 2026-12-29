import { brandPicks } from './landers-brand-choices.js';
import { createHash } from 'node:crypto';
import { lstat, opendir } from 'node:fs/promises';
import path from 'node:path';
import { apiPostDashboard, getDashboardUrl } from './client.js';
import { transferLanderFile } from './landers-upload-transfer.js';
import { formatBrandFlagHint, normalizeBrandSlug } from './command-brand.js';
import { context, follow, followOptionsFromFlags, LandersCliError, versions } from './landers-api.js';
import { localFileName, readLocalBytes } from './landers-local-file.js';
import { savedVersionInfo } from './landers-download.js';
import { LanderUploadError, selectUploadPage, UPLOAD_LIMITS, UPLOAD_WORDS, uploadFailureWords, uploadFileType, uploadPageChoices, uploadPath } from './landers-upload-archive.js';
import { prepareUploadFolder, prepareUploadSource, checkPackage, checkUpload, type FolderFile } from './landers-upload-source.js';
import { isIgnoredUploadPath } from './landers-upload-assets.js';
import { unpackInlineHtml, writeStagedUnpack } from './landers-unpack-inline.js';

export { isIgnoredUploadPath, isAllowedPageAssetPath, parseSrcsetUrls } from './landers-upload-assets.js';

const LOCAL_HOST_SUFFIX = /(?:^|\.)(?:localhost|local|internal|lan|home)$/i;

function isPrivateOrLocalUploadHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (!host) return true;
  if (LOCAL_HOST_SUFFIX.test(host)) return true;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
    const [a, b] = host.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b! >= 16 && b! <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b! >= 64 && b! <= 127);
  }
  if (host.includes(':')) return host === '::1' || host === '::' || host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd') || host.includes('127.0.0.1');
  return !host.includes('.');
}

function normalizeCliSourceUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) throw new Error('--source-url must be a valid public http(s) link up to 2,048 characters.');
  let parsed: URL;
  try { parsed = new URL(trimmed); } catch { throw new Error('--source-url must be a valid public http(s) link.'); }
  if (!/^https?:$/.test(parsed.protocol) || parsed.username || parsed.password || isPrivateOrLocalUploadHost(parsed.hostname)) {
    throw new Error('--source-url must be a public http(s) link without credentials or private/localhost addresses.');
  }
  return parsed.href;
}

export function landerVersionDashboardUrl(pageId: string, versionId: string): string {
  return `${getDashboardUrl()}/landers/pages/${encodeURIComponent(pageId)}?version=${encodeURIComponent(versionId)}`;
}

class UploadConflictError extends LandersCliError {
  readonly currentVersionId?: string | null;
  readonly dashboardUrl?: string;
  constructor(
    message: string,
    meta: { code?: string; httpStatus?: number; requestKey?: string; currentVersionId?: string | null; dashboardUrl?: string },
  ) {
    super(message, meta);
    this.currentVersionId = meta.currentVersionId;
    this.dashboardUrl = meta.dashboardUrl;
  }
}

async function readLocalFile(filename: string, limit: number) {
  return new File([new Uint8Array(await readLocalBytes(filename, limit,
    { allowEmpty: true, tooBig: 'The selected file or folder exceeds the Landers upload limit.' }))], path.basename(filename));
}

async function localSource(selected: string, requested?: string) {
  const root = path.resolve(localFileName(selected)), stat = await lstat(root);
  if (stat.isSymbolicLink()) throw new Error('Choose the actual page or folder, not a symbolic link.');
  if (!stat.isDirectory()) {
    const html = /\.html?$/i.test(root);
    if (!html && !/\.zip$/i.test(root)) throw new Error('Choose an HTML file, ZIP archive or folder.');
    if (!html) return prepareUploadSource([await readLocalFile(root, UPLOAD_LIMITS.archiveBytes)], false);
    const rawBytes = new Uint8Array(await readLocalBytes(root, UPLOAD_LIMITS.archiveBytes,
      { allowEmpty: true, tooBig: 'The selected file or folder exceeds the Landers upload limit.' }));
    const entryName = path.basename(root);
    let rawHtml: string;
    try { rawHtml = new TextDecoder('utf-8', { fatal: true }).decode(rawBytes); } catch { throw new Error(UPLOAD_WORDS.htmlEncoding); }
    if (!rawHtml.trim()) throw new Error(UPLOAD_WORDS.emptyHtml);
    const unpacked = unpackInlineHtml(rawHtml, entryName);
    if (!unpacked.changed) {
      if (rawBytes.byteLength > UPLOAD_LIMITS.htmlBytes) throw new Error('The selected file or folder exceeds the Landers upload limit.');
      return prepareUploadSource([new File([rawBytes], entryName)], false);
    }
    const staged = await writeStagedUnpack(entryName, unpacked, 'exodus-upload-unpack-');
    try {
      const stagedHtmlBytes = new Uint8Array(await readLocalBytes(path.join(staged.dir, entryName), UPLOAD_LIMITS.htmlBytes,
        { allowEmpty: true, tooBig: 'The selected HTML page exceeds the Landers upload limit.' }));
      if (unpacked.assets.size === 0) return prepareUploadSource([new File([stagedHtmlBytes], entryName)], false);
      const folderName = entryName.replace(/\.html?$/i, '').replace(/[\\\x00-\x1f\x7f?#:%/]+/g, '-').trim() || 'page';
      if (unpacked.assets.size > UPLOAD_LIMITS.assets) throw new Error(UPLOAD_WORDS.assetCount);
      const files: FolderFile[] = [{ path: `${folderName}/${entryName}`, file: new File([stagedHtmlBytes], entryName) }];
      let remaining: number = UPLOAD_LIMITS.archiveBytes - stagedHtmlBytes.byteLength;
      for (const relPath of [...unpacked.assets.keys()].sort()) {
        uploadPath(relPath);
        const file = await readLocalFile(path.join(staged.dir, relPath), remaining);
        if (file.size > remaining) throw new Error('The selected file or folder exceeds the Landers upload limit.');
        remaining -= file.size;
        files.push({ path: `${folderName}/${relPath}`, file });
      }
      return prepareUploadFolder(files);
    } finally {
      await staged.cleanup();
    }
  }
  // Collect directory paths & sizes first WITHOUT reading unused files (.env, id.pem, notes.txt, etc.).
  const inventory = new Map<string, { absPath: string; size: number; isFile: boolean }>();
  async function walk(relative: string) {
    const dir = await opendir(path.join(root, relative));
    for await (const item of dir) {
      const member = relative ? relative + '/' + item.name : item.name;
      if (isIgnoredUploadPath(member, item.isDirectory())) continue;
      const absPath = path.join(root, member);
      if (item.isDirectory()) await walk(member);
      else {
        const entryStat = await lstat(absPath);
        inventory.set(member.normalize('NFC'), { absPath, size: entryStat.size, isFile: item.isFile() && !entryStat.isSymbolicLink() });
      }
    }
  }
  await walk('');

  const htmlCandidates: Array<{ path: string; size: number }> = [];
  const availableFiles = new Set<string>();
  for (const [member, meta] of inventory) {
    if (!meta.isFile) continue;
    availableFiles.add(member);
    if (!/\.html?$/i.test(member)) continue;
    const candidateSize = meta.size > 0 && meta.size <= UPLOAD_LIMITS.archiveBytes ? Math.min(meta.size, UPLOAD_LIMITS.htmlBytes) : meta.size;
    try { htmlCandidates.push({ path: uploadPath(member), size: candidateSize }); } catch { /* ignore unchosen invalid name */ }
  }
  const pages = uploadPageChoices(htmlCandidates);
  const main = requested || pages.length === 1 ? [] : pages.filter(p => /^index\.html?$/i.test(p.path) && p.size > 0 && p.size <= UPLOAD_LIMITS.htmlBytes);
  if (!requested && pages.length > 1 && main.length !== 1) throw new Error('Choose which HTML page to open with --entry EXACT/PAGE.html.');
  const entryPath = selectUploadPage(pages, requested ?? main[0]?.path);

  const entryMeta = inventory.get(entryPath)!;
  const entryBytes = new Uint8Array(await readLocalBytes(entryMeta.absPath, UPLOAD_LIMITS.archiveBytes,
    { allowEmpty: true, tooBig: 'The selected file or folder exceeds the Landers upload limit.' }));
  let entryHtml: string;
  try { entryHtml = new TextDecoder('utf-8', { fatal: true }).decode(entryBytes); } catch { throw new Error(UPLOAD_WORDS.htmlEncoding); }
  if (!entryHtml.trim()) throw new Error(UPLOAD_WORDS.emptyHtml);

  const unpacked = unpackInlineHtml(entryHtml, entryPath);
  if (!unpacked.changed && entryBytes.byteLength > UPLOAD_LIMITS.htmlBytes) {
    throw new Error('The selected HTML page exceeds the Landers upload limit.');
  }
  const staged = unpacked.changed ? await writeStagedUnpack(entryPath, unpacked, 'exodus-upload-unpack-') : null;
  try {
    const finalEntryBytes = staged
      ? new Uint8Array(await readLocalBytes(path.join(staged.dir, entryPath), UPLOAD_LIMITS.htmlBytes,
        { allowEmpty: true, tooBig: 'The selected HTML page exceeds the Landers upload limit.' }))
      : entryBytes;
    if (staged) {
      inventory.set(entryPath, { absPath: path.join(staged.dir, entryPath), size: finalEntryBytes.byteLength, isFile: true });
      for (const [relPath, bytes] of unpacked.assets) {
        const norm = relPath.normalize('NFC');
        availableFiles.add(norm);
        inventory.set(norm, { absPath: path.join(staged.dir, relPath), size: bytes.byteLength, isFile: true });
      }
    }

    const readers = new Map<string, () => Promise<ArrayBuffer>>();
    for (const name of availableFiles) {
      const meta = inventory.get(name)!;
      readers.set(name, name === entryPath ? async () => finalEntryBytes.buffer : async () => {
        const limit = /\.css$/i.test(name) ? UPLOAD_LIMITS.previewCssBytes : UPLOAD_LIMITS.archiveBytes;
        return new Uint8Array(await readLocalBytes(meta.absPath, limit,
          { allowEmpty: true, tooBig: UPLOAD_WORDS.unpackedSize })).buffer;
      });
    }
    const packet = await checkPackage(entryPath, 'folder', readers);
    return { packet, name: path.basename(root), format: 'folder' as const, entryPath };
  } finally {
    await staged?.cleanup();
  }
}

export async function packetFor(selected: string, requested?: string) {
  const source = await localSource(selected, requested);
  const main = 'packet' in source || requested || source.pages.length === 1 ? [] : source.pages.filter(page => /^index\.html?$/i.test(page.path) && page.size > 0 && page.size <= UPLOAD_LIMITS.htmlBytes);
  if (!('packet' in source) && !requested && source.pages.length > 1 && main.length !== 1) throw new Error('Choose which HTML page to open with --entry EXACT/PAGE.html.');
  const { bytes, report, title } = 'packet' in source ? source.packet : await checkUpload(source, requested ?? main[0]?.path);
  return { bytes, report, intent: { name: (title || source.name).slice(0, 120) || 'Uploaded page', format: source.format, entryPath: report.page, size: bytes.byteLength,
    sha256: createHash('sha256').update(new Uint8Array(bytes)).digest('hex') } };
}

export type UploadPageOptions = {
  allowMissing?: boolean;
  wait?: boolean;
  timeoutMs?: number;
  requestKey?: string;
  pageId?: string;
  expectedVersionId?: string;
  name?: string;
  productId?: string;
  personaId?: string;
  mechanismId?: string;
  templateId?: string;
  variationOf?: string;
  sourceUrl?: string;
  sourceCaptureJobId?: string;
};

type Transfer =
  | { uploadUrl: string }
  | { jobId: string }
  | { error: string; code?: string; currentVersionId?: string | null; currentHeadVersionId?: string | null };

export async function uploadPage(
  selected: string,
  entry?: string,
  brand?: string,
  opts?: UploadPageOptions,
) {
  if (opts?.expectedVersionId && !opts?.pageId) throw new Error('--expected-version requires --page <pageId>.');
  const explicitName = opts?.name !== undefined ? opts.name.trim() : undefined;
  if (explicitName !== undefined && (!explicitName || explicitName.length > 120)) throw new Error('--name must be 1 to 120 characters.');
  const normalizedSourceUrl = opts?.sourceUrl !== undefined ? normalizeCliSourceUrl(opts.sourceUrl) : undefined;
  const ctx = await context();
  const { workspaceId } = ctx;
  const ctxBrand = ctx.brands.find(b => b.id === workspaceId) ?? ctx.brands[0];
  if (
    brand !== undefined &&
    brand !== workspaceId &&
    (!ctxBrand?.slug || normalizeBrandSlug(brand) !== normalizeBrandSlug(ctxBrand.slug))
  ) {
    throw new Error('This request belongs to another brand.');
  }

  // Fetch current head version BEFORE reading/packing the folder when --page is passed without --expected-version.
  const pageId = opts?.pageId?.trim();
  let expectedHeadVersionId = opts?.expectedVersionId?.trim();
  if (pageId && !expectedHeadVersionId) {
    const history = await versions(pageId);
    if (!history.currentVersionId) throw new Error(`Page ${pageId} has no saved version to update.`);
    expectedHeadVersionId = history.currentVersionId;
  }

  const { bytes, intent, report } = await packetFor(selected, entry).catch(error => {
    if (error instanceof LanderUploadError) throw new Error(uploadFailureWords(error.message) ?? error.message);
    throw error;
  });

  if ((report.missing.length || report.missingLinks.length) && !opts?.allowMissing) {
    const issues = [...report.missing, ...report.missingLinks].join(', ');
    throw Error(`Missing files or links: ${issues}. Add the files, choose another page, or use --allow-missing to go on without them.`);
  }
  if (pageId && (opts?.variationOf || opts?.templateId)) throw Error('Use --variation-of or --template on a new page, not with --page.');
  const clearProduct = opts?.productId?.trim().toLowerCase() === 'none';
  const picks = await brandPicks({
    ...(opts?.productId && !clearProduct && { product: opts.productId }),
    ...(opts?.personaId && { persona: opts.personaId }),
    ...(opts?.mechanismId && { mechanism: opts.mechanismId }),
  }, ctxBrand);
  const sharedMeta = {
    ...(opts?.requestKey ? { requestKey: opts.requestKey } : {}),
    ...(explicitName !== undefined ? { name: explicitName } : {}),
    ...picks,
    ...(clearProduct && { productId: null }),
    ...(opts?.templateId && { templateId: opts.templateId }),
    ...(opts?.variationOf && { variationOf: opts.variationOf }),
    ...(normalizedSourceUrl ? { sourceUrl: normalizedSourceUrl } : {}),
    ...(opts?.sourceCaptureJobId ? { sourceCaptureJobId: opts.sourceCaptureJobId } : {}),
  };
  const endpoint = pageId ? `/api/v2/landers/pages/${encodeURIComponent(pageId)}/upload-version` : '/api/v2/landers/upload';
  const request = pageId
    ? { workspaceId, expectedHeadVersionId, format: intent.format, entryPath: intent.entryPath, size: intent.size, sha256: intent.sha256, ...sharedMeta }
    : { ...intent, workspaceId, ...sharedMeta };

  const submit = async () => {
    const res = await apiPostDashboard<Transfer>(endpoint, request);
    if (!res.ok || 'error' in res.data) {
      const baseMsg = 'error' in res.data && !('httpStatus' in res.data) ? res.data.error : `Upload request refused (HTTP ${res.status}).`;
      const code = 'code' in res.data && typeof res.data.code === 'string'
        ? res.data.code
        : res.status === 409 ? 'HEAD_CONFLICT' : 'UPLOAD_REFUSED';
      if (res.status === 409 && pageId) {
        const currentVersionId =
          ('currentVersionId' in res.data ? res.data.currentVersionId : undefined) ??
          ('currentHeadVersionId' in res.data ? res.data.currentHeadVersionId : undefined);
        const dashboardUrl = typeof currentVersionId === 'string' && currentVersionId
          ? landerVersionDashboardUrl(pageId, currentVersionId)
          : undefined;
        throw new UploadConflictError(baseMsg, {
          code, httpStatus: 409, requestKey: opts?.requestKey,
          ...(currentVersionId !== undefined ? { currentVersionId } : {}),
          ...(dashboardUrl ? { dashboardUrl } : {}),
        });
      }
      throw new LandersCliError(baseMsg, { code, httpStatus: res.status || undefined, requestKey: opts?.requestKey });
    }
    return res.data;
  };
  let next = await submit();
  if ('uploadUrl' in next) {
    await transferLanderFile(next.uploadUrl, bytes, uploadFileType(intent.format).contentType, intent.sha256);
    next = await submit();
  }
  if (!('jobId' in next)) throw new Error('File transfer was not confirmed. Retry the same import.');
  const requestKey = opts?.requestKey ?? intent.sha256;
  const details = { ...(report.placeholderImages.length && { draft: true as const }),
    ...(report.removedMetadata && { removedMetadata: report.removedMetadata }) };
  if (opts?.wait === false) {
    return { ...details, leftOut: report.leftOut.length, jobId: next.jobId, status: 'queued' as const, requestKey, sha256: intent.sha256, waited: false as const, ...(pageId ? { pageId } : {}) };
  }
  const job = await follow(next.jobId, opts?.timeoutMs !== undefined ? { timeoutMs: opts.timeoutMs } : undefined);
  if (!job.pageId || !job.versionId) throw new Error('The upload did not return a saved page and version.');
  const { parentPageId } = await savedVersionInfo(job.pageId, job.versionId);
  const dashboardUrl = landerVersionDashboardUrl(job.pageId, job.versionId);
  return { ...details, ...(parentPageId && { parentPageId }), leftOut: report.leftOut.length, jobId: job.jobId, status: job.status, pageId: job.pageId, versionId: job.versionId, dashboardUrl };
}

function stringFlag(flags: Record<string, string | boolean>, key: string): string | undefined {
  const val = flags[key];
  if (val === undefined) return undefined;
  if (typeof val !== 'string' || !val.trim()) throw new Error(`--${key} needs a value.`);
  return val;
}

export async function runUploadCommand(
  arg0: string | undefined,
  flags: Record<string, string | boolean>,
  orderKey: (flags: Record<string, string | boolean>) => string,
): Promise<string> {
  if (!arg0 || arg0.startsWith('-')) {
    throw new Error('Usage: exodus landers upload <HTML, ZIP or folder> [--entry PAGE] [--page ID [--expected-version ID]] [--name TEXT] [--product P] [--persona P] [--mechanism M] [--template ID] [--variation-of PAGE] [--check] [--allow-missing] [--source-url LINK] [--capture REQUEST] [--no-wait] [--timeout SECONDS] [--request-key UUID] [--json]');
  }
  for (const key of ['check', 'allow-missing']) {
    if (flags[key] !== undefined && flags[key] !== true) throw Error(`--${key} does not take a value.`);
  }
  if (flags.check) {
    const { report } = await packetFor(arg0, stringFlag(flags, 'entry'));
    if (flags.json) return JSON.stringify(report);
    const issues = [report.missing.length && `Missing files: ${report.missing.join(', ')}`,
      report.missingLinks.length && `Missing links: ${report.missingLinks.join(', ')}`,
      report.placeholderImages.length && `Placeholder images: ${report.placeholderImages.join(', ')}`].filter(Boolean);
    return [issues.length ? issues.join('\n') : 'Your page is ready', `Page: ${report.page}`,
      `Files used: ${report.files.join(', ')}`, `Left out: ${report.leftOut.length}`,
      ...(report.removedMetadata ? [`Removed on download: ${report.removedMetadata.join(', ')}`] : []),
      ...(issues.length ? ['Add missing files, choose another page or upload with --allow-missing.'] : [])].join('\n');
  }
  const followOpts = followOptionsFromFlags(flags);
  const reqKey = flags['request-key'] !== undefined ? orderKey(flags) : undefined;
  const pageId = stringFlag(flags, 'page');
  const job = await uploadPage(arg0, stringFlag(flags, 'entry'), stringFlag(flags, 'brand'), {
    allowMissing: flags['allow-missing'] === true,
    wait: flags.wait !== false,
    timeoutMs: followOpts.timeoutMs,
    requestKey: reqKey,
    pageId,
    expectedVersionId: stringFlag(flags, 'expected-version'),
    name: stringFlag(flags, 'name'),
    productId: stringFlag(flags, 'product'),
    personaId: stringFlag(flags, 'persona'),
    mechanismId: stringFlag(flags, 'mechanism'),
    templateId: stringFlag(flags, 'template'),
    variationOf: stringFlag(flags, 'variation-of'),
    sourceUrl: stringFlag(flags, 'source-url'),
    sourceCaptureJobId: stringFlag(flags, 'capture'),
  });
  if (flags.json === true) return JSON.stringify(job);
  const excluded = [job.draft && 'Draft · Images Missing',
    'parentPageId' in job && job.parentPageId && `Variation of page ${job.parentPageId}.`,
    job.removedMetadata && `Removed on download: ${job.removedMetadata.join(', ')}`,
    `Left out: ${job.leftOut} unused files.`].filter(Boolean).join('\n');
  if (!('versionId' in job)) {
    return `Submitted upload request ${job.jobId} (${job.status}).\n${excluded}\nRequest key: ${job.requestKey}\nFollow with: exodus landers status ${job.jobId}${formatBrandFlagHint()}`;
  }
  const headline = pageId
    ? `Saved version ${job.versionId} on page ${job.pageId} (request ${job.jobId}).`
    : `Imported page ${job.pageId}, version ${job.versionId} (request ${job.jobId}).`;
  return `${headline}\n${excluded}\nOpen in Exodus: ${job.dashboardUrl}`;
}
