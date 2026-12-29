import { swipePicks } from '../../lib/landers-brand-choices.js';
import { randomUUID } from 'node:crypto';
import { apiPostDashboard } from '../../lib/client.js';
import { formatBrandFlagHint, normalizeBrandSlug } from '../../lib/command-brand.js';
import * as api from '../../lib/landers-api.js';
import { parseCliAdInFrontFlags, resolveCliAd } from '../../lib/landers-ad-in-front.js';
import { captureFields } from '../../lib/landers-capture-fields.js';
import { parseCliModelOverrides } from '../../lib/landers-model-flags.js';
import { micros, usd } from '../../lib/landers-money.js';
import {
  isAlreadyAdmittedMessage,
  isSwipeOpenAlreadyAdmitted,
  lookupJobByRequestKey,
  type RequestKeyJob,
} from '../../lib/landers-retry.js';
import { runSwipeCapture } from '../../lib/landers-swipe-capture.js';
import { option, QuotedLimit, type Flags } from './build-actions.js';
import { appendCliAdInFrontBridgeNote, parseCliSwipeLevelFlags } from './depth-and-mood.js';
import { buildCliSwipeDynamicNotes, parseCliSwipeDynamicInputFlags } from './swipe-inputs.js';
import { assertCliPublicSwipeUrl, type CliSwipeDepthLevel } from './swipe-profile.js';
import { savedSwipeFlags } from '../../lib/landers-swipe-source.js';

