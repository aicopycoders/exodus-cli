import { apiPostDashboard } from './client.js';
import { context } from './landers-api.js';
export async function approveSavedVersion(pageId, versionId) {
    const locked = { activeBrandOverride: '' };
    const { workspaceId } = await context(locked);
    const { ok, status, data } = await apiPostDashboard('/api/v2/landers/approve', { workspaceId, pageId, versionId }, locked);
    if (!ok || !data || data.error || data.pageId !== pageId || data.versionId !== versionId || !Number.isSafeInteger(data.at)) {
        throw new Error(data?.error || `Landers request failed (HTTP ${status}).`);
    }
    return { pageId: data.pageId, versionId: data.versionId, at: data.at };
}
