import { stripVTControlCharacters } from 'node:util';
import { apiPostDashboard } from './client.js';
import { resolveBrandWorkspaceId } from './landers-brand-pin.js';

export const savedTemplatesSwitches = {
  'template-save': ['brand', 'version', 'quote-token', 'max-micros', 'json'],
  'templates-list': ['brand', 'cursor', 'json'],
};
export const savedTemplatesHelp = `  exodus landers template-save PAGE --version VERSION --brand ID [--quote-token TOKEN --max-micros N] [--json]
  exodus landers templates-list --brand ID [--cursor CURSOR] [--json]
Without confirmation, template-save reads your job or quotes the exact version and attempt. If delivery is interrupted, repeat the original confirmation.`;

type Card = { templateId: string; name: string; version: number; sourcePageId: string; sourceVersionId: string; sourceSequence: number; sourceSlotCount: number; modes: string[] };
type Receipt = { jobId: string; status: string; attempt: number; template?: Card; failure?: string };
type Quote = { name: string; attempt: number; sourceSequence: number; maxCostMicros: number; currency: string; quoteToken: string; standInOnly: boolean; previous?: Receipt };
const text = (s: string) => stripVTControlCharacters(s).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ');
const cardLine = (c: Card) => `${c.templateId}\t${text(c.name)} v${c.version}\tsource ${c.sourcePageId} v${c.sourceSequence} (${c.sourceVersionId})\t${c.sourceSlotCount} picture slots\t${c.modes.join(', ') || 'no available build modes'}`;

export async function savedTemplatesCommand(sub: keyof typeof savedTemplatesSwitches, pageId: string | undefined, flags: Record<string, string | boolean>) {
  const value = (key: string) => {
    const v = flags[key];
    if (typeof v !== 'string' || !v.trim()) throw Error(`Provide --${key} with a value.`);
    return v;
  };
  const rawBrand = value('brand');
  async function post<T>(phase: string, body: object) {
    const workspaceId = await resolveBrandWorkspaceId(rawBrand);
    const res = await apiPostDashboard<T & { error?: string }>(`/api/v2/landers/saved-templates/${phase}`, { workspaceId, ...body });
    if (!res.ok || res.data?.error) throw Error(res.data?.error || `Saved template request failed (HTTP ${res.status}).`);
    return res.data;
  }
  if (sub === 'templates-list') {
    const r = await post<{ templates: Card[]; nextCursor: string | null }>('list', flags.cursor === undefined ? {} : { cursor: value('cursor') });
    if (flags.json) return JSON.stringify(r);
    return [...(r.templates.length ? r.templates.map(cardLine) : ['No saved templates in this window.']), ...(r.nextCursor ? [`Next cursor: ${r.nextCursor}`] : [])].join('\n');
  }
  if (!pageId || pageId.startsWith('-')) throw Error('Choose a saved page ID.');
  const versionId = value('version'), confirming = flags['quote-token'] !== undefined || flags['max-micros'] !== undefined;
  let consent;
  if (confirming) {
    const quoteToken = value('quote-token'), raw = value('max-micros');
    if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw))) throw Error('Provide the quoted positive integer --max-micros.');
    consent = { quoteToken, maxCostMicros: Number(raw) };
  }
  const r = await post<Receipt | Quote>(confirming ? 'confirm' : 'open', { pageId, versionId, ...consent });
  if (flags.json) return JSON.stringify(r);
  if ('quoteToken' in r) return [r.previous && `Previous attempt: ${r.previous.status}. ${text(r.previous.failure ?? '')}`,
    `Nothing started. Save ${text(r.name)} from ${pageId} v${r.sourceSequence} (${versionId}), attempt ${r.attempt}.`,
    `Job ceiling (all attempts): ${r.maxCostMicros} USD micros.${r.standInOnly ? ' Offline stand-in only.' : ''}`,
    `To confirm, repeat this command with --quote-token ${r.quoteToken} --max-micros ${r.maxCostMicros}.`].filter(Boolean).join('\n');
  return [`Template save ${r.jobId}, attempt ${r.attempt}: ${r.status}.`, r.failure && text(r.failure), r.template && cardLine(r.template)].filter(Boolean).join('\n');
}
