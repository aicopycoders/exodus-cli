import { setTimeout as sleep } from 'node:timers/promises';
import { apiGetDashboard, apiPostDashboard, getDashboardUrl } from './client.js';
const root = '/api/v2/landers';
function data(res) {
    if (!res.ok || res.data?.error && !('status' in res.data))
        throw new Error(res.data?.error || `Landers request failed (HTTP ${res.status}).`);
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
    const q = await post('/quote', order, options);
    if (q.currency !== 'USD' || !Number.isSafeInteger(q.maxCostMicros) || q.maxCostMicros < 0 || typeof q.quoteToken !== 'string' || !q.quoteToken)
        throw new Error('Invalid spending limit or token from Landers. Nothing started.');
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
        throw new Error('No job ID returned. Check the dashboard before starting another job.');
    console.error(`Following job ${jobId} (resume with: exodus landers status ${jobId})`);
    let previous = '';
    for (;;) {
        const job = await status(jobId, options);
        const progress = [job.status, job.progress].filter(Boolean).join(': ');
        if (progress !== previous) {
            console.error(progress);
            previous = progress;
        }
        switch (job.status) {
            case 'done': return job;
            case 'failed':
            case 'cancelled': throw new Error(`Job ${jobId} ${job.status}: ${job.error || 'See dashboard for details.'}`);
            case 'queued':
            case 'running':
                await sleep(2000);
                break;
            default: throw new Error(`Unknown Landers status for ${jobId}: ${job.status}`);
        }
    }
}
