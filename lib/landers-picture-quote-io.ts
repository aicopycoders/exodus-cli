import { createHash } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { apiGetDashboard } from './client.js';
import * as api from './landers-api.js';
import { localFileName, readLocalJson } from './landers-local-file.js';
import type { CliImageModel, SavedCliImageModel } from './landers-model-flags.js';
import type {
  LanderPictureAspect, LanderPictureKind, LanderPictureSlotSpec,
  PictureQuoteProgressLedger, SlotDispatchPayload, SlotPollStatus,
} from './landers-picture-quote.js';

export const LANDER_PICTURE_ASPECTS = ['1:1', '16:9', '9:16', '4:3', '3:4', '4:5', '3:2', '2:3'] as const;
export const LANDER_PICTURE_KINDS = ['packshot', 'editorial', 'lifestyle', 'diagram', 'portrait', 'texture'] as const;

export const LANDER_PICTURE_KIE_SLUGS: Readonly<Record<Exclude<SavedCliImageModel, 'auto'>, { t2i: string; i2i: string }>> = {
  flare: { t2i: 'gpt-image-2-6/flare-text-to-image', i2i: 'gpt-image-2-6/flare-image-to-image' },
  'gpt-image-2.5': { t2i: 'gpt-image-2-5-flare-text-to-image', i2i: 'gpt-image-2-5-flare-image-to-image' },
  'gpt-image-2.5-sunburst': { t2i: 'gpt-image-2-5-sunburst-text-to-image', i2i: 'gpt-image-2-5-sunburst-image-to-image' },
  'nano-banana-2-1': { t2i: 'nano-banana-2-1', i2i: 'nano-banana-2-1' },
  'nano-banana-2': { t2i: 'nano-banana-2', i2i: 'nano-banana-2' },
  'nano-banana-pro': { t2i: 'nano-banana-pro', i2i: 'nano-banana-pro' },
  seedream: { t2i: 'seedream/5-5-text-to-image', i2i: 'seedream/5-5-image-to-image' },
};

export function pricedPictureModel(model: SavedCliImageModel): Exclude<SavedCliImageModel, 'auto'> {
  return model === 'auto' ? 'flare' : model;
}

/**
 * The most one 1K picture can cost, in micro-USD: a base plus a price per reference.
 * The published CLI cannot import from outside its own folder, so this repeats landers/contracts/picture-models.ts;
 * tests/landers/picture-model-cli.test.ts fails when the two differ.
 */
const CLI_PICTURE_PRICES: Readonly<Record<CliImageModel, { base: number; perReference: number }>> = {
  flare: { base: 93_123, perReference: 33_000 },
  'gpt-image-2.5': { base: 30_000, perReference: 0 },
  'gpt-image-2.5-sunburst': { base: 30_000, perReference: 0 },
  'nano-banana-2-1': { base: 20_000, perReference: 0 },
  'nano-banana-2': { base: 40_000, perReference: 0 },
  'nano-banana-pro': { base: 90_000, perReference: 0 },
  seedream: { base: 18_000, perReference: 7_200 },
};

export function cliPicturePriceMicros(model: SavedCliImageModel, references: number): number {
  if (references > 4) throw new api.LandersCliError('Choose up to 4 reference photos per image.', { code: 'INVALID_PICTURE_SPEC' });
  const { base, perReference } = CLI_PICTURE_PRICES[pricedPictureModel(model)];
  return base + references * perReference;
}

export function pictureOrderModel(model: SavedCliImageModel, references: number): string {
  return LANDER_PICTURE_KIE_SLUGS[pricedPictureModel(model)][references > 0 ? 'i2i' : 't2i'];
}

const FORBIDDEN_AD_CHROME_FIELDS = ['adType', 'adTypes', 'quantities', 'template', 'templateSlug', 'headlineOverlay', 'adCopy'];
const MAX_BATCH_SLOTS = 24;
const MAX_DOWNLOAD_BYTES = 25 * 1024 * 1024;
const POLL_INTERVAL_MS = 3_000;

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

/** Extracts a readable error message from string or nested `{ error: { code, message } }` API bodies (never "[object Object]"). */
export function extractApiErrorMessage(data: unknown, fallback: string): string {
  if (typeof data === 'string' && data.trim()) return data.trim();
  if (!isPlainObject(data)) return fallback;
  const errField = data.error;
  if (typeof errField === 'string' && errField.trim()) return errField.trim();
  if (isPlainObject(errField)) {
    const msg = typeof errField.message === 'string' ? errField.message.trim() : '';
    const code = typeof errField.code === 'string' ? errField.code.trim() : '';
    if (msg && code) return `${code}: ${msg}`;
    if (msg) return msg;
    if (code) return code;
  }
  if (typeof data.message === 'string' && data.message.trim()) return data.message.trim();
  return fallback;
}