export async function runSwipeRun(sourceUrl: string | undefined, flags: Flags): Promise<string> {
  if (!sourceUrl || sourceUrl.startsWith('-')) {
    throw new api.LandersCliError(
      'Usage: exodus landers swipe-run LINK [--brand ID] [--level 1-5|L1-L5] [--mode copy|images|both] [--angle TEXT] [--ad-hook TEXT] --yes --max-spend USD [--no-wait] [--timeout SECONDS] [--json]',
      { code: 'INVALID_USAGE' },
    );
  }
  assertCliPublicSwipeUrl(sourceUrl);

  const rawMode = option(flags, 'mode')?.trim().toLowerCase();
  if (rawMode !== undefined && rawMode !== 'copy' && rawMode !== 'images' && rawMode !== 'both') {
    throw new api.LandersCliError('--mode must be one of: copy, images, both.', { code: 'INVALID_MODE' });
  }
  const apiMode: 'copy' | 'both' | undefined = rawMode === 'images' ? 'both' : rawMode;

  const offer = option(flags, 'offer');
  const offerUrlFlag = option(flags, 'offer-url');
  if (offer !== undefined && offerUrlFlag !== undefined && offer !== offerUrlFlag) {
    throw new api.LandersCliError('Conflicting --offer and --offer-url values.', { code: 'CONFLICTING_FLAGS' });
  }
  const offerUrl = offer ?? offerUrlFlag;

  const { swipeLevel, level } = parseCliSwipeLevelFlags(flags);
  if (level) throw Error('Use --level L1 to L5. For directed writing, use swipe-remake quote with --choices.');
  const modelOverrides = parseCliModelOverrides(flags);
  const dynamicInputs = parseCliSwipeDynamicInputFlags(flags);
  const adInFront = parseCliAdInFrontFlags(flags);
  const cap = option(flags, 'max-spend');
  const limit = cap === undefined ? undefined : micros(cap);
  const followOpts = api.followOptionsFromFlags(flags);

  const reqKeyFlag = option(flags, 'request-key');
  if (reqKeyFlag !== undefined && !/^[\w-]{8,100}$/.test(reqKeyFlag)) {
    throw new api.LandersCliError('--request-key must be 8–100 letters, digits, underscores or hyphens.', { code: 'INVALID_REQUEST_KEY' });
  }
  const baseKey = reqKeyFlag ?? randomUUID();
  const keyPrefix = baseKey.slice(0, 96);
  const captureKey = `${keyPrefix}-cap`;
  const remakeKey = `${keyPrefix}-rem`;
  const remakeJobLookupKey = `cli-remake:${remakeKey}`;
  console.error(`Request key: ${baseKey}. To resume without paying twice, repeat with --request-key ${baseKey}.`);

  const modeNote = rawMode === 'images'
    ? '[Swipe Mode: images] Focus remake on fresh brand-native images while keeping wording minimal.'
    : undefined;
  const userNotes = [modeNote, option(flags, 'notes')].filter(Boolean).join('\n\n') || undefined;
  const baseNotes = Object.keys(dynamicInputs).length > 0
    ? buildCliSwipeDynamicNotes(dynamicInputs, userNotes)
    : userNotes;
  const combinedNotes = appendCliAdInFrontBridgeNote(baseNotes, adInFront, Number.POSITIVE_INFINITY);
  if (combinedNotes !== undefined && combinedNotes.length > 4000) {
    throw new api.LandersCliError('Combined swipe inputs and --notes must be at most 4,000 characters.', { code: 'NOTES_TOO_LONG' });
  }

  const requestedBrand = option(flags, 'brand');
  const landersCtx = await api.context();
  const keyBrand = landersCtx.brands.find((b) => b.id === landersCtx.workspaceId) ?? landersCtx.brands[0];
  if (
    requestedBrand &&
    requestedBrand !== landersCtx.workspaceId &&
    (!keyBrand?.slug || normalizeBrandSlug(requestedBrand) !== normalizeBrandSlug(keyBrand.slug))
  ) {
    const keyLabel = keyBrand?.slug || keyBrand?.name || landersCtx.workspaceId;
    throw new api.LandersCliError(
      `Brand mismatch: --brand "${requestedBrand}" does not match the active Landers brand "${keyLabel}" (${landersCtx.workspaceId}).`,
      { code: 'BRAND_MISMATCH' },
    );
  }
  const workspaceId = landersCtx.workspaceId;
  const picked = await resolveCliAd(flags, workspaceId);
  const picks = await swipePicks(flags, keyBrand);
  const omitBrandImages = flags['brand-photos'] === false;
  const capture = await runSwipeCapture(
    { workspaceId, sourceUrl, requestKey: captureKey, saved: savedSwipeFlags(flags), ...picks, ...(omitBrandImages && { omitBrandImages: true }), wait: true },
    followOpts,
  );
  const pins = {
    workspaceId,
    sessionId: capture.sessionId,
    jobId: capture.jobId,
    pageId: capture.pageId!,
    versionId: capture.versionId!,
  };
  const steering = { ...(apiMode ? { mode: apiMode } : {}), ...(offerUrl ? { offerUrl } : {}) };
  const root = '/api/v2/landers/swipes/remake';

  const finishRemake = async (
    started: { jobId: string; status: api.Job['status']; telemetryComparison?: unknown },
    opts: { maxCostMicros?: number; swipeLevel?: CliSwipeDepthLevel; mode?: string; resumed?: boolean },
  ): Promise<string> => {
    const meta = {
      requestKey: baseKey,
      remakeRequestKey: remakeKey,
      captureJobId: capture.jobId,
      sessionId: capture.sessionId,
      sourcePageId: capture.pageId,
      sourceVersionId: capture.versionId,
      ...(opts.maxCostMicros !== undefined ? { maxCostMicros: opts.maxCostMicros } : {}),
      swipeLevel: opts.swipeLevel ?? swipeLevel,
      mode: rawMode ?? opts.mode,
      ...(opts.resumed ? { resumed: true } : {}),
    };
    if (flags.wait === false) {
      const { jobId, status, telemetryComparison } = started;
      const out = { jobId, status, ...meta, waited: false, ...(telemetryComparison !== undefined && { telemetryComparison }) };
      return flags.json === true
        ? JSON.stringify(out)
        : [
            `${opts.resumed ? 'Resumed' : 'Submitted'} swipe remake request ${out.jobId} (${out.status}).`,
            `Request key: ${baseKey}. Capture: ${capture.jobId} (page ${capture.pageId}).`,
            `Follow with: exodus landers status ${out.jobId}${formatBrandFlagHint()}`,
          ].join('\n');
    }
    const done = await api.follow(started.jobId, followOpts);
    const jobLinks = api.links(done);
    if (flags.json === true) {
      return JSON.stringify({ ...done, ...meta, links: jobLinks });
    }
    return [`${done.jobId}: ${done.status}`, done.progress, done.error, ...jobLinks].filter(Boolean).join('\n');
  };

  const tryResumeExistingRemake = async (opts?: {
    maxCostMicros?: number;
    swipeLevel?: CliSwipeDepthLevel;
    mode?: string;
  }): Promise<string | null> => {
    if (reqKeyFlag === undefined || !capture.pageId) return null;
    const existing: RequestKeyJob | null = await lookupJobByRequestKey(remakeJobLookupKey, baseKey, {
      kind: 'remake',
      pageId: capture.pageId,
      versionId: capture.versionId,
      writerModel: modelOverrides.writerModel,
      imageModel: modelOverrides.imageModel,
      ...(apiMode ? { mode: apiMode } : {}),
    });
    if (!existing) return null;
    if (existing.status === 'queued' && !existing.dispatched) {
      throw new api.LandersCliError(
        `Request ${existing.jobId} was accepted for --request-key ${baseKey} but was never dispatched (nothing was charged). Cancel that request and retry with a new --request-key.`,
        { code: 'JOB_NOT_DISPATCHED', jobId: existing.jobId, requestKey: baseKey },
      );
    }
    console.error(`Resuming existing request ${existing.jobId} (${existing.status}) for --request-key ${baseKey}.`);
    return finishRemake({ jobId: existing.jobId, status: existing.status }, { ...opts, resumed: true });
  };

  const openRes = await apiPostDashboard<{ inspectionHash?: string; imageCount?: number; mode?: string; error?: string }>(
    `${root}/open`,
    { ...pins, ...steering },
  );
  if (!openRes.ok || openRes.data?.error || !openRes.data?.inspectionHash) {
    if (isSwipeOpenAlreadyAdmitted(openRes.status, openRes.data?.error)) {
      const resumed = await tryResumeExistingRemake();
      if (resumed !== null) return resumed;
    }
    throw new api.LandersCliError(
      openRes.data?.error || `Swipe open failed (HTTP ${openRes.status}). Retry with --request-key ${baseKey}.`,
      { code: 'SWIPE_OPEN_FAILED', jobId: capture.jobId, requestKey: baseKey, httpStatus: openRes.status || undefined },
    );
  }

  type QuoteRes = {
    requestKey: string;
    quoteToken: string;
    maxCostMicros: number;
    expiresAt: number;
    currency: string;
    mode: string;
    imageCount?: number;
    providerMode: 'stand-in' | 'live';
    swipeLevel?: CliSwipeDepthLevel;
    error?: string;
  };
  const quoteRes = await apiPostDashboard<QuoteRes>(
    `${root}/quote`,
    {
      ...pins,
      ...steering,
      requestKey: remakeKey,
      notes: combinedNotes,
      ...(picked && { adInFront: picked }),
      sendsTo: option(flags, 'sends-to'),
      ...(swipeLevel ? { swipeLevel } : {}),
      ...modelOverrides,
      captureFields: captureFields(flags),
      inspectionHash: openRes.data.inspectionHash,
      choices: [],
    },
  );
  if (!quoteRes.ok || quoteRes.data?.error) {
    if (isAlreadyAdmittedMessage(quoteRes.status, quoteRes.data?.error)) {
      const resumed = await tryResumeExistingRemake();
      if (resumed !== null) return resumed;
    }
    throw new api.LandersCliError(
      quoteRes.data?.error || `Swipe quote failed (HTTP ${quoteRes.status}). Retry with --request-key ${baseKey}.`,
      { code: 'SWIPE_QUOTE_FAILED', jobId: capture.jobId, requestKey: baseKey, httpStatus: quoteRes.status || undefined },
    );
  }
  const q = quoteRes.data;
  if ((q.providerMode !== 'stand-in' && q.providerMode !== 'live') || q.currency !== 'USD' || !Number.isSafeInteger(q.maxCostMicros) || q.maxCostMicros <= 0 || !q.quoteToken || q.requestKey !== remakeKey) {
    throw new api.LandersCliError('Invalid quote. Nothing started.', { code: 'INVALID_QUOTE', requestKey: baseKey });
  }
  // Replayed reservations skip measurement. Open uses the same inspection.
  // L5 creates a new layout, so its image count isn't fixed by that inspection.
  const count = q.mode === 'copy' ? 0 : (q.swipeLevel ?? swipeLevel) === 'L5' ? undefined : q.imageCount ?? openRes.data.imageCount;
  const imageCount = count !== undefined && Number.isSafeInteger(count) && count >= 0 ? count : null;
  const pictures = imageCount === 0 ? 'No new images.' : imageCount === null ? 'Image count not fixed.' : `Up to ${imageCount} new images.`;
  const charge = q.providerMode === 'stand-in' ? 'Practice. You pay nothing.' : 'This is a ceiling, not an expected charge.';
  console.error(`Upper spending limit: ${usd(q.maxCostMicros)} USD. ${pictures} ${charge}`);
  const plan = { kind: 'swipe-run', count: 1, maxCostMicros: q.maxCostMicros, mode: rawMode ?? q.mode,
    swipeLevel: q.swipeLevel, providerMode: q.providerMode, imageCount, expiresAt: q.expiresAt };
  if (limit !== undefined && q.maxCostMicros > limit) {
    throw new QuotedLimit(`This remake needs a spending limit of ${usd(q.maxCostMicros)}. That exceeds --max-spend. No remake started.`, { code: 'SPEND_CAP_EXCEEDED', requestKey: baseKey }, plan);
  }
  if (flags.yes !== true || limit === undefined) {
    throw new QuotedLimit(
      `Nothing started. At most ${usd(q.maxCostMicros)} USD. Repeat with --yes --max-spend ${usd(q.maxCostMicros).slice(1)} --request-key ${baseKey}.`,
      { code: 'APPROVAL_REQUIRED', requestKey: baseKey }, plan,
    );
  }

  const startRes = await apiPostDashboard<{ jobId?: string; status?: api.Job['status']; telemetryComparison?: unknown; error?: string }>(
    `${root}/start`,
    { ...pins, requestKey: remakeKey, quoteToken: q.quoteToken, maxCostMicros: q.maxCostMicros },
  );
  if (!startRes.ok || startRes.data?.error || !startRes.data?.jobId || !startRes.data?.status) {
    if (isAlreadyAdmittedMessage(startRes.status, startRes.data?.error)) {
      const resumed = await tryResumeExistingRemake({
        maxCostMicros: q.maxCostMicros,
        swipeLevel: q.swipeLevel,
        mode: q.mode,
      });
      if (resumed !== null) return resumed;
    }
    throw new api.LandersCliError(
      startRes.data?.error || `Swipe start failed (HTTP ${startRes.status}). Retry with --request-key ${baseKey}.`,
      { code: 'START_FAILED', requestKey: baseKey, httpStatus: startRes.status || undefined },
    );
  }

  return finishRemake(
    { jobId: startRes.data.jobId, status: startRes.data.status, telemetryComparison: startRes.data.telemetryComparison },
    { maxCostMicros: q.maxCostMicros, swipeLevel: q.swipeLevel, mode: q.mode },
  );
}
