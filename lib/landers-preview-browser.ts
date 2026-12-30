import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { readLocalBytes } from './landers-local-file.js';
import { MEASURE_OVERLAP } from './landers-preview-overlap.js';
import { UPLOAD_LIMITS } from './landers-upload-archive.js';
import { checkFolders } from './read-bytes.js';

export const DESKTOP_TILE_WIDTH = 1280;
export const DESKTOP_TILE_HEIGHT = 1500;
export const TABLET_TILE_WIDTH = 768;
export const TABLET_TILE_HEIGHT = 1400;
export const PHONE_TILE_WIDTH = 390;
export const PHONE_TILE_HEIGHT = 1400;

const MIME_BY_EXT: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.avif': 'image/avif', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.ttf': 'font/ttf', '.otf': 'font/otf', '.mp4': 'video/mp4', '.webm': 'video/webm',
};

export type TileSliceRect = { x: number; y: number; width: number; height: number; index: number };
export type RenderedTileInfo = { path: string; index: number; yStart: number; yEnd: number; width: number; height: number };

export type PreviewCheckBrowserResult = {
  rendered: boolean;
  overlap?: { checked: boolean; issues: string[] };
  browserSource?: string;
  installHint?: string;
  error?: string;
  desktopHeightPx?: number;
  tabletHeightPx?: number;
  mobileHeightPx?: number;
  desktopScreenshot?: string;
  tabletScreenshot?: string;
  mobileScreenshot?: string;
  desktopTiles: RenderedTileInfo[];
  tabletTiles?: RenderedTileInfo[];
  mobileTiles: RenderedTileInfo[];
  brokenImages: string[];
  tabletOverflowPx?: number | null;
  mobileOverflowPx: number | null;
  flattenedStickyCount?: number;
};

interface PwPage {
  goto(url: string, opts: { waitUntil: 'load'; timeout: number }): Promise<unknown>;
  evaluate<R>(fn: string): Promise<R>;
  screenshot(opts: { path: string; type?: 'png' | 'jpeg'; quality?: number; fullPage: boolean; clip?: { x: number; y: number; width: number; height: number } }): Promise<Buffer>;
}
interface PwContext { newPage(): Promise<PwPage>; close(): Promise<void> }
interface PwBrowser { newContext(opts: Record<string, unknown>): Promise<PwContext>; close(): Promise<void> }
interface PwChromium { launch(opts?: Record<string, unknown>): Promise<PwBrowser> }

/** Computes fixed-height clip rectangles covering 100% of totalHeight with no artificial height cutoff. */
export function computeTileSlices(totalHeight: number, width: number, sliceHeight: number): TileSliceRect[] {
  const safeHeight = Math.max(1, Math.ceil(totalHeight));
  const out: TileSliceRect[] = [];
  for (let y = 0, index = 1; y < safeHeight; y += sliceHeight, index++) {
    out.push({ x: 0, y, width, height: Math.min(sliceHeight, safeHeight - y), index });
  }
  return out;
}

/** Safely decodes a URL pathname without crashing on literal '%' characters like "50% off.png". */
export function safeDecodeRequestPath(rawUrl: string): string {
  const withoutQuery = rawUrl.split('?', 1)[0] ?? '/';
  const trimmed = withoutQuery.replace(/^\/+/, '');
  try { return decodeURIComponent(trimmed); } catch { return trimmed; }
}

/** Encodes a relative local asset path segment-by-segment for safe browser URL fetching. */
export function encodeAssetUrlPath(relPath: string): string {
  return '/' + relPath.split('/').map(seg => encodeURIComponent(seg)).join('/');
}

function installedPlaywrightCoreVersion(): string {
  try {
    const req = createRequire(import.meta.url);
    const pkg = req('playwright-core/package.json') as { version?: string };
    return pkg?.version?.trim() || '1.58.2';
  } catch {
    return '1.58.2';
  }
}

export function missingBrowserInstallCommand(): string {
  return `npx playwright-core@${installedPlaywrightCoreVersion()} install chromium`;
}

