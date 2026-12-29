import { brandFlags, brandHelp, swipePicks, type BrandPicks } from './landers-brand-choices.js';
import { setTimeout as sleep } from 'node:timers/promises';
import { apiGetDashboard, apiPostDashboard, type ApiResponse } from './client.js';
import { formatBrandFlagHint } from './command-brand.js';
import { resolveBrandWorkspaceId } from './landers-brand-pin.js';
import { savedSwipeFile, savedSwipeFlags, type SavedSwipe } from './landers-swipe-source.js';
import { transferLanderFile } from './landers-upload-transfer.js';
import {
  DEFAULT_FOLLOW_MAX_RETRIES,
  DEFAULT_FOLLOW_TIMEOUT_SECONDS,
  followOptionsFromFlags,
  isTransientPollStatus,
  LandersCliError,
  type FollowOptions,
  type Job,
} from './landers-api.js';

export const swipeCaptureSwitches = {
  'swipe-capture': ['brand', 'request-key', 'source', 'entry', ...brandFlags, 'brand-photos', 'wait', 'timeout', 'json'],
  'swipe-choices': ['json'],
};
export const swipeCaptureHelp = `  exodus landers swipe-capture LINK --brand ID --request-key KEY [--brand-photos|--no-brand-photos] [--no-wait] [--timeout SECONDS] [--json]
${brandHelp}
      [--source HTML-OR-ZIP-OR-FOLDER-OR-PDF] [--entry EXACT/PAGE.html]
For a blocked link, keep the link and supply its saved page. HTML, ZIP or folder: 8 MB with its images. PDFs: 25 MB, up to 60 pages, selectable text.
Capture a public page as a private reference. No remake is started. --no-brand-photos excludes photos but keeps an explicit --product. Without either flag, the dashboard default applies.
Use 8–100 letters, digits, underscores or hyphens for KEY. If interrupted, repeat the same command and key.`;
export const swipeChoicesHelp = `  exodus landers swipe-choices CAPTURE_JOB [--json]
List the possible choices for your saved reference in the active brand. This does not check the preview or start a remake.`;
const root = '/api/v2/landers/swipes';
export type SwipeCaptureReceipt = Pick<Job, 'jobId' | 'status' | 'pageId' | 'versionId' | 'error' | 'errorCode'> & {
  sessionId: string;
  requestKey?: string;
};

