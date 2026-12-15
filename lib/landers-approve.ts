import { apiPostDashboard } from './client.js';
import { context } from './landers-api.js';

export async function approveSavedVersion(pageId: string, versionId: string) {
  const locked = { activeBrandOverride: '' as const };
  const { workspaceId } = await context(locked);
  const { ok, status, data } = await apiPostDashboard<{ pageId: string; versionId: string; at: number; error?: string }>(
    '/api/v2/landers/approve', { workspaceId, pageId, versionId }, locked);
  if (!ok || !data || data.error || data.pageId !== pageId || data.versionId !== versionId || !Number.isSafeInteger(data.at)) {
    throw new Error(data?.error || `Landers request failed (HTTP ${status}).`);
  }
  return { pageId: data.pageId, versionId: data.versionId, at: data.at };
}
