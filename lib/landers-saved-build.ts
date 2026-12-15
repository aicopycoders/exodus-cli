import { randomUUID } from 'node:crypto';
import { readLocalText } from './landers-local-file.js';
import { apiPostDashboard } from './client.js';
import { follow } from './landers-api.js';

type Quote = { quoteToken: string; templateId: string; version: number; maxCostMicros: number; currency: 'USD' };
const options = { activeBrandOverride: '' } as const;

export async function savedBuild(flags: Record<string, string | boolean>, value: (key: string) => string, micros: (usd: string) => number) {
  const workspaceId = value('brand'), templateId = value('template-id'), confirming = flags['quote-token'] !== undefined;
  const allowed = ['brand', 'template-id', 'json', ...(confirming ? ['quote-token', 'yes', 'max-spend'] :
    ['brief', 'offer-url', 'product', 'name', 'copy', 'fill-gaps', 'request-key', 'review-image-plan'])];
  for (const key of Object.keys(flags)) if (!allowed.includes(key)) throw Error(`--${key} does not apply to this saved-template ${confirming ? 'confirmation' : 'quote'}.`);
  if (confirming) {
    if (flags.yes !== true) throw Error('Nothing started. Confirm the quote with --yes and --max-spend USD.');
    const result = await apiPostDashboard<{ jobId: string; error?: string }>('/api/v2/landers/saved-templates/build-confirm', {
      workspaceId, templateId, quoteToken: value('quote-token'), yes: true, maxCostMicros: micros(value('max-spend')),
    }, options);
    if (!result.ok || !result.data?.jobId) throw Error(result.data?.error ?? 'Delivery unconfirmed. Repeat the original confirmation.');
    return follow(result.data.jobId, options);
  }
  if (flags['review-image-plan'] !== undefined && flags['review-image-plan'] !== true) throw Error('Use --review-image-plan without a value.');
  if (flags['fill-gaps'] !== undefined && !flags.copy) throw Error('Choose --copy before setting its gap policy.');
  const result = await apiPostDashboard<Quote & {error?: string}>('/api/v2/landers/saved-templates/build-quote', {
    workspaceId, templateId, brief: value('brief'), offerUrl: value('offer-url'), requestKey: flags['request-key'] === undefined ? randomUUID() : value('request-key'),
    ...(flags.name !== undefined && { name: value('name') }), ...(flags.product !== undefined && { productId: value('product') }),
    ...(flags.copy !== undefined && { ownCopy: { text: await readLocalText(value('copy'), 1024 * 1024), fillGaps: flags['fill-gaps'] !== false } }),
    ...(flags['review-image-plan'] && { reviewImagePlan: true }),
  }, options);
  if (!result.ok || !result.data?.quoteToken || result.data.templateId !== templateId || result.data.currency !== 'USD' ||
      !Number.isSafeInteger(result.data.maxCostMicros) || result.data.maxCostMicros < 0) throw Error(result.data?.error ?? 'No valid saved-template quote. Nothing started.');
  return result.data;
}