export async function runSwipeCapture(
  input: BrandPicks & { workspaceId: string; sourceUrl: string; requestKey: string; omitBrandImages?: boolean;
    saved?: SavedSwipe; wait?: boolean },
  pollOpts?: FollowOptions,
): Promise<SwipeCaptureReceipt> {
  const { workspaceId, sourceUrl, requestKey, productId, omitBrandImages, wait = true } = input;
  const timeoutMs = pollOpts?.timeoutMs ?? DEFAULT_FOLLOW_TIMEOUT_SECONDS * 1000;
  const pollIntervalMs = pollOpts?.pollIntervalMs ?? 2000;
  const maxRetries = pollOpts?.maxTransientRetries ?? DEFAULT_FOLLOW_MAX_RETRIES;
  const retryBaseDelayMs = pollOpts?.retryBaseDelayMs ?? 1000;
  const sleepFn = pollOpts?.sleepFn ?? (ms => sleep(ms));
  const nowFn = pollOpts?.nowFn ?? (() => Date.now());

  const file = input.saved && await savedSwipeFile(input.saved);
  const body = { workspaceId, sourceUrl, requestKey, ...(productId ? { productId } : {}),
    ...(input.personaId !== undefined && { personaId: input.personaId }),
    ...(input.mechanismId !== undefined && { mechanismId: input.mechanismId }),
    ...(omitBrandImages && { omitBrandImages: true }), ...(file && { source: file.metadata }) };
  const submit = () => apiPostDashboard<SwipeCaptureReceipt | { uploadUrl: string; error?: string }>(root + '/capture', body);
  let initial = await submit();
  if (file && initial.ok && initial.data && 'uploadUrl' in initial.data) {
    await transferLanderFile(initial.data.uploadUrl, file.bytes, file.metadata.contentType, file.metadata.sha256);
    initial = await submit();
  }
  if (!initial.ok) {
    throw new LandersCliError(
      initial.data?.error || `Capture request failed (HTTP ${initial.status}). Retry with the same key.`,
      { code: 'CAPTURE_FAILED', requestKey, httpStatus: initial.status || undefined },
    );
  }
  if (!initial.data || !('jobId' in initial.data) || !initial.data.jobId || !initial.data.sessionId) {
    throw new LandersCliError('Missing capture reference. Retry the same command with the same key.', {
      code: 'CAPTURE_MISSING_REF',
      requestKey,
    });
  }
  let capture: SwipeCaptureReceipt = initial.data;
  if (!wait) {
    return { ...capture, requestKey };
  }

  const deadline = nowFn() + timeoutMs;
  let consecutiveErrors = 0;

  while (true) {
    switch (capture.status) {
      case 'done':
        if (!capture.pageId || !capture.versionId) {
          throw new LandersCliError('The saved capture version is unavailable.', {
            code: 'CAPTURE_INCOMPLETE',
            jobId: capture.jobId,
            requestKey,
          });
        }
        return { ...capture, requestKey };
      case 'failed':
      case 'cancelled': {
        const serverCode = typeof capture.errorCode === 'string' && capture.errorCode.trim() ? capture.errorCode.trim() : undefined;
        throw new LandersCliError(
          `Capture ${capture.jobId} ${capture.status}: ${capture.error || 'No reference saved.'}`,
          {
            code: serverCode ?? (capture.status === 'failed' ? 'JOB_FAILED' : 'JOB_CANCELLED'),
            ...(serverCode ? { errorCode: serverCode } : {}),
            jobId: capture.jobId,
            requestKey,
          },
        );
      }
      case 'queued':
      case 'running': {
        const remaining = deadline - nowFn();
        if (remaining <= 0) {
          throw new LandersCliError(
            `Timed out waiting for capture ${capture.jobId} after ${Math.round(timeoutMs / 1000)}s. Resume with: exodus landers status ${capture.jobId}${formatBrandFlagHint()}`,
            { code: 'POLL_TIMEOUT', jobId: capture.jobId, requestKey },
          );
        }
        await sleepFn(Math.min(pollIntervalMs, remaining));
        break;
      }
      default:
        throw new LandersCliError('Unknown capture status. Retry the same command with the same key.', {
          code: 'UNKNOWN_JOB_STATUS',
          jobId: capture.jobId,
          requestKey,
        });
    }

    // Poll capture status with exponential-backoff retry on transient 5xx / 429 / network failures.
    while (true) {
      let res: ApiResponse<SwipeCaptureReceipt> | undefined;
      let transientMessage: string | undefined;
      let transientStatus: number | undefined;
      try {
        res = await apiGetDashboard<SwipeCaptureReceipt>(
          `${root}/${encodeURIComponent(capture.jobId)}`,
          { poll: true },
        );
        if (!res.ok) {
          if (isTransientPollStatus(res.status)) {
            transientMessage = res.data?.error || `HTTP ${res.status || 'network error'}`;
            transientStatus = res.status;
          } else {
            throw new LandersCliError(
              res.data?.error || `Capture request failed (HTTP ${res.status}). Retry with the same key.`,
              { code: 'CAPTURE_FAILED', jobId: capture.jobId, requestKey, httpStatus: res.status || undefined },
            );
          }
        }
      } catch (err) {
        if (err instanceof LandersCliError) throw err;
        transientMessage = err instanceof Error ? err.message : String(err);
        transientStatus = 0;
      }

      if (transientMessage !== undefined) {
        consecutiveErrors += 1;
        if (consecutiveErrors > maxRetries) {
          throw new LandersCliError(
            `Capture ${capture.jobId} polling failed after ${maxRetries} transient retries (${transientMessage}). Retry with the same key.`,
            { code: 'POLL_TRANSIENT_FAILURE', jobId: capture.jobId, requestKey, httpStatus: transientStatus || undefined },
          );
        }
        const remaining = deadline - nowFn();
        if (remaining <= 0) {
          throw new LandersCliError(
            `Timed out waiting for capture ${capture.jobId} after ${Math.round(timeoutMs / 1000)}s. Resume with: exodus landers status ${capture.jobId}${formatBrandFlagHint()}`,
            { code: 'POLL_TIMEOUT', jobId: capture.jobId, requestKey },
          );
        }
        const backoffMs = Math.min(retryBaseDelayMs * 2 ** (consecutiveErrors - 1), 30_000);
        console.error(`Transient capture poll error (${transientMessage}); retry ${consecutiveErrors}/${maxRetries} in ${Math.round(backoffMs / 1000)}s...`);
        await sleepFn(Math.min(backoffMs, remaining));
        continue;
      }

      consecutiveErrors = 0;
      const next = res!.data;
      if (!next?.jobId || !next.sessionId) {
        throw new LandersCliError('Missing capture reference. Retry the same command with the same key.', {
          code: 'CAPTURE_MISSING_REF',
          jobId: capture.jobId,
          requestKey,
        });
      }
      capture = next;
      break;
    }
  }
}

