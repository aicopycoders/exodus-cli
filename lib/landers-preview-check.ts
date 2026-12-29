import { lstat, mkdir, opendir, readdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { defaultTreeAdapter as tree, parse, serializeOuter, type DefaultTreeAdapterTypes } from 'parse5';
import { auditLocalHtml, type CliCroAuditReport } from './landers-audit.js';
import { localFileName, readLocalBytes, readLocalJson, readLocalText } from './landers-local-file.js';
import {
  DOWNLOAD_IMAGE_MAX_EDGE, expectedImageFormatForPath, probeImageBytes,
} from './landers-image-probe.js';
import {
  computeEffectivePageBytesLocal, evaluateLocalPreflightScorecard,
  type LocalPageByteAsset, type LocalPreflightScorecard,
} from './landers-preflight-local.js';
import {
  computeTileSlices, DESKTOP_TILE_HEIGHT, DESKTOP_TILE_WIDTH, encodeAssetUrlPath,
  PHONE_TILE_HEIGHT, PHONE_TILE_WIDTH, renderPreviewWithPlaywright, safeDecodeRequestPath,
  TABLET_TILE_HEIGHT, TABLET_TILE_WIDTH,
  type PreviewCheckBrowserResult, type RenderedTileInfo, type TileSliceRect,
} from './landers-preview-browser.js';
import {
  previewAssetPathLocal, projectPreviewLocal,
  type LocalPreviewProjection, type PreviewSanitizerWarnings,
} from './landers-preview-policy.js';
import { unpackInlineHtml, writeStagedUnpack } from './landers-unpack-inline.js';
import { isIgnoredUploadPath } from './landers-upload.js';
import { UPLOAD_LIMITS } from './landers-upload-archive.js';
import { checkFolders, requireLocalPath } from './read-bytes.js';

export {
  computeTileSlices, DESKTOP_TILE_HEIGHT, DESKTOP_TILE_WIDTH, DOWNLOAD_IMAGE_MAX_EDGE,
  encodeAssetUrlPath, PHONE_TILE_HEIGHT, PHONE_TILE_WIDTH, previewAssetPathLocal,
  projectPreviewLocal, safeDecodeRequestPath, TABLET_TILE_HEIGHT, TABLET_TILE_WIDTH,
  type LocalPreviewProjection, type PreviewCheckBrowserResult, type PreviewSanitizerWarnings,
  type RenderedTileInfo, type TileSliceRect,
};

// `--no-browser` is parsed by args.ts into `{ browser: false }`.
export const previewCheckSwitches = { 'preview-check': ['entry', 'ref', 'out', 'writer-mode', 'browser', 'json'] };
export const previewCheckHelp = `  exodus landers preview-check FOLDER-OR-HTML [--entry PAGE.html] [--ref REF-FOLDER] [--out DIR] [--writer-mode TEXT] [--no-browser] [--json]
      Run Exodus preview sanitizer parity checks, local Chromium desktop (1280x1500 tiles) + tablet (768x1400 tiles) + phone (390x1400 tiles),
      overlap, overflow & broken-image checks, height-paired reference comparison, offline Page Check, and run-record.json
      without touching index.html.`;

export type PreviewCheckVerdict = 'PASS' | 'not looked at' | 'needs fixes';
export type RefHeightPair = { index: number; yStart: number; yEnd: number; pageTile: string | null; refTile: string | null };
export type PreviewCheckRefComparison = {
  refDir: string;
  desktopRefs: string[];
  mobileRefs: string[];
  desktopPairs: RefHeightPair[];
  mobilePairs: RefHeightPair[];
};
export type PreviewCheckResult = {
  passed: boolean;
  verdict: PreviewCheckVerdict;
  folder: string;
  entryPath: string;
  outDir: string;
  originalUntouched: true;
  runRecordPath: string;
  warnings: PreviewSanitizerWarnings;
  stylesIncomplete: boolean;
  browser: PreviewCheckBrowserResult;
  preflight: LocalPreflightScorecard;
  audit: Pick<CliCroAuditReport, 'score' | 'grade' | 'summary' | 'metrics'> & { failedChecks: string[]; warnChecks: string[] };
  refComparison?: PreviewCheckRefComparison;
};

async function collectFolderFiles(root: string, entryPath: string): Promise<{ assets: Map<string, string>; styles: Map<string, string>; assetSizes: LocalPageByteAsset[] }> {
  const assets = new Map<string, string>(), styles = new Map<string, string>(), assetSizes: LocalPageByteAsset[] = [];
  const normEntry = entryPath.replace(/^\/+/, '').normalize('NFC');
  async function walk(rel: string) {
    for await (const item of await opendir(path.join(root, rel))) {
      const member = rel ? `${rel}/${item.name}` : item.name;
      if (isIgnoredUploadPath(member, item.isDirectory())) continue;
      if (item.isDirectory()) await walk(member);
      else if (item.isFile()) {
        const norm = member.normalize('NFC');
        const full = path.join(root, member);
        assets.set(norm, encodeAssetUrlPath(norm));
        if (norm !== normEntry) {
          const info = await lstat(full).catch(() => undefined);
          if (info?.isFile()) assetSizes.push({ path: norm, size: info.size });
        }
        if (/\.css$/i.test(item.name)) {
          styles.set(norm, await readLocalText(full, UPLOAD_LIMITS.previewCssBytes));
        }
      }
    }
  }
  await walk('');
  return { assets, styles, assetSizes };
}

function buildHeightPairs(pageTiles: readonly RenderedTileInfo[], refTiles: readonly string[], sliceHeight: number): RefHeightPair[] {
  const count = Math.max(pageTiles.length, refTiles.length);
  const pairs: RefHeightPair[] = [];
  for (let i = 0; i < count; i++) {
    const pt = pageTiles[i];
    const yStart = pt?.yStart ?? i * sliceHeight;
    const yEnd = pt?.yEnd ?? (i + 1) * sliceHeight;
    pairs.push({ index: i + 1, yStart, yEnd, pageTile: pt?.path ?? null, refTile: refTiles[i] ?? null });
  }
  return pairs;
}

export function computePreviewVerdict(
  projected: LocalPreviewProjection,
  browser: PreviewCheckBrowserResult,
  failedChecks: readonly string[],
): { passed: boolean; verdict: PreviewCheckVerdict } {
  const w = projected.warnings;
  const hasDefects =
    w.strippedSvgCount > 0 || w.strippedScriptCount > 0 || w.strippedBaseCount > 0 ||
    w.strippedEventHandlerCount > 0 || w.strippedIframeCount > 0 ||
    w.blockedExternalFonts.length > 0 || w.blockedExternalStylesheets.length > 0 ||
    w.blockedExternalImages.length > 0 || w.missingLocalAssets.length > 0 ||
    projected.stylesIncomplete ||
    browser.brokenImages.length > 0 || !!browser.overlap?.issues.length ||
    (browser.tabletOverflowPx !== undefined && browser.tabletOverflowPx !== null && browser.tabletOverflowPx > 2) ||
    (browser.mobileOverflowPx !== null && browser.mobileOverflowPx > 2) ||
    failedChecks.length > 0;
  if (hasDefects) return { passed: false, verdict: 'needs fixes' };
  if (!browser.rendered || browser.overlap?.checked === false) return { passed: false, verdict: 'not looked at' };
  return { passed: true, verdict: 'PASS' };
}

const STALE_PREVIEW_FILE_RE = /^(?:(?:desktop|tablet|phone)-\d+\.(?:jpg|jpeg|png|webp)|preview-(?:desktop|tablet|mobile)\.(?:jpg|jpeg|png|webp)|preview-sanitized\.html)$/i;

/**
 * Mirrors download/prep raster gates locally so issues never fail only after upload:
 * - FAIL: EVERY `.webp` in the page folder (covering `<img>`, CSS backgrounds, `srcset`, posters, and unused files)
 *   and every linked PNG icon (`<link rel="*icon*">`) is checked for real format, integrity, and `<= 1536px` max edge;
 *   preserved frames (`data-source-frame="preserve"`) must match `data-size` to decoded pixels.
 * - WARN: `<img>` HTML `width`/`height` attributes disagreeing with decoded file dimensions.
 */
async function inspectLocalImageParity(
  folder: string,
  entryPath: string,
  html: string,
  folderAssets: ReadonlyMap<string, string>,
): Promise<{ fails: string[]; warns: string[] }> {
  const fails: string[] = [];
  const warns: string[] = [];
  const doc = parse(html);
  const imgs: DefaultTreeAdapterTypes.Element[] = [];
  const iconLinks: DefaultTreeAdapterTypes.Element[] = [];
  const stack: DefaultTreeAdapterTypes.Node[] = [doc];
  while (stack.length) {
    const node = stack.pop()!;
    if (tree.isElementNode(node)) {
      if (node.tagName === 'img') imgs.push(node);
      else if (node.tagName === 'link') {
        const rel = node.attrs.find(a => a.name === 'rel')?.value?.toLowerCase() ?? '';
        if (/\b(?:icon|apple-touch-icon)\b/.test(rel)) iconLinks.push(node);
      }
    }
    if ('childNodes' in node && node.childNodes) {
      for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]!);
    }
  }

  type ProbeResult = { ok: true; info: NonNullable<ReturnType<typeof probeImageBytes>> } | { ok: false; missing?: boolean };
  const cache = new Map<string, ProbeResult>();
  const probeRel = async (rel: string): Promise<ProbeResult> => {
    const cached = cache.get(rel);
    if (cached) return cached;
    const abs = path.resolve(folder, rel);
    if (!folderAssets.has(rel) || !abs.startsWith(folder + path.sep)) return { ok: false, missing: true };
    const bytes = await readLocalBytes(abs, UPLOAD_LIMITS.fileBytes, { allowEmpty: true });
    const info = probeImageBytes(bytes);
    const result: ProbeResult = info ? { ok: true, info } : { ok: false };
    cache.set(rel, result);
    return result;
  };

  // 1. Check EVERY .webp file in the folder (CSS backgrounds, srcset, posters, unused files, and <img>).
  for (const rel of folderAssets.keys()) {
    if (!rel.toLowerCase().endsWith('.webp')) continue;
    const probed = await probeRel(rel);
    if (!probed.ok) {
      if (!probed.missing) fails.push(`Image integrity: Corrupt or unreadable WEBP image "${rel}".`);
      continue;
    }
    const { format, width, height } = probed.info;
    if (format !== 'webp') {
      fails.push(`Image format mismatch: "${rel}" has a .webp extension but contains ${format.toUpperCase()} bytes (download rejects non-WebP .webp files).`);
    }
    if (Math.max(width, height) > DOWNLOAD_IMAGE_MAX_EDGE) {
      fails.push(`Image bounds: "${rel}" is ${width}x${height}px, exceeding the ${DOWNLOAD_IMAGE_MAX_EDGE}px download max edge.`);
    }
  }

  // 2. Check linked PNG icons (<link rel="icon" / "apple-touch-icon">).
  for (const link of iconLinks) {
    const rawHref = link.attrs.find(a => a.name === 'href')?.value?.trim();
    if (!rawHref) continue;
    const rel = previewAssetPathLocal(rawHref, entryPath);
    if (!rel) continue;
    const expectedFmt = expectedImageFormatForPath(rel);
    if (expectedFmt !== 'png') continue;
    const probed = await probeRel(rel);
    if (!probed.ok) {
      if (!probed.missing) fails.push(`Image integrity: Corrupt or unreadable PNG icon "${rel}".`);
      continue;
    }
    const { format, width, height } = probed.info;
    if (format !== 'png') {
      fails.push(`Image format mismatch: linked icon "${rel}" has a .png extension but contains ${format.toUpperCase()} bytes.`);
    }
    if (Math.max(width, height) > DOWNLOAD_IMAGE_MAX_EDGE) {
      fails.push(`Image bounds: linked PNG icon "${rel}" is ${width}x${height}px, exceeding the ${DOWNLOAD_IMAGE_MAX_EDGE}px download max edge.`);
    }
  }

  // 3. Check <img> tags for non-webp integrity, preserved-frame data-size, and HTML width/height warnings.
  for (const el of imgs) {
    const attr = (name: string) => el.attrs.find(a => a.name === name)?.value;
    const rawSrc = attr('src')?.trim();
    if (!rawSrc) continue;
    const rel = previewAssetPathLocal(rawSrc, entryPath);
    if (!rel) continue;
    const expectedFmt = expectedImageFormatForPath(rel);
    if (!expectedFmt) continue;
    const probed = await probeRel(rel);
    if (!probed.ok) {
      if (!probed.missing && expectedFmt !== 'webp') {
        fails.push(`Image integrity: Corrupt or unreadable ${expectedFmt.toUpperCase()} image "${rel}".`);
      }
      continue;
    }
    const { width, height } = probed.info;
    const sourceFrame = attr('data-source-frame') === 'preserve';
    if (sourceFrame && attr('data-size') !== `${width}x${height}`) {
      fails.push(`Image size mismatch: preserved frame "${rel}" declares data-size="${attr('data-size') ?? ''}" but file pixels are ${width}x${height}.`);
    }
    const declW = Number(attr('width'));
    const declH = Number(attr('height'));
    if (Number.isFinite(declW) && declW > 0 && Number.isFinite(declH) && declH > 0 && (declW !== width || declH !== height)) {
      warns.push(`Image dimensions: "${rel}" declares width="${declW}" height="${declH}" but file is ${width}x${height}px.`);
    }
  }
  return { fails: [...new Set(fails)], warns: [...new Set(warns)] };
}

