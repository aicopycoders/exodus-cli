import { randomUUID } from 'node:crypto';
import { readLocalText } from './landers-local-file.js';
import { apiPostDashboard } from './client.js';
import { resolveBrandWorkspaceId } from './landers-brand-pin.js';
import { follow, followOptionsFromFlags } from './landers-api.js';
import { parseCliModelOverrides } from './landers-model-flags.js';

type Quote = { quoteToken: string; templateId: string; version: number; maxCostMicros: number; currency: 'USD' };

export async function savedBuild(flags: Record<string, string | boolean>, value: (key: string) => string, micros: (usd: string) => number) {
  const rawBrand = value('brand'), templateId = value('template-id'), confirming = flags['quote-token'] !== undefined;
  const allowed = ['brand', 'template-id', 'json', ...(confirming ? ['quote-token', 'yes', 'max-spend', 'wait', 'timeout', 'request-key'] :
    ['image-model', 'brief', 'offer-url', 'sends-to', 'product', 'name', 'copy', 'fill-gaps', 'request-key', 'review-image-plan'])];
  for (const key of Object.keys(flags)) if (!allowed.includes(key)) throw Error(`--${key} does not apply to this saved-template ${confirming ? 'confirmation' : 'quote'}.`);
  if (confirming) {
    if (flags.yes !== true) throw Error('Nothing started. Confirm the quote with --yes and --max-spend USD.');
    const followOpts = followOptionsFromFlags(flags);
    const workspaceId = await resolveBrandWorkspaceId(rawBrand);
    const result = await apiPostDashboard<{ jobId: string; status?: 'queued' | 'running' | 'done' | 'failed' | 'cancelled'; error?: string }>('/api/v2/landers/saved-templates/build-confirm', {
      workspaceId, templateId, quoteToken: value('quote-token'), yes: true, maxCostMicros: micros(value('max-spend')),
    });
    if (!result.ok || !result.data?.jobId) throw Error(result.data?.error ?? 'Delivery unconfirmed. Repeat the original confirmation.');
    if (flags.wait === false) {
      const requestKey = typeof flags['request-key'] === 'string' ? flags['request-key'] : undefined;
      return { jobId: result.data.jobId, status: result.data.status ?? ('queued' as const), ...(requestKey ? { requestKey } : {}) };
    }
    return follow(result.data.jobId, followOpts);
  }
  if (flags['review-image-plan'] !== undefined && flags['review-image-plan'] !== true) throw Error('Use --review-image-plan without a value.');
  if (flags['fill-gaps'] !== undefined && !flags.copy) throw Error('Choose --copy before setting its gap policy.');
  const workspaceId = await resolveBrandWorkspaceId(rawBrand);
  const result = await apiPostDashboard<Quote & {error?: string}>('/api/v2/landers/saved-templates/build-quote', {
    workspaceId, templateId, brief: flags.copy && !flags.brief ? '' : value('brief'), offerUrl: value('offer-url'), requestKey: flags['request-key'] === undefined ? randomUUID() : value('request-key'),
    ...(flags['sends-to'] !== undefined && { sendsTo: value('sends-to') }),
    ...parseCliModelOverrides(flags),
    ...(flags.name !== undefined && { name: value('name') }), ...(flags.product !== undefined && { productId: value('product') }),
    ...(flags.copy !== undefined && { ownCopy: { text: await readLocalText(value('copy'), 1024 * 1024), fillGaps: true } }),
    ...(flags['review-image-plan'] && { reviewImagePlan: true }),
  });
  if (!result.ok || !result.data?.quoteToken || result.data.templateId !== templateId || result.data.currency !== 'USD' ||
      !Number.isSafeInteger(result.data.maxCostMicros) || result.data.maxCostMicros < 0) throw Error(result.data?.error ?? 'No valid saved-template quote. Nothing started.');
  return result.data;
}
