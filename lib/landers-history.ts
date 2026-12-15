import { apiPostDashboard } from './client.js';

export async function restoreVersion(workspaceId: string, pageId: string, versionId: string, expectedHeadId: string) {
  const { ok, status, data } = await apiPostDashboard<{ pageId: string; versionId: string; error?: string }>(
    '/api/v2/landers/restore', { workspaceId, pageId, versionId, expectedHeadId });
  if (!ok || data?.error) throw new Error(data?.error || `Landers request failed (HTTP ${status}).`);
  return { pageId: data.pageId, versionId: data.versionId };
}
