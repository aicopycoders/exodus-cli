import { readLocalBytes } from './landers-local-file.js';
import { basename } from 'node:path';
import { apiPostDashboard } from './client.js';
import { follow, type Job } from './landers-api.js';

export const compoundVariationHelp = 'exodus landers variation PAGE --version CURRENT --direction TEXT --file SCENE.png [--json]\n  Make one separate offline checkout variation. If interrupted, repeat with the same version, direction and original file.';

/** Invoked only when --file is present. Wording-only variations retain their normal quote and confirmation. */
export async function compoundVariationCommand(pageId: string, flags: Record<string, string | boolean>): Promise<string> {
  const { version: versionId, direction, file, json } = flags;
  if (!pageId || pageId.startsWith('-') || typeof versionId !== 'string' || !versionId.trim() || typeof direction !== 'string' ||
      !direction.trim() || direction.trim().length > 2_000 || typeof file !== 'string' || !file.trim() ||
      json !== undefined && typeof json !== 'boolean' || Object.keys(flags).some(k => !['version', 'direction', 'file', 'json'].includes(k))) throw Error(compoundVariationHelp);
  const base64 = (await readLocalBytes(file, 2_000_000)).toString('base64');
  const { ok, data, status } = await apiPostDashboard<{ sourcePageId: string; sourceVersionId: string; jobId: string; attempt: number; error?: string }>(
    '/api/v2/landers/compound-variation', { pageId, versionId, direction, filename: basename(file), base64 }, { activeBrandOverride: '' });
  if (!ok) throw Error(data?.error || `Variation unavailable (HTTP ${status}). Repeat the same command with the original file.`);
  if (data.sourcePageId !== pageId || data.sourceVersionId !== versionId || !data.jobId || data.attempt !== 1) throw Error('The receipt is not for this saved version.');
  const result: Job = await follow(data.jobId);
  if (result.jobId !== data.jobId || result.status !== 'done' || !result.pageId || result.pageId === pageId || !result.versionId || result.versionId === versionId ||
      result.pageIds?.length !== 1 || result.pageIds[0] !== result.pageId) throw Error('The original job did not return one separate saved page.');
  const saved = { sourcePageId: pageId, sourceVersionId: versionId, jobId: result.jobId, status: result.status, pageId: result.pageId, versionId: result.versionId };
  return json ? JSON.stringify(saved) : `Saved a separate variation: page ${saved.pageId}, version ${saved.versionId}.\nOriginal job: ${saved.jobId}. Source: ${pageId}, version ${versionId}.`;
}
