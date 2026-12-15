import { apiPostDashboard } from './client.js';
export async function restoreVersion(workspaceId, pageId, versionId, expectedHeadId) {
    const { ok, status, data } = await apiPostDashboard('/api/v2/landers/restore', { workspaceId, pageId, versionId, expectedHeadId });
    if (!ok || data?.error)
        throw new Error(data?.error || `Landers request failed (HTTP ${status}).`);
    return { pageId: data.pageId, versionId: data.versionId };
}