function candidateSystemBrowserPaths(): string[] {
  if (process.platform === 'darwin') {
    return [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    ];
  }
  if (process.platform === 'win32') {
    const pf = process.env['PROGRAMFILES'] ?? 'C:\\Program Files';
    const pf86 = process.env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)';
    return [
      path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    ];
  }
  return ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/microsoft-edge', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
}

function isMissingBrowserError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /executable doesn't exist|cannot find.*browser|failed to find|not found|ENOENT|channel .* is not installed|distribution .* is not found/i.test(msg);
}

async function launchLocalBrowser(chromium: PwChromium): Promise<{ browser: PwBrowser; source: string }> {
  const attempts: Array<{ label: string; opts: Record<string, unknown> }> = [
    { label: 'chrome', opts: { headless: true, channel: 'chrome' } },
    { label: 'msedge', opts: { headless: true, channel: 'msedge' } },
    ...candidateSystemBrowserPaths().filter(p => existsSync(p)).map(p => ({ label: path.basename(p), opts: { headless: true, executablePath: p } })),
    { label: 'playwright-chromium', opts: { headless: true } },
  ];
  let lastError: unknown;
  for (const attempt of attempts) {
    try {
      const browser = await chromium.launch(attempt.opts);
      return { browser, source: attempt.label };
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError ?? new Error('No Chromium-based browser available.');
}

export const FLATTEN_STICKY_SCRIPT = `(() => {
  let count = 0;
  for (const el of document.querySelectorAll('*')) {
    const pos = getComputedStyle(el).position;
    if (pos === 'fixed' || pos === 'sticky') {
      el.style.setProperty('position', 'static', 'important');
      count++;
    }
  }
  return count;
})()`;

const MEASURE_DESKTOP_PRE_FLATTEN = '({ broken: Array.from(document.images).filter(i => !i.complete || i.naturalWidth === 0).map(i => i.getAttribute("src") || i.alt || "(empty src)") })';
const measureOverflowPreFlatten = (width: number) =>
  `({ overflow: Math.max(0, Math.round(document.documentElement.scrollWidth - ${width})), broken: Array.from(document.images).filter(i => !i.complete || i.naturalWidth === 0).map(i => i.getAttribute("src") || i.alt || "(empty src)") })`;
const MEASURE_HEIGHT_SCRIPT = (minHeight: number) =>
  `Math.max(${minHeight}, Math.ceil(Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)))`;

/** Check the real layout before flattening fixed/sticky bars for screenshots. */
export async function captureViewportMetricsAndTiles(
  page: PwPage,
  opts: {
    url: string;
    outDir: string;
    prefix: 'desktop' | 'tablet' | 'phone';
    width: number;
    minHeight: number;
    tileHeight: number;
    measureOverflow: boolean;
    fullScreenshotName: string;
    clipFullScreenshot?: boolean;
  },
): Promise<{
  height: number;
  broken: string[];
  overflow: number | null;
  flattenedCount: number;
  overlaps: string[];
  overlapChecked: boolean;
  tiles: RenderedTileInfo[];
  fullScreenshot?: string;
}> {
  await page.goto(opts.url, { waitUntil: 'load', timeout: 30_000 });
  await page.evaluate('document.fonts && document.fonts.ready').catch(() => undefined);

  // Measure broken images and overflow on the REAL unmodified layout BEFORE flattening sticky/fixed bars.
  let broken: string[] = [];
  let overflow: number | null = null;
  if (opts.measureOverflow) {
    const pre = await page.evaluate<{ overflow: number; broken: string[] }>(measureOverflowPreFlatten(opts.width));
    overflow = pre.overflow;
    broken = pre.broken;
  } else {
    const pre = await page.evaluate<{ broken: string[] }>(MEASURE_DESKTOP_PRE_FLATTEN);
    broken = pre.broken;
  }

  // Flatten fixed/sticky bars ONLY after measurements, strictly for clean tile screenshots.
  let overlaps: string[] = [];
  let overlapChecked = false;
  try {
    const measured = await page.evaluate<string[]>(MEASURE_OVERLAP);
    if (Array.isArray(measured)) {
      overlaps = measured;
      overlapChecked = true;
    }
  } catch {
    overlapChecked = false;
  }
  const flattenedCount = await page.evaluate<number>(FLATTEN_STICKY_SCRIPT).catch(() => 0);
  const height = await page.evaluate<number>(MEASURE_HEIGHT_SCRIPT(opts.minHeight));

  const tiles: RenderedTileInfo[] = [];
  for (const rect of computeTileSlices(height, opts.width, opts.tileHeight)) {
    const tilePath = path.join(opts.outDir, `${opts.prefix}-${String(rect.index).padStart(2, '0')}.jpg`);
    await page.screenshot({ path: tilePath, type: 'jpeg', quality: 82, fullPage: true, clip: { x: rect.x, y: rect.y, width: rect.width, height: rect.height } });
    tiles.push({ path: tilePath, index: rect.index, yStart: rect.y, yEnd: rect.y + rect.height, width: rect.width, height: rect.height });
  }
  let fullScreenshot: string | undefined;
  if (height <= 16_000) {
    fullScreenshot = path.join(opts.outDir, opts.fullScreenshotName);
    await page.screenshot({
      path: fullScreenshot,
      fullPage: true,
      ...(opts.clipFullScreenshot ? { clip: { x: 0, y: 0, width: opts.width, height } } : {}),
    }).catch(() => { fullScreenshot = undefined; });
  }
  return { height, broken, overflow, flattenedCount, overlaps, overlapChecked, tiles, fullScreenshot };
}

export async function renderPreviewWithPlaywright(
  folder: string, entryPath: string, sanitizedHtml: string, outDir: string,
): Promise<PreviewCheckBrowserResult> {
  let chromium: PwChromium | undefined;
  try {
    const mod = (await import('playwright-core' as string).catch(() => import('playwright' as string))) as { chromium?: PwChromium; default?: { chromium?: PwChromium } };
    chromium = mod?.chromium ?? mod?.default?.chromium;
  } catch { chromium = undefined; }
  if (!chromium) {
    return { rendered: false, installHint: missingBrowserInstallCommand(), error: 'playwright-core module could not be loaded.', desktopTiles: [], mobileTiles: [], brokenImages: [], mobileOverflowPx: null };
  }

  const server = createServer(async (req, res) => {
    const reqPath = safeDecodeRequestPath(req.url ?? '/');
    if (!reqPath || reqPath === entryPath) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; base-uri 'none'; form-action 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; media-src 'self'" });
      res.end(sanitizedHtml);
      return;
    }
    const resolved = path.resolve(folder, reqPath);
    if (!resolved.startsWith(folder + path.sep)) { res.writeHead(403).end(); return; }
    try {
      checkFolders(path.dirname(resolved));
      const bytes = await readLocalBytes(resolved, UPLOAD_LIMITS.fileBytes, { allowEmpty: true });
      if (!res.headersSent) res.writeHead(200, { 'Content-Type': MIME_BY_EXT[path.extname(resolved).toLowerCase()] ?? 'application/octet-stream' }).end(bytes);
    } catch {
      if (!res.headersSent) res.writeHead(404).end();
    }
  });

  let browser: PwBrowser | undefined;
  let browserSource: string | undefined;
  try {
    await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/${encodeURIComponent(entryPath)}`;
    const launched = await launchLocalBrowser(chromium);
    browser = launched.browser;
    browserSource = launched.source;
    const broken = new Set<string>();

    // Desktop (1280px) full-height capture sliced into numbered 1280x1500 tiles (no cutoff).
    const dCtx = await browser.newContext({ viewport: { width: DESKTOP_TILE_WIDTH, height: 800 }, deviceScaleFactor: 1 });
    const dPage = await dCtx.newPage();
    const d = await captureViewportMetricsAndTiles(dPage, {
      url, outDir, prefix: 'desktop', width: DESKTOP_TILE_WIDTH, minHeight: 800,
      tileHeight: DESKTOP_TILE_HEIGHT, measureOverflow: false, fullScreenshotName: 'preview-desktop.png',
    });
    d.broken.forEach(s => broken.add(s));
    await dCtx.close();

    // Tablet (768px) capture is best-effort/optional — never let a tablet capture failure discard desktop & phone screenshots.
    let t: Awaited<ReturnType<typeof captureViewportMetricsAndTiles>> | undefined;
    try {
      const tCtx = await browser.newContext({ viewport: { width: TABLET_TILE_WIDTH, height: 1024 }, isMobile: false, hasTouch: true, deviceScaleFactor: 1 });
      try {
        const tPage = await tCtx.newPage();
        t = await captureViewportMetricsAndTiles(tPage, {
          url, outDir, prefix: 'tablet', width: TABLET_TILE_WIDTH, minHeight: 1024,
          tileHeight: TABLET_TILE_HEIGHT, measureOverflow: true, fullScreenshotName: 'preview-tablet.png', clipFullScreenshot: true,
        });
        t.broken.forEach(s => broken.add(s));
      } finally {
        await tCtx.close().catch(() => undefined);
      }
    } catch {
      t = undefined;
    }

    // Phone (390px) full-height capture: isMobile:false + hasTouch:true prevents viewport auto-scaling from hiding overflow.
    const mCtx = await browser.newContext({ viewport: { width: PHONE_TILE_WIDTH, height: 844 }, isMobile: false, hasTouch: true, deviceScaleFactor: 1 });
    const mPage = await mCtx.newPage();
    const m = await captureViewportMetricsAndTiles(mPage, {
      url, outDir, prefix: 'phone', width: PHONE_TILE_WIDTH, minHeight: 844,
      tileHeight: PHONE_TILE_HEIGHT, measureOverflow: true, fullScreenshotName: 'preview-mobile.png', clipFullScreenshot: true,
    });
    m.broken.forEach(s => broken.add(s));
    await mCtx.close();

    const flattenedStickyCount = Math.max(d.flattenedCount, t?.flattenedCount ?? 0, m.flattenedCount);
    return {
      rendered: true, browserSource, desktopHeightPx: d.height,
      overlap: {
        checked: d.overlapChecked && Boolean(t?.overlapChecked) && m.overlapChecked,
        issues: [
          ...d.overlaps.map(issue => `Desktop (${DESKTOP_TILE_WIDTH}px): ${issue}`),
          ...(t ? t.overlaps.map(issue => `Tablet (${TABLET_TILE_WIDTH}px): ${issue}`) : []),
          ...m.overlaps.map(issue => `Phone (${PHONE_TILE_WIDTH}px): ${issue}`),
        ],
      },
      ...(t ? { tabletHeightPx: t.height } : {}),
      mobileHeightPx: m.height,
      ...(d.fullScreenshot ? { desktopScreenshot: d.fullScreenshot } : {}),
      ...(t?.fullScreenshot ? { tabletScreenshot: t.fullScreenshot } : {}),
      ...(m.fullScreenshot ? { mobileScreenshot: m.fullScreenshot } : {}),
      desktopTiles: d.tiles,
      ...(t ? { tabletTiles: t.tiles } : {}),
      mobileTiles: m.tiles, brokenImages: [...broken],
      ...(t ? { tabletOverflowPx: t.overflow } : {}),
      mobileOverflowPx: m.overflow,
      flattenedStickyCount,
    };
  } catch (err) {
    const missing = isMissingBrowserError(err);
    const msg = err instanceof Error ? err.message : String(err);
    return {
      rendered: false,
      ...(missing ? { installHint: missingBrowserInstallCommand() } : { error: msg }),
      desktopTiles: [], mobileTiles: [], brokenImages: [], mobileOverflowPx: null,
    };
  } finally {
    await browser?.close().catch(() => undefined);
    await new Promise<void>(r => server.close(() => r()));
  }
}