/** Canonical SHA-256 fingerprint of a picture order plan (model + slots) to detect reused keys with changed plans. */
export function computePicturePlanHash(slots: readonly LanderPictureSlotSpec[], imageModel: SavedCliImageModel): string {
  return createHash('sha256').update(JSON.stringify({
    imageModel,
    slots: slots.map(s => ({ id: s.id, kind: s.kind, prompt: s.prompt, aspect: s.aspect, refs: s.refs ?? [] })),
  })).digest('hex');
}

/** Deterministic per-slot idempotency key bounded to 8–100 chars. */
export function buildSlotIdempotencyKey(requestKey: string, slotId: string): string {
  const direct = `${requestKey}:${slotId}`;
  if (direct.length >= 8 && direct.length <= 100) return direct;
  const hash = createHash('sha256').update(direct).digest('hex').slice(0, 32);
  return `${requestKey.slice(0, 60)}:${hash}`;
}

export function resolveSafeOutFile(outRoot: string, rawOutFile: string): string {
  const trimmed = rawOutFile.trim();
  if (!trimmed || path.isAbsolute(trimmed) || /[\u0000-\u001f\\]/.test(trimmed)) {
    throw new api.LandersCliError(`Invalid outFile "${rawOutFile}": must be a relative path inside the output folder.`, { code: 'INVALID_OUT_FILE' });
  }
  const resolvedRoot = path.resolve(outRoot);
  const resolved = path.resolve(resolvedRoot, trimmed);
  if (resolved === resolvedRoot || !resolved.startsWith(resolvedRoot + path.sep)) {
    throw new api.LandersCliError(`outFile "${rawOutFile}" escapes output directory "${resolvedRoot}".`, { code: 'OUT_FILE_OUTSIDE_DIR' });
  }
  return resolved;
}

export function parsePictureSlotsSpec(raw: unknown): LanderPictureSlotSpec[] {
  const list = Array.isArray(raw) ? raw : isPlainObject(raw) && Array.isArray(raw.slots) ? raw.slots : null;
  if (!list || list.length === 0) {
    throw new api.LandersCliError('Spec JSON must be a non-empty array of images (or { "slots": [...] }).', { code: 'INVALID_PICTURE_SPEC' });
  }
  if (list.length > MAX_BATCH_SLOTS) {
    throw new api.LandersCliError(`Image batch supports at most ${MAX_BATCH_SLOTS} images per order (got ${list.length}).`, { code: 'TOO_MANY_SLOTS' });
  }
  const seen = new Set<string>();
  return list.map((item, idx) => {
    if (!isPlainObject(item)) throw new api.LandersCliError(`Image #${idx + 1} must be a JSON object.`, { code: 'INVALID_PICTURE_SPEC' });
    for (const forbidden of FORBIDDEN_AD_CHROME_FIELDS) {
      if (forbidden in item) {
        throw new api.LandersCliError(
          `Image #${idx + 1} includes "${forbidden}". Lander image orders generate clean photography/editorial images with zero ad-template chrome.`,
          { code: 'AD_CHROME_NOT_ALLOWED' },
        );
      }
    }
    const id = typeof item.id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(item.id.trim()) ? item.id.trim() : '';
    if (!id) throw new api.LandersCliError(`Image #${idx + 1} needs a clean alphanumeric "id".`, { code: 'INVALID_PICTURE_SPEC' });
    if (seen.has(id)) throw new api.LandersCliError(`Duplicate image id "${id}".`, { code: 'DUPLICATE_SLOT_ID' });
    seen.add(id);

    const prompt = typeof item.prompt === 'string' ? item.prompt.trim() : '';
    if (!prompt || prompt.length > 4_000) {
      throw new api.LandersCliError(`Image "${id}" needs a non-empty "prompt" (up to 4,000 characters).`, { code: 'INVALID_PICTURE_SPEC' });
    }
    const rawKind = item.kind === undefined ? 'editorial' : String(item.kind).trim().toLowerCase();
    if (!(LANDER_PICTURE_KINDS as readonly string[]).includes(rawKind)) {
      throw new api.LandersCliError(`Image "${id}" kind must be one of: ${LANDER_PICTURE_KINDS.join(', ')}.`, { code: 'INVALID_PICTURE_SPEC' });
    }
    const rawAspect = item.aspect === undefined ? '4:3' : String(item.aspect).trim();
    if (!(LANDER_PICTURE_ASPECTS as readonly string[]).includes(rawAspect)) {
      throw new api.LandersCliError(`Image "${id}" aspect must be one of: ${LANDER_PICTURE_ASPECTS.join(', ')}.`, { code: 'INVALID_PICTURE_SPEC' });
    }
    const outFile = typeof item.outFile === 'string' && item.outFile.trim() ? item.outFile.trim() : undefined;
    const refs = Array.isArray(item.refs) ? item.refs.filter((r): r is string => typeof r === 'string' && Boolean(r.trim())) : undefined;
    return { id, kind: rawKind as LanderPictureKind, prompt, aspect: rawAspect as LanderPictureAspect, ...(outFile ? { outFile } : {}), ...(refs?.length ? { refs } : {}) };
  });
}

