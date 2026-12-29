import { postBuild } from './landers-member-build.js';
import { setTimeout as sleep } from 'node:timers/promises';
import { apiGetDashboard, apiPostDashboard, getDashboardUrl } from './client.js';
import { formatBrandFlagHint } from './command-brand.js';
export const DEFAULT_FOLLOW_TIMEOUT_SECONDS = 1500;
export const DEFAULT_FOLLOW_MAX_RETRIES = 5;
export class LandersCliError extends Error {
    code;
    errorCode;
    jobId;
    requestKey;
    httpStatus;
    constructor(message, meta) {
        super(message);
        this.name = 'LandersCliError';
        this.code = meta?.code;
        this.errorCode = meta?.errorCode;
        this.jobId = meta?.jobId;
        this.requestKey = meta?.requestKey;
        this.httpStatus = meta?.httpStatus;
    }
}
export function parseTimeoutSeconds(raw) {
    if (raw === undefined)
        return undefined;
    if (typeof raw !== 'string' || !/^\d+(\.\d+)?$/.test(raw.trim())) {
        throw new LandersCliError('--timeout must be a positive number of seconds (up to 86400).', { code: 'INVALID_TIMEOUT' });
    }
    const n = Number(raw.trim());
    if (!Number.isFinite(n) || n <= 0 || n > 86_400) {
        throw new LandersCliError('--timeout must be a positive number of seconds (up to 86400).', { code: 'INVALID_TIMEOUT' });
    }
    return n;
}
export function followOptionsFromFlags(flags, base) {
    const timeoutSec = parseTimeoutSeconds(flags.timeout);
    return {
        ...(base?.activeBrandOverride !== undefined ? { activeBrandOverride: base.activeBrandOverride } : {}),
        ...(timeoutSec !== undefined ? { timeoutMs: Math.round(timeoutSec * 1000) } : {}),
    };
}
export function isTransientPollStatus(status) {
    return status === 0 || status === 429 || status >= 500;
}
const root = '/api/v2/landers';
function data(res) {
    if (!res.ok || res.data?.error && !('status' in res.data)) {
        throw new LandersCliError(res.data?.error || `Landers request failed (HTTP ${res.status}).`, {
            code: 'API_ERROR',
            httpStatus: res.status || undefined,
        });
    }
    return res.data;
}
async function get(path, options) { return data(await apiGetDashboard(root + path, options)); }
async function post(path, body, options) { return data(await apiPostDashboard(root + path, body, options)); }
export const context = (options) => get('/context', options);
export const catalog = () => get('/catalog');
export const status = (id, options) => get('/jobs/' + encodeURIComponent(id), options);
export const versions = (pageId) => get(`/pages/${encodeURIComponent(pageId)}/versions`);
export const download = (body) => post('/download', body);
export async function quote(order, options) {
    const q = data(await postBuild(root + '/quote', order, options));
    if (q.currency !== 'USD' || !Number.isSafeInteger(q.maxCostMicros) || q.maxCostMicros < 0 || typeof q.quoteToken !== 'string' || !q.quoteToken)
        throw new LandersCliError('Invalid spending limit or confirmation code from Landers. Nothing started.', { code: 'INVALID_QUOTE' });
    return q;
}
export const start = (workspaceId, requestKey, { quoteToken, maxCostMicros }, options) => post('/start', { workspaceId, requestKey, quoteToken, maxCostMicros }, options);
export function links(job) {
    const base = getDashboardUrl() + '/landers/';
    const pages = new Set([...(job.pageId ? [job.pageId] : []), ...job.pageIds ?? []]);
    return [...(job.routeId ? [base + 'funnels/' + encodeURIComponent(job.routeId)] : []), ...Array.from(pages, id => base + 'pages/' + encodeURIComponent(id))];
}
export async function follow(jobId, options) {
    if (!jobId)
        throw new LandersCliError('No request ID returned. Check the dashboard before starting another request.', { code: 'MISSING_JOB_ID' });
    const timeoutMs = options?.timeoutMs ?? DEFAULT_FOLLOW_TIMEOUT_SECONDS * 1000;
    const pollIntervalMs = options?.pollIntervalMs ?? 2000;
    const maxRetries = options?.maxTransientRetries ?? DEFAULT_FOLLOW_MAX_RETRIES;
    const retryBaseDelayMs = options?.retryBaseDelayMs ?? 1000;
    const sleepFn = options?.sleepFn ?? (ms => sleep(ms));
    const nowFn = options?.nowFn ?? (() => Date.now());
    const reqOpts = options?.activeBrandOverride !== undefined
        ? { activeBrandOverride: options.activeBrandOverride, poll: true }
        : { poll: true };
    const brandHint = formatBrandFlagHint();
    console.error(`Following request ${jobId} (resume with: exodus landers status ${jobId}${brandHint})`);
    const deadline = nowFn() + timeoutMs;
    let previous = '';
    let consecutiveErrors = 0;
    while (true) {
        let res;
        let transientMessage;
        let transientStatus;
        try {
            res = await apiGetDashboard(root + '/jobs/' + encodeURIComponent(jobId), reqOpts);
            if (!res.ok) {
                if (isTransientPollStatus(res.status)) {
                    transientMessage = res.data?.error || `HTTP ${res.status || 'network error'}`;
                    transientStatus = res.status;
                }
                else {
                    throw new LandersCliError(res.data?.error || `Landers request failed (HTTP ${res.status}).`, {
                        code: 'API_ERROR',
                        jobId,
                        httpStatus: res.status || undefined,
                    });
                }
            }
        }
        catch (err) {
            if (err instanceof LandersCliError)
                throw err;
            transientMessage = err instanceof Error ? err.message : String(err);
            transientStatus = 0;
        }
        if (transientMessage !== undefined) {
            consecutiveErrors += 1;
            if (consecutiveErrors > maxRetries) {
                throw new LandersCliError(`Request ${jobId} polling failed after ${maxRetries} transient retries (${transientMessage}). Resume with: exodus landers status ${jobId}${brandHint}`, { code: 'POLL_TRANSIENT_FAILURE', jobId, httpStatus: transientStatus || undefined });
            }
            const remaining = deadline - nowFn();
            if (remaining <= 0) {
                throw new LandersCliError(`Timed out waiting for request ${jobId} after ${Math.round(timeoutMs / 1000)}s. Resume with: exodus landers status ${jobId}${brandHint}`, { code: 'POLL_TIMEOUT', jobId });
            }
            const backoffMs = Math.min(retryBaseDelayMs * 2 ** (consecutiveErrors - 1), 30_000);
            console.error(`Transient poll error (${transientMessage}); retry ${consecutiveErrors}/${maxRetries} in ${Math.round(backoffMs / 1000)}s...`);
            await sleepFn(Math.min(backoffMs, remaining));
            continue;
        }
        consecutiveErrors = 0;
        const job = data(res);
        const progress = [job.status, job.progress].filter(Boolean).join(': ');
        if (progress !== previous) {
            console.error(progress);
            previous = progress;
        }
        switch (job.status) {
            case 'done': return job;
            case 'failed':
            case 'cancelled': {
                const serverCode = typeof job.errorCode === 'string' && job.errorCode.trim() ? job.errorCode.trim() : undefined;
                throw new LandersCliError(`Request ${jobId} ${job.status}: ${job.error || 'See dashboard for details.'}`, {
                    code: serverCode ?? (job.status === 'failed' ? 'JOB_FAILED' : 'JOB_CANCELLED'),
                    ...(serverCode ? { errorCode: serverCode } : {}),
                    jobId,
                });
            }
            case 'queued':
            case 'running': {
                const remaining = deadline - nowFn();
                if (remaining <= 0) {
                    throw new LandersCliError(`Timed out waiting for request ${jobId} after ${Math.round(timeoutMs / 1000)}s. Resume with: exodus landers status ${jobId}${brandHint}`, { code: 'POLL_TIMEOUT', jobId });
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
