import { apiPostDashboard } from './client.js';
import { context } from './landers-api.js';

type CopyReceipt = { requestKey: string; sourcePageId: string; sourceVersionId: string; sessionId: string; pageId: string; versionId: string };

export async function copyLibraryVersion(pageId: string, versionId: string, requestKey: string, name?: string): Promise<CopyReceipt> {
  const locked = { activeBrandOverride: '' as const };
  const { workspaceId } = await context(locked);
  const { ok, status, data } = await apiPostDashboard<CopyReceipt & { error?: string }>(
    '/api/v2/landers/library/copy', { workspaceId, pageId, versionId, requestKey, name }, locked);
  if (!ok || data?.error) throw new Error(data?.error || `Landers request failed (HTTP ${status}). Retry the original copy request key.`);
  if (data?.sourcePageId !== pageId || data.sourceVersionId !== versionId || data.requestKey !== requestKey.toLowerCase() ||
      !data.sessionId || !data.pageId || data.pageId === pageId || !data.versionId || data.versionId === versionId) {
    throw new Error('Copy not confirmed. Retry with the same request key and options.');
  }
  return { requestKey: data.requestKey, sourcePageId: pageId, sourceVersionId: versionId, sessionId: data.sessionId, pageId: data.pageId, versionId: data.versionId };
}
