import { postBuild } from './landers-member-build.js';
import { setTimeout as sleep } from 'node:timers/promises';
import { apiGetDashboard, apiPostDashboard, getDashboardUrl, type ApiResponse } from './client.js';
import { formatBrandFlagHint } from './command-brand.js';

export type Item = { id: string; name: string; slug?: string };
export type Brand = Item & { products: Item[]; personas?: Item[]; mechanisms?: Item[] };
export type Ask = { label: string; field: string; secondary?: boolean } & (
  | { kind: 'quiz-count'; range: { min: number; max: number; default: number }; presets?: readonly number[] }
  | { kind: 'quiz-outcomes'; range: { min: number; max: number; default: number }; presets?: readonly number[] }
  | { kind: 'calc-metric'; maxLength: number; placeholder?: string; hint?: string }
  | { kind: 'choice'; choices: { value: string; label: string }[] }
  | { kind: 'count'; range: { min: number; max: number; default: number }; presets?: readonly number[] }
  | { kind: 'five-picks'; lines: number; maxLength: number }
  | { kind: 'picture'; upload: { ask: string } }
  | { kind: 'real-input'; input: string; hint?: string; maxLength: number }
  | { kind: 'video'; maxLength: number }
);
export type Template = Item & {
  ask: Ask | null;
  imageCapacity?: { pictureCount: number; drawsByCount?: Record<number, number> };
  asks?: Ask[];
  hasDecline?: boolean;
  options?: { min: number; max: number; slots: { id: string; label: string }[] };
  capture?: { fields: string[]; consent: boolean };
  media?: { delayedReveal: boolean; textTwin: boolean };
  realInputs?: { name: string; label: string; type?: string; maxLength: number; hint?: string }[];
};
type Catalog = { forms: (Item & { term: string; templates: Template[] })[] };
type Context = { workspaceId: string; brands: Brand[] };
type Quote = { quoteToken: string; maxCostMicros: number; currency: 'USD'; standInOnly?: true };
export type Job = { jobId: string; status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled'; notReady?: string; completionNotice?: string; progress?: string; error?: string; errorCode?: string; pageId?: string; pageIds?: string[]; versionId?: string; pendingImagePlan?: boolean; routeId?: string; requestKey?: string; maxCostMicros?: number; actualCostMicros?: number; telemetryComparison?: unknown };

export const DEFAULT_FOLLOW_TIMEOUT_SECONDS = 1500; // 25 minutes
export const DEFAULT_FOLLOW_MAX_RETRIES = 5;

export type LandersCliErrorMeta = {
  code?: string;
  errorCode?: string;
  jobId?: string;
  requestKey?: string;
  httpStatus?: number;
};

export class LandersCliError extends Error {
  readonly code?: string;
  readonly errorCode?: string;
  readonly jobId?: string;
  readonly requestKey?: string;
  readonly httpStatus?: number;
  constructor(message: string, meta?: LandersCliErrorMeta) {
    super(message);
    this.name = 'LandersCliError';
    this.code = meta?.code;
    this.errorCode = meta?.errorCode;
    this.jobId = meta?.jobId;
    this.requestKey = meta?.requestKey;
    this.httpStatus = meta?.httpStatus;
  }
}

export function parseTimeoutSeconds(raw: string | boolean | undefined): number | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string' || !/^\d+(\.\d+)?$/.test(raw.trim())) {
    throw new LandersCliError('--timeout must be a positive number of seconds (up to 86400).', { code: 'INVALID_TIMEOUT' });
  }
  const n = Number(raw.trim());
  if (!Number.isFinite(n) || n <= 0 || n > 86_400) {
    throw new LandersCliError('--timeout must be a positive number of seconds (up to 86400).', { code: 'INVALID_TIMEOUT' });
  }
  return n;
}

export type KeyBrand = { activeBrandOverride?: string };
export type FollowOptions = KeyBrand & {
  timeoutMs?: number;
  pollIntervalMs?: number;
  maxTransientRetries?: number;
  retryBaseDelayMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
  nowFn?: () => number;
};

export function followOptionsFromFlags(
  flags: Record<string, string | boolean>,
  base?: KeyBrand,
): FollowOptions {
  const timeoutSec = parseTimeoutSeconds(flags.timeout);
  return {
    ...(base?.activeBrandOverride !== undefined ? { activeBrandOverride: base.activeBrandOverride } : {}),
    ...(timeoutSec !== undefined ? { timeoutMs: Math.round(timeoutSec * 1000) } : {}),
  };
}

export function isTransientPollStatus(status: number): boolean {
  return status === 0 || status === 429 || status >= 500;
}

const root = '/api/v2/landers';
function data<T>(res: ApiResponse<T & { error?: string }>): T {
  if (!res.ok || res.data?.error && !('status' in res.data)) {
    throw new LandersCliError(res.data?.error || `Landers request failed (HTTP ${res.status}).`, {
      code: 'API_ERROR',
      httpStatus: res.status || undefined,
    });
  }
  return res.data;
}
async function get<T>(path: string, options?: KeyBrand) { return data<T>(await apiGetDashboard<T & { error?: string }>(root + path, options)); }
async function post<T>(path: string, body: unknown, options?: KeyBrand) { return data<T>(await apiPostDashboard<T & { error?: string }>(root + path, body, options)); }
export const context = (options?: KeyBrand) => get<Context>('/context', options);
export const catalog = () => get<Catalog>('/catalog');
export const status = (id: string, options?: KeyBrand) => get<Job>('/jobs/' + encodeURIComponent(id), options);
export const versions = (pageId: string) => get<{ pageId: string; parentPageId?: string; currentVersionId: string | null; versions: { id: string; sequence: number }[] }>(`/pages/${encodeURIComponent(pageId)}/versions`);
type DownloadReply = { url: string; filename: string } | { jobId: string; status: Job['status'] } |
  { kind: 'replace-prep'; requestKey: string; reason: 'failed' | 'cancelled' | 'superseded' };
