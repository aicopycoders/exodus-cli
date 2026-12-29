import { brandFlags, brandHelp, swipePicks } from './landers-brand-choices.js';
import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, mkdtemp, rm, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { apiGetDashboard } from './client.js';
import { normalizeBrandSlug } from './command-brand.js';
import * as api from './landers-api.js';
import { runSwipeCapture } from './landers-swipe-capture.js';
import { publishLocalFile } from './landers-local-file.js';
import { checkFolders, requireLocalPath } from './read-bytes.js';

export const swipePullSwitches = {
  'swipe-pull': ['out', 'brand', ...brandFlags, 'brand-photos', 'request-key', 'timeout', 'json'],
};

export const swipePullHelp = `  exodus landers swipe-pull LINK-OR-ID --out FOLDER [--brand ID] [--brand-photos|--no-brand-photos] [--request-key KEY] [--timeout SECONDS] [--json]
${brandHelp}
      Capture a public link (free) or pull an existing capture into a local reference kit without replacing existing files:
      ref-desktop-*.jpg, ref-mobile-*.jpg, telemetry.json, tokens.json, copy.md, images.json, meta.json.`;

const MAX_TILE_BYTES = 10 * 1024 * 1024;
const SAFE_FILENAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}$/;

export type SwipePullTile = {
  filename: string;
  url: string;
  size: number;
  sha256: string;
  contentType: string;
};

export type SwipePullImageEntry = {
  path: string;
  contentType: string;
  size: number;
  sha256: string;
  url?: string;
};

export type SwipePullPayload = {
  jobId: string;
  sessionId: string;
  pageId: string;
  versionId: string;
  sourceUrl: string;
  sourceHash: string;
  detectedProfile?: unknown;
  desktopTiles: SwipePullTile[];
  mobileTiles: SwipePullTile[];
  expectedDesktopTileCount?: number;
  expectedMobileTileCount?: number;
  telemetry: Record<string, unknown>;
  tokens: Record<string, unknown>;
  copyMarkdown: string;
  images: SwipePullImageEntry[];
  error?: string;
};

export type SwipePullResult = {
  outDir: string;
  captureJobId: string;
  sessionId: string;
  pageId: string;
  versionId: string;
  sourceUrl: string;
  sourceHash: string;
  desktopTiles: string[];
  mobileTiles: string[];
  files: string[];
};

export type SwipePullOptions = {
  outDir: string;
  brand?: string;
  productId?: string;
  persona?: string;
  mechanism?: string;
  omitBrandImages?: boolean;
  requestKey?: string;
  pollOpts?: api.FollowOptions;
  /** Injectable hooks for offline unit testing. */
  fetchPull?: (jobId: string) => Promise<SwipePullPayload>;
  fetchTile?: (url: string) => Promise<Uint8Array>;
};

export function isSwipePullUrl(target: string): boolean {
  const trimmed = target.trim();
  return /^https?:\/\//i.test(trimmed) || /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(trimmed);
}

function assertSafeTileUrl(raw: string): URL {
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error('Invalid reference tile link.'); }
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (url.username || url.password || !(url.protocol === 'https:' || (url.protocol === 'http:' && local))) {
    throw new Error('Invalid reference tile link.');
  }
  return url;
}