/** Preserve released direct orders' 3:4 frame and idempotency keys. Both new Bananas accept native 4:5. */
export function directPictureAspect(aspect: LanderPictureAspect, model: SavedCliImageModel): LanderPictureAspect {
  return aspect === '4:5' && model !== 'nano-banana-2-1' && model !== 'nano-banana-2' ? '3:4' : aspect;
}

export function buildSlotRequestBody(
  slot: LanderPictureSlotSpec,
  meta: { workspaceId: string; imageModel: SavedCliImageModel; requestKey: string; perSlotCapMicros: number; remainingCapMicros: number },
): SlotDispatchPayload {
  const hasRefs = Boolean(slot.refs?.length);
  const model = pictureOrderModel(meta.imageModel, slot.refs?.length ?? 0);
  const idempotencyKey = buildSlotIdempotencyKey(meta.requestKey, slot.id);
  const exactPrompt = slot.prompt.trim();
  return {
    workspaceId: meta.workspaceId,
    engine: hasRefs ? 'ref-match' : 'native',
    ...(hasRefs ? { referenceImageIds: slot.refs, subject: exactPrompt } : { steering: exactPrompt }),
    directPrompt: true,
    aspectRatio: directPictureAspect(slot.aspect, meta.imageModel),
    variations: 1,
    name: `Lander: ${slot.id}`,
    model,
    imageModel: meta.imageModel,
    idempotencyKey,
    maxCostMicros: meta.perSlotCapMicros,
    remainingMaxSpendMicros: meta.remainingCapMicros,
  };
}

function assertSafeDownloadUrl(raw: string): URL {
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error('Invalid generated image link.'); }
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (url.username || url.password || !(url.protocol === 'https:' || (url.protocol === 'http:' && local))) {
    throw new Error('Refusing unsafe generated image link.');
  }
  return url;
}

export async function defaultDownloadImage(rawUrl: string): Promise<Uint8Array> {
  const url = assertSafeDownloadUrl(rawUrl);
  const res = await fetch(url, { credentials: 'omit', redirect: 'error' });
  if (!res.ok || !res.body) throw new Error(`Image download failed (HTTP ${res.status}).`);
  const declared = Number(res.headers.get('content-length') ?? 0);
  if (declared > MAX_DOWNLOAD_BYTES) throw new Error('Generated image exceeds 25 MB download limit.');
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value?.byteLength) continue;
      total += value.byteLength;
      if (total > MAX_DOWNLOAD_BYTES) { await reader.cancel().catch(() => undefined); throw new Error('Generated image exceeds 25 MB download limit.'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return new Uint8Array(Buffer.concat(chunks, total));
}

export async function defaultPollRun(runId: string, timeoutMs: number): Promise<SlotPollStatus> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const res = await apiGetDashboard<SlotPollStatus & { error?: unknown }>(`/api/creative-suite/runs/${encodeURIComponent(runId)}`, { poll: true });
    if (!res.ok) throw new api.LandersCliError(extractApiErrorMessage(res.data, `Could not poll image run ${runId} (HTTP ${res.status}).`), { code: 'PICTURE_POLL_FAILED' });
    if (res.data.isTerminal || res.data.status === 'completed' || res.data.status === 'complete' || res.data.status === 'failed' || res.data.status === 'error' || res.data.status === 'cancelled' || res.data.status === 'canceled') {
      return res.data;
    }
    if (Date.now() >= deadline) {
      throw new api.LandersCliError(`Timed out waiting for image run ${runId} to finish. Re-run with the same --request-key to resume without re-ordering.`, { code: 'PICTURE_POLL_TIMEOUT' });
    }
    await new Promise<void>(r => setTimeout(r, POLL_INTERVAL_MS));
  }
}

export async function persistLedger(progressPath: string, ledger: PictureQuoteProgressLedger): Promise<void> {
  ledger.updatedAt = new Date().toISOString();
  await mkdir(path.dirname(progressPath), { recursive: true });
  const tmpPath = `${progressPath}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(tmpPath, JSON.stringify(ledger, null, 2) + '\n', 'utf8');
  await rename(tmpPath, progressPath);
}

export async function loadExistingLedger(progressPath: string, requestKey: string): Promise<PictureQuoteProgressLedger | null> {
  // Only a missing ledger means there is no earlier order. Don't spend again on an unreadable receipt.
  if (!lstatSync(localFileName(progressPath), { throwIfNoEntry: false })) return null;
  const parsed = await readLocalJson(progressPath, 1024 * 1024);
  if (!isPlainObject(parsed) || parsed.schemaVersion !== 1 || !isPlainObject(parsed.slots)) {
    throw new Error('Could not read image order progress. Check the saved receipt before ordering again.');
  }
  if (parsed.requestKey === requestKey) return parsed as PictureQuoteProgressLedger;
  return null;
}