export const download = (body: { workspaceId: string; pageId: string; versionId: string; requestKey: string }) => post<DownloadReply>('/download', body);
export async function quote(order: object, options?: KeyBrand) {
  const q = data<Quote>(await postBuild<Quote & { error?: string }>(root + '/quote', order, options));
  if (q.currency !== 'USD' || !Number.isSafeInteger(q.maxCostMicros) || q.maxCostMicros < 0 || typeof q.quoteToken !== 'string' || !q.quoteToken) throw new LandersCliError('Invalid spending limit or confirmation code from Landers. Nothing started.', { code: 'INVALID_QUOTE' });
  return q;
}
export const start = (workspaceId: string, requestKey: string, { quoteToken, maxCostMicros }: Quote, options?: KeyBrand) => post<Job>('/start', { workspaceId, requestKey, quoteToken, maxCostMicros }, options);
export function links(job: Job): string[] {
  const base = getDashboardUrl() + '/landers/';
  const pages = new Set([...(job.pageId ? [job.pageId] : []), ...job.pageIds ?? []]);
  return [...(job.routeId ? [base + 'funnels/' + encodeURIComponent(job.routeId)] : []), ...Array.from(pages, id => base + 'pages/' + encodeURIComponent(id))];
}
export async function follow(jobId: string, options?: FollowOptions) {
  if (!jobId) throw new LandersCliError('No request ID returned. Check the dashboard before starting another request.', { code: 'MISSING_JOB_ID' });
  const timeoutMs = options?.timeoutMs ?? DEFAULT_FOLLOW_TIMEOUT_SECONDS * 1000;
  const pollIntervalMs = options?.pollIntervalMs ?? 2000;
  const maxRetries = options?.maxTransientRetries ?? DEFAULT_FOLLOW_MAX_RETRIES;
  const retryBaseDelayMs = options?.retryBaseDelayMs ?? 1000;
  const sleepFn = options?.sleepFn ?? (ms => sleep(ms));
  const nowFn = options?.nowFn ?? (() => Date.now());
  const reqOpts = options?.activeBrandOverride !== undefined
    ? { activeBrandOverride: options.activeBrandOverride, poll: true as const }
    : { poll: true as const };

  const brandHint = formatBrandFlagHint();
  console.error(`Following request ${jobId} (resume with: exodus landers status ${jobId}${brandHint})`);
  const deadline = nowFn() + timeoutMs;
  let previous = '';
  let consecutiveErrors = 0;

  while (true) {
    let res: ApiResponse<Job & { error?: string }> | undefined;
    let transientMessage: string | undefined;
    let transientStatus: number | undefined;
    try {
      res = await apiGetDashboard<Job & { error?: string }>(root + '/jobs/' + encodeURIComponent(jobId), reqOpts);
      if (!res.ok) {
        if (isTransientPollStatus(res.status)) {
          transientMessage = res.data?.error || `HTTP ${res.status || 'network error'}`;
          transientStatus = res.status;
        } else {
          throw new LandersCliError(res.data?.error || `Landers request failed (HTTP ${res.status}).`, {
            code: 'API_ERROR',
            jobId,
            httpStatus: res.status || undefined,
          });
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
          `Request ${jobId} polling failed after ${maxRetries} transient retries (${transientMessage}). Resume with: exodus landers status ${jobId}${brandHint}`,
          { code: 'POLL_TRANSIENT_FAILURE', jobId, httpStatus: transientStatus || undefined },
        );
      }
      const remaining = deadline - nowFn();
      if (remaining <= 0) {
        throw new LandersCliError(
          `Timed out waiting for request ${jobId} after ${Math.round(timeoutMs / 1000)}s. Resume with: exodus landers status ${jobId}${brandHint}`,
          { code: 'POLL_TIMEOUT', jobId },
        );
      }
      const backoffMs = Math.min(retryBaseDelayMs * 2 ** (consecutiveErrors - 1), 30_000);
      console.error(`Transient poll error (${transientMessage}); retry ${consecutiveErrors}/${maxRetries} in ${Math.round(backoffMs / 1000)}s...`);
      await sleepFn(Math.min(backoffMs, remaining));
      continue;
    }

    consecutiveErrors = 0;
    const job = data(res!);
    const progress = [job.status, job.progress].filter(Boolean).join(': ');
    if (progress !== previous) { console.error(progress); previous = progress; }
    switch (job.status) {
      case 'done': return job;
      case 'failed': case 'cancelled': {
        const serverCode = typeof job.errorCode === 'string' && job.errorCode.trim() ? job.errorCode.trim() : undefined;
        throw new LandersCliError(`Request ${jobId} ${job.status}: ${job.error || 'See dashboard for details.'}`, {
          code: serverCode ?? (job.status === 'failed' ? 'JOB_FAILED' : 'JOB_CANCELLED'),
          ...(serverCode ? { errorCode: serverCode } : {}),
          jobId,
        });
      }
      case 'queued': case 'running': {
        const remaining = deadline - nowFn();
        if (remaining <= 0) {
          throw new LandersCliError(
            `Timed out waiting for request ${jobId} after ${Math.round(timeoutMs / 1000)}s. Resume with: exodus landers status ${jobId}${brandHint}`,
            { code: 'POLL_TIMEOUT', jobId },
          );
        }
        await sleepFn(Math.min(pollIntervalMs, remaining));
        break;
      }
      default:
        throw new LandersCliError(`Unknown Landers status for ${jobId}: ${job.status}`, {
          code: 'UNKNOWN_JOB_STATUS',
          jobId,
        });
    }
  }
}