async function downloadTileBytes(rawUrl: string): Promise<Uint8Array> {
  const url = assertSafeTileUrl(rawUrl);
  const res = await fetch(url, { credentials: 'omit', redirect: 'error' });
  if (!res.ok || !res.body) throw new Error(`Reference tile download failed (HTTP ${res.status}).`);
  const declared = Number(res.headers.get('content-length') ?? 0);
  if (declared > MAX_TILE_BYTES) throw new Error('Reference tile exceeds size limit.');
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value?.byteLength) continue;
      total += value.byteLength;
      if (total > MAX_TILE_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new Error('Reference tile exceeds size limit.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return new Uint8Array(Buffer.concat(chunks, total));
}

async function defaultFetchPull(jobId: string): Promise<SwipePullPayload> {
  const res = await apiGetDashboard<SwipePullPayload>(
    `/api/v2/landers/swipes/${encodeURIComponent(jobId)}/pull`,
  );
  if (!res.ok || !res.data || res.data.error) {
    const rawErr = res.data?.error;
    const msg = typeof rawErr === 'string' ? rawErr : `Could not pull capture ${jobId} (HTTP ${res.status}).`;
    throw new api.LandersCliError(msg, { code: 'SWIPE_PULL_FAILED', jobId, httpStatus: res.status || undefined });
  }
  return res.data;
}

export async function runSwipePull(target: string, options: SwipePullOptions): Promise<SwipePullResult> {
  const trimmed = target.trim();
  if (!trimmed) throw new Error('Provide a public link or an existing capture request ID.');
  const outDir = path.resolve(requireLocalPath(options.outDir));
  try { checkFolders(outDir); }
  catch { throw new Error('Choose a local reference folder without symbolic links.'); }

  let jobId = trimmed;
  if (isSwipePullUrl(trimmed)) {
    const ctx = await api.context();
    const ctxBrand = ctx.brands.find(b => b.id === ctx.workspaceId) ?? ctx.brands[0];
    const requestedBrand = options.brand?.trim();
    if (
      requestedBrand &&
      requestedBrand !== ctx.workspaceId &&
      (!ctxBrand?.slug || normalizeBrandSlug(requestedBrand) !== normalizeBrandSlug(ctxBrand.slug))
    ) {
      throw new api.LandersCliError(
        `Brand mismatch: --brand "${requestedBrand}" does not match the active Landers brand "${ctxBrand?.slug ?? ctxBrand?.name ?? ctx.workspaceId}".`,
        { code: 'BRAND_MISMATCH' },
      );
    }
    const workspaceId = ctx.workspaceId;
    const reqKey = options.requestKey?.trim() || `pull-${randomUUID().slice(0, 24)}`;
    if (!/^[\w-]{8,100}$/.test(reqKey)) {
      throw new api.LandersCliError('--request-key must be 8–100 letters, digits, underscores or hyphens.', { code: 'INVALID_REQUEST_KEY' });
    }
    const capture = await runSwipeCapture(
      {
        workspaceId,
        sourceUrl: trimmed,
        requestKey: reqKey,
        ...await swipePicks({ 'brand-photos': !options.omitBrandImages, ...(options.productId && { product: options.productId }),
          ...(options.persona && { persona: options.persona }), ...(options.mechanism && { mechanism: options.mechanism }) }, ctxBrand),
        ...(options.omitBrandImages ? { omitBrandImages: true } : {}),
        wait: true,
      },
      options.pollOpts,
    );
    jobId = capture.jobId;
  } else if (options.productId || options.persona || options.mechanism) {
    throw new Error('A saved capture already has its brand choices. Use a link to capture it again.');
  } else if (jobId.length > 128 || /[\s./\\:?#]/.test(jobId)) {
    throw new Error('Provide a valid public link or capture request ID.');
  }

  const payload = await (options.fetchPull ?? defaultFetchPull)(jobId);
  const desktopList = payload.desktopTiles ?? [];
  const mobileList = payload.mobileTiles ?? [];
  const expectedDesktop = payload.expectedDesktopTileCount;
  const expectedMobile = payload.expectedMobileTileCount;
  if (desktopList.length === 0 || mobileList.length === 0) {
    throw new api.LandersCliError(
      `Reference capture ${payload.jobId} is incomplete: missing desktop or phone pieces (${desktopList.length} desktop, ${mobileList.length} phone). Capture again before writing.`,
      { code: 'SWIPE_PULL_INCOMPLETE', jobId: payload.jobId },
    );
  }
  if (
    (expectedDesktop !== undefined && desktopList.length < expectedDesktop) ||
    (expectedMobile !== undefined && mobileList.length < expectedMobile)
  ) {
    throw new api.LandersCliError(
      `Reference capture ${payload.jobId} is partial: expected ${expectedDesktop ?? desktopList.length} desktop / ${expectedMobile ?? mobileList.length} phone pieces, received ${desktopList.length} desktop / ${mobileList.length} phone. Capture again before writing.`,
      { code: 'SWIPE_PULL_PARTIAL', jobId: payload.jobId },
    );
  }

  const fetchTile = options.fetchTile ?? downloadTileBytes;
  const parentDir = path.dirname(outDir);
  await mkdir(parentDir, { recursive: true });
  const stageDir = await mkdtemp(path.join(parentDir, `.${path.basename(outDir)}.tmp-`));

  const writtenNames: string[] = [];
  const desktopFiles: string[] = [];
  const mobileFiles: string[] = [];

  try {
    const saveTiles = async (tiles: readonly SwipePullTile[], destList: string[]) => {
      for (const tile of tiles) {
        if (!SAFE_FILENAME_RE.test(tile.filename) || tile.filename.includes('..')) {
          throw new Error(`Unsafe tile filename: ${tile.filename}`);
        }
        const bytes = await fetchTile(tile.url);
        if (!bytes.byteLength) {
          throw new api.LandersCliError(`Reference tile "${tile.filename}" downloaded empty (partial capture). Capture again.`, { code: 'SWIPE_PULL_PARTIAL', jobId: payload.jobId });
        }
        if (tile.size > 0 && bytes.byteLength !== tile.size) {
          throw new api.LandersCliError(`Reference tile "${tile.filename}" size mismatch (expected ${tile.size} B, got ${bytes.byteLength} B). Capture again.`, { code: 'SWIPE_PULL_PARTIAL', jobId: payload.jobId });
        }
        if (/^[a-f0-9]{64}$/i.test(tile.sha256) && createHash('sha256').update(bytes).digest('hex') !== tile.sha256.toLowerCase()) {
          throw new api.LandersCliError(`Reference tile "${tile.filename}" checksum mismatch (corrupt or partial download). Capture again.`, { code: 'SWIPE_PULL_PARTIAL', jobId: payload.jobId });
        }
        await writeFile(path.join(stageDir, tile.filename), bytes, { flag: 'wx' });
        destList.push(tile.filename);
        writtenNames.push(tile.filename);
      }
    };

    await saveTiles(desktopList, desktopFiles);
    await saveTiles(mobileList, mobileFiles);

    const sanitizedImages = (payload.images ?? []).map(({ path: p, contentType, size, sha256 }) => ({
      path: p, contentType, size, sha256,
    }));
    const meta = {
      schemaVersion: 1,
      sourceUrl: payload.sourceUrl,
      sourceHash: payload.sourceHash,
      captureJobId: payload.jobId,
      sessionId: payload.sessionId,
      pageId: payload.pageId,
      versionId: payload.versionId,
      detectedProfile: payload.detectedProfile ?? null,
      desktopTiles: desktopFiles,
      mobileTiles: mobileFiles,
      pulledAt: new Date().toISOString(),
    };

    const textOutputs: Array<[string, string]> = [
      ['telemetry.json', JSON.stringify(payload.telemetry ?? {}, null, 2) + '\n'],
      ['tokens.json', JSON.stringify(payload.tokens ?? {}, null, 2) + '\n'],
      ['copy.md', (payload.copyMarkdown ?? '').trimEnd() + '\n'],
      ['images.json', JSON.stringify(sanitizedImages, null, 2) + '\n'],
      ['meta.json', JSON.stringify(meta, null, 2) + '\n'],
    ];

    for (const [name, content] of textOutputs) {
      await writeFile(path.join(stageDir, name), content, { flag: 'wx' });
      writtenNames.push(name);
    }

    // Publish only complete files. A second pull must never replace a member's edited kit.
    try { checkFolders(outDir); }
    catch { throw new Error('Choose a local reference folder without symbolic links.'); }
    await mkdir(outDir, { recursive: true });
    let published = 0;
    try {
      for (const name of writtenNames) {
        await publishLocalFile(path.join(stageDir, name), path.join(outDir, name));
        published++;
      }
    } catch (error) {
      // Remove only our links, not another writer's replacements.
      for (let i = 0; i < published; i++) {
        const name = writtenNames[i]!, dest = path.join(outDir, name);
        const staged = await lstat(path.join(stageDir, name)), current = await lstat(dest).catch(() => undefined);
        if (current && current.dev === staged.dev && current.ino === staged.ino) await unlink(dest);
      }
      throw error;
    }
  } finally {
    await rm(stageDir, { recursive: true, force: true });
  }

  return {
    outDir,
    captureJobId: payload.jobId,
    sessionId: payload.sessionId,
    pageId: payload.pageId,
    versionId: payload.versionId,
    sourceUrl: payload.sourceUrl,
    sourceHash: payload.sourceHash,
    desktopTiles: desktopFiles,
    mobileTiles: mobileFiles,
    files: writtenNames.map(name => path.join(outDir, name)),
  };
}