async function cleanStalePreviewFiles(outDir: string): Promise<void> {
  for (const name of await readdir(outDir).catch(() => [] as string[])) {
    if (STALE_PREVIEW_FILE_RE.test(name)) {
      await unlink(path.join(outDir, name)).catch(() => undefined);
    }
  }
}

async function copyFolderAssetsToStage(srcRoot: string, dstRoot: string, skipPaths: ReadonlySet<string>): Promise<void> {
  async function walk(rel: string) {
    for await (const item of await opendir(path.join(srcRoot, rel))) {
      const member = rel ? `${rel}/${item.name}` : item.name;
      if (isIgnoredUploadPath(member, item.isDirectory())) continue;
      if (item.isDirectory()) { await walk(member); continue; }
      if (!item.isFile()) continue;
      const norm = member.normalize('NFC');
      if (skipPaths.has(norm)) continue;
      const dest = path.join(dstRoot, member);
      await mkdir(path.dirname(dest), { recursive: true });
      await writeFile(dest, await readLocalBytes(path.join(srcRoot, member), UPLOAD_LIMITS.fileBytes, { allowEmpty: true }));
    }
  }
  await walk('');
}

async function folderEntry(folder: string): Promise<string> {
  // Keep links in the selection so readLocalText refuses a linked entry instead of opening a different page.
  const pages = (await readdir(folder, { withFileTypes: true })).filter(file =>
    (file.isFile() || file.isSymbolicLink()) && /[.]html?$/i.test(file.name) && !STALE_PREVIEW_FILE_RE.test(file.name));
  const index = pages.find(file => file.name === 'index.html');
  if (index) return index.name;
  if (!pages.length) throw new Error('No HTML page in this folder. Choose the downloaded HTML file or unzip the download first.');
  if (pages.length > 1) throw new Error('There are several HTML pages here. Choose one with --entry PAGE.html.');
  return pages[0]!.name;
}

