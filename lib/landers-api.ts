import { setTimeout as sleep } from 'node:timers/promises';
import { apiGetDashboard, apiPostDashboard, getDashboardUrl, type ApiResponse } from './client.js';

export type Item = { id: string; name: string };
export type Brand = Item & { products: Item[] };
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
  asks?: Ask[];
  hasDecline?: boolean;
  options?: { min: number; max: number; slots: { id: string; label: string }[] };
  capture?: { fields: string[]; consent: boolean };
  media?: { delayedReveal: boolean; textTwin: boolean };
  realInputs?: { name: string; label: string; type?: string; maxLength: number; hint?: string }[];
};
type Catalog = { forms: (Item & { term: string; templates: Template[] })[] };
type Context = { workspaceId: string; brands: Brand[] };
type Quote = { quoteToken: string; maxCostMicros: number; currency: 'USD' };
export type Job = { jobId: string; status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled'; notReady?: string; progress?: string; error?: string; pageId?: string; pageIds?: string[]; versionId?: string; routeId?: string };
const root = '/api/v2/landers';
function data<T>(res: ApiResponse<T & { error?: string }>): T {
  if (!res.ok || res.data?.error && !('status' in res.data)) throw new Error(res.data?.error || `Landers request failed (HTTP ${res.status}).`);
  return res.data;
}
type KeyBrand = { activeBrandOverride: '' };
async function get<T>(path: string, options?: KeyBrand) { return data<T>(await apiGetDashboard<T & { error?: string }>(root + path, options)); }
async function post<T>(path: string, body: unknown, options?: KeyBrand) { return data<T>(await apiPostDashboard<T & { error?: string }>(root + path, body, options)); }
export const context = (options?: KeyBrand) => get<Context>('/context', options);
export const catalog = () => get<Catalog>('/catalog');
export const status = (id: string, options?: KeyBrand) => get<Job>('/jobs/' + encodeURIComponent(id), options);
export const versions = (pageId: string) => get<{ pageId: string; currentVersionId: string | null; versions: { id: string; sequence: number }[] }>(`/pages/${encodeURIComponent(pageId)}/versions`);
type DownloadReply = { url: string; filename: string } | { jobId: string; status: Job['status'] } |
  { kind: 'replace-prep'; requestKey: string; reason: 'failed' | 'cancelled' | 'superseded' };
export const download = (body: { workspaceId: string; pageId: string; versionId: string; requestKey: string }) => post<DownloadReply>('/download', body);
export async function quote(order: object, options?: KeyBrand) {
  const q = await post<Quote>('/quote', order, options);
  if (q.currency !== 'USD' || !Number.isSafeInteger(q.maxCostMicros) || q.maxCostMicros < 0 || typeof q.quoteToken !== 'string' || !q.quoteToken) throw new Error('Invalid spending limit or token from Landers. Nothing started.');
  return q;
}
export const start = (workspaceId: string, requestKey: string, { quoteToken, maxCostMicros }: Quote, options?: KeyBrand) => post<Job>('/start', { workspaceId, requestKey, quoteToken, maxCostMicros }, options);
export function links(job: Job): string[] {
  const base = getDashboardUrl() + '/landers/';
  const pages = new Set([...(job.pageId ? [job.pageId] : []), ...job.pageIds ?? []]);
  return [...(job.routeId ? [base + 'funnels/' + encodeURIComponent(job.routeId)] : []), ...Array.from(pages, id => base + 'pages/' + encodeURIComponent(id))];
}
export async function follow(jobId: string, options?: KeyBrand) {
  if (!jobId) throw new Error('No job ID returned. Check the dashboard before starting another job.');
  console.error(`Following job ${jobId} (resume with: exodus landers status ${jobId})`);
  let previous = '';
  for (;;) {
    const job = await status(jobId, options);
    const progress = [job.status, job.progress].filter(Boolean).join(': ');
    if (progress !== previous) { console.error(progress); previous = progress; }
    switch (job.status) {
      case 'done': return job;
      case 'failed': case 'cancelled': throw new Error(`Job ${jobId} ${job.status}: ${job.error || 'See dashboard for details.'}`);
      case 'queued': case 'running': await sleep(2000); break;
      default: throw new Error(`Unknown Landers status for ${jobId}: ${job.status}`);
    }
  }
}