export async function swipeCaptureCommand(
  sourceUrl: string | undefined,
  flags: Record<string, string | boolean>,
  pollOpts?: FollowOptions,
): Promise<string> {
  const { brand: rawBrand, 'request-key': requestKey, product: productId } = flags;
  if (!sourceUrl || sourceUrl.startsWith('-') || typeof rawBrand !== 'string' || !rawBrand.trim() ||
      typeof requestKey !== 'string' || !/^[\w-]{8,100}$/.test(requestKey) ||
      (productId !== undefined && (typeof productId !== 'string' || !productId.trim()))) throw new Error(swipeCaptureHelp);
  const workspaceId = await resolveBrandWorkspaceId(rawBrand);
  const effectivePollOpts = pollOpts ?? followOptionsFromFlags(flags);
  const wait = flags.wait !== false;
  const omitBrandImages = flags['brand-photos'] === false;
  const capture = await runSwipeCapture(
    { workspaceId, sourceUrl, requestKey, saved: savedSwipeFlags(flags), ...await swipePicks(flags), ...(omitBrandImages && { omitBrandImages: true }), wait },
    effectivePollOpts,
  );
  const brandHint = formatBrandFlagHint();
  if (!wait) {
    return flags.json
      ? JSON.stringify({ ...capture, requestKey, waited: false })
      : [
          `Submitted capture ${capture.jobId} (${capture.status}).`,
          `Swipe: ${capture.sessionId}. Request key: ${requestKey}.`,
          `Follow status: exodus landers status ${capture.jobId}${brandHint}`,
        ].join('\n');
  }
  return flags.json
    ? JSON.stringify(capture)
    : [
        `Saved reference: page ${capture.pageId}, version ${capture.versionId}`,
        `Swipe: ${capture.sessionId}. Capture: ${capture.jobId}. No remake was started.`,
        `Show the saved versions: exodus landers versions ${capture.pageId}${brandHint}`,
      ].join('\n');
}

const modeNames = { copy: 'Copy only', both: 'Copy and images' };
const sourceNames = { 'same-site': 'Same site as the brand link', 'other-site': 'Different site from the brand link', 'no-brand-link': 'No brand link' };
const actionNames = { write: 'write new copy', literal: 'use exact wording', bind: 'use brand details', keep: 'keep', replace: 'replace', omit: 'omit' };
type Mode = keyof typeof modeNames;
type SwipeChoices = {
  jobId: string; sessionId: string; pageId: string; versionId: string; sourceRelation: keyof typeof sourceNames;
  modes: Mode[]; defaultMode: Mode; review: string; limitations: string[];
  parts: { position: number; label: string; slot?: number; lock?: string; candidates: Partial<Record<Mode, (keyof typeof actionNames)[]>> }[];
};

export async function swipeChoicesCommand(args: string[]): Promise<string> {
  const nonFlag = args.filter(a => a !== '--json');
  const jsonFlag = args.includes('--json');
  const [jobId] = nonFlag;
  if (!jobId || jobId.startsWith('-') || jobId.length > 128 || /[\s./\\:?#]/u.test(jobId) ||
      nonFlag.length !== 1 || args.filter(a => a === '--json').length > 1) throw new Error(swipeChoicesHelp);
  const response = await apiGetDashboard<SwipeChoices & { error?: string }>(`${root}/${encodeURIComponent(jobId)}/choices`);
  if (!response.ok) throw new Error(response.data?.error || `Could not read the saved choices (HTTP ${response.status}). Use a current capture from your active brand.`);
  const view = response.data;
  if (view?.jobId !== jobId || !view.pageId || !view.versionId) throw new Error('The reply did not identify this saved capture.');
  if (jsonFlag) return JSON.stringify(view);
  return [
    `Saved Swipe: page ${view.pageId}, version ${view.versionId}`,
    `${sourceNames[view.sourceRelation]}. Possible modes: ${view.modes.map(m => modeNames[m]).join(', ')}. Default: ${modeNames[view.defaultMode]}.`,
    ...view.parts.map(part => {
      const picks = view.modes.some(mode => part.candidates[mode]?.length) ? view.modes.map(mode => {
        const actions = part.candidates[mode];
        return `${modeNames[mode]}: ${actions?.length ? actions.map(action => actionNames[action]).join(', ') : 'inspection only'}`;
      }).join('; ') : 'inspection only';
      return `${part.position}. ${part.label}${part.slot !== undefined ? ` (image ${part.slot})` : ''} — ${picks}${part.lock ? `. ${part.lock}` : ''}`;
    }),
    ...view.limitations, view.review,
  ].join('\n');
}