// Kit runs keep PLAN.json beside the numbered page folders. A plain data-cta
// alone is not a future link unless this folder has a button in that plan.
async function hasPlannedButton(folder: string) {
  const plan = await readLocalJson(path.join(path.dirname(folder), 'PLAN.json'), 64 * 1024).catch(() => null);
  return !!plan && typeof plan === 'object' && 'steps' in plan && Array.isArray(plan.steps) &&
    plan.steps.some(step => step?.folder === path.basename(folder) && typeof step.button === 'string' &&
      (step.button === 'next' || /^https?:\/\//i.test(step.button)));
}

// Dashboard sanitization drops CSP. Let Chromium enforce the source image restrictions
// as well as its own sandbox, without reinstating scripts, reporting or other directives.
function imagePolicies(html: string): string {
  if (!/content-security-policy/i.test(html)) return '';
  const root = parse(html).childNodes.find(tree.isElementNode);
  const head = root?.childNodes.find(node => tree.isElementNode(node) && node.tagName === 'head');
  if (!head || !tree.isElementNode(head)) return '';
  let tags = '';
  for (const node of head.childNodes) {
    if (!tree.isElementNode(node) || node.tagName !== 'meta') continue;
    if (node.attrs.find(a => a.name === 'http-equiv')?.value.toLowerCase() !== 'content-security-policy') continue;
    const rules = (node.attrs.find(a => a.name === 'content')?.value ?? '').split(';').map(s => s.trim());
    const rule = rules.find(s => /^img-src(?:\s|$)/i.test(s)) ?? rules.find(s => /^default-src(?:\s|$)/i.test(s));
    if (!rule) continue;
    node.attrs = [{ name: 'http-equiv', value: 'Content-Security-Policy' }, { name: 'content', value: rule.replace(/^default-src/i, 'img-src') }];
    tags += serializeOuter(node);
  }
  return tags;
}

export async function runPreviewCheck(
  target: string,
  options: {
    entry?: string; refDir?: string; outDir?: string; writerMode?: string; skipBrowser?: boolean;
    renderBrowser?: (folder: string, entryPath: string, sanitizedHtml: string, outDir: string) => Promise<PreviewCheckBrowserResult>;
  } = {},
): Promise<PreviewCheckResult> {
  const absTarget = path.resolve(localFileName(target)), stat = await lstat(absTarget);
  const folder = stat.isDirectory() ? absTarget : path.dirname(absTarget);
  const entryPath = stat.isDirectory() ? (options.entry?.trim() || await folderEntry(folder)) : path.basename(absTarget);
  const entryFull = path.resolve(folder, localFileName(entryPath));
  if (!entryFull.startsWith(folder + path.sep) && entryFull !== folder) throw new Error('Entry path must stay inside the page folder.');
  try { checkFolders(path.dirname(entryFull)); }
  catch { throw new Error('Choose the page folder itself, not a symbolic link.'); }
  const originalHtml = await readLocalText(entryFull, UPLOAD_LIMITS.archiveBytes);
  const unpacked = unpackInlineHtml(originalHtml, entryPath);
  const staged = unpacked.changed ? await writeStagedUnpack(entryPath, unpacked, 'exodus-preview-unpack-') : null;
  try {
    if (staged && stat.isDirectory()) {
      const skip = new Set<string>([entryPath.replace(/^\/+/, '').normalize('NFC')]);
      for (const rel of unpacked.assets.keys()) skip.add(rel.replace(/^\/+/, '').normalize('NFC'));
      await copyFolderAssetsToStage(folder, staged.dir, skip);
    }
    const effectiveFolder = staged ? staged.dir : folder;
    const effectiveHtml = staged ? unpacked.html : originalHtml;
    const { assets, styles, assetSizes } = await collectFolderFiles(effectiveFolder, entryPath);
    const projected = projectPreviewLocal(effectiveHtml, entryPath, assets, styles);
    const effectiveBytes = computeEffectivePageBytesLocal({
      html: effectiveHtml,
      entryPath,
      htmlSize: Buffer.byteLength(effectiveHtml, 'utf8'),
      assets: assetSizes,
      cssByPath: styles,
    });
    const preflight = evaluateLocalPreflightScorecard(effectiveHtml, { totalBytes: effectiveBytes });
    const auditReport = auditLocalHtml(effectiveHtml, {
      plannedButton: effectiveHtml.includes('data-cta') && await hasPlannedButton(folder),
    });
    const outDir = path.resolve(options.outDir ? requireLocalPath(options.outDir) : path.join(path.dirname(folder), `${path.basename(folder)}-preview`));
    await mkdir(outDir, { recursive: true });
    await cleanStalePreviewFiles(outDir);
    const sanitizedOutPath = path.join(outDir, 'preview-sanitized.html');
    if (!sanitizedOutPath.startsWith(folder + path.sep)) await writeFile(sanitizedOutPath, projected.html, 'utf8');

    const policies = options.skipBrowser ? '' : imagePolicies(originalHtml);
    // An inline-only download must still be checked as data: images, not as staged files.
    let view = policies && staged ? projectPreviewLocal(originalHtml, entryPath, assets, styles).html : projected.html;
    if (policies) view = view.replace(/<head(?:[^">]|"[^"]*")*>/, head => head + policies);
    const browser: PreviewCheckBrowserResult = options.skipBrowser
      ? { rendered: false, desktopTiles: [], mobileTiles: [], brokenImages: [], mobileOverflowPx: null }
      : await (options.renderBrowser ?? renderPreviewWithPlaywright)(effectiveFolder, entryPath, view, outDir);

    let refComparison: PreviewCheckRefComparison | undefined, refMeta: Record<string, unknown> | undefined;
    if (options.refDir) {
      const refDir = path.resolve(localFileName(options.refDir)), names: string[] = [];
      if ((await lstat(refDir)).isSymbolicLink()) throw new Error('Choose the reference folder itself, not a symbolic link.');
      for await (const e of await opendir(refDir)) if (e.isFile()) names.push(e.name);
      names.sort();
      const desktopRefs = names.filter(n => /^ref-desktop-.*\.(?:jpg|jpeg|png|webp)$/i.test(n)).map(n => path.join(refDir, n));
      const mobileRefs = names.filter(n => /^ref-mobile-.*\.(?:jpg|jpeg|png|webp)$/i.test(n)).map(n => path.join(refDir, n));
      refComparison = {
        refDir, desktopRefs, mobileRefs,
        desktopPairs: buildHeightPairs(browser.desktopTiles, desktopRefs, DESKTOP_TILE_HEIGHT),
        mobilePairs: buildHeightPairs(browser.mobileTiles, mobileRefs, PHONE_TILE_HEIGHT),
      };
      if (names.includes('meta.json')) refMeta = await readLocalJson(path.join(refDir, 'meta.json'), 1024 * 1024) as Record<string, unknown>;
    }

    const imageParity = await inspectLocalImageParity(effectiveFolder, entryPath, effectiveHtml, assets);
    const failedChecks = [
      ...auditReport.checks.filter(c => c.status === 'fail').map(c => `${c.title}: ${c.detail}`),
      ...imageParity.fails,
    ];
    const warnChecks = [
      ...auditReport.checks.filter(c => c.status === 'warn').map(c => `${c.title}: ${c.detail}`),
      ...imageParity.warns,
    ];
    const { passed, verdict } = computePreviewVerdict(projected, browser, failedChecks);
    const runRecordPath = path.join(outDir, 'run-record.json');
    const audit = { score: auditReport.score, grade: auditReport.grade, summary: auditReport.summary, metrics: auditReport.metrics, failedChecks, warnChecks };
    await writeFile(runRecordPath, JSON.stringify({
      schemaVersion: 1, checkedAt: new Date().toISOString(), folder, entryPath, originalUntouched: true,
      writerMode: options.writerMode ?? 'session-included',
      ...(refMeta ? { sourceUrl: refMeta.sourceUrl ?? null, sourceCaptureJobId: refMeta.captureJobId ?? null } : {}),
      passed, verdict, stylesIncomplete: projected.stylesIncomplete, warnings: projected.warnings, browser, preflight, audit, ...(refComparison ? { refComparison } : {}),
    }, null, 2) + '\n', 'utf8');
    return { passed, verdict, folder, entryPath, outDir, originalUntouched: true, runRecordPath, stylesIncomplete: projected.stylesIncomplete, warnings: projected.warnings, browser, preflight, audit, ...(refComparison ? { refComparison } : {}) };
  } finally {
    await staged?.cleanup();
  }
}
