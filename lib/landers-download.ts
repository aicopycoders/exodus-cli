import { requireLocalPath } from './read-bytes.js';
import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { link, mkdir, open, unlink } from 'node:fs/promises';
import path from 'node:path';
import * as api from './landers-api.js';
import { getDashboardUrl } from './client.js';
import { pinDownloadRequest } from './landers-format-pin.js';

/** The server's own ceiling for a saved page export (MAX_LANDER_DOWNLOAD_BYTES). */
const DOWNLOAD_LIMIT = 25 * 1024 * 1024;
const tooLarge = () => new Error('The export is larger than Landers allows. Nothing was saved.');

/** https, or plain http only to this computer (a local dashboard). Relative paths resolve against dashboard URL. */
function exportAddress(raw: string) {
  let url: URL;
  try {
    url = raw.startsWith('/') ? new URL(raw, getDashboardUrl()) : new URL(raw);
  } catch { throw new Error('Invalid export link.'); }
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (url.username || url.password || !(url.protocol === 'https:' || url.protocol === 'http:' && local)) throw new Error('Invalid export link.');
  return url;
}

export async function savedVersion(pageId: string, requested?: string) {
  return (await savedVersionInfo(pageId, requested)).id;
}

export async function savedVersionInfo(pageId: string, requested?: string) {
  const list = await api.versions(pageId);
  const id = requested ?? list.currentVersionId;
  if (!id || !list.versions.some(v => v.id === id)) throw new Error(`No matching saved version on page ${pageId}.`);
  return { id, parentPageId: list.parentPageId };
}

export async function downloadPage(workspaceId: string, pageId: string, versionId: string, folder: string) {
  requireLocalPath(folder);
  const scope = createHash('sha256').update(JSON.stringify([getDashboardUrl(), workspaceId, pageId, versionId])).digest('hex');
  const order = { workspaceId, pageId, versionId, requestKey: await pinDownloadRequest(scope) };
  const finished = new Set<string>();
  for (;;) {
    const result = await api.download(order);
    if ('kind' in result) {
      order.requestKey = await pinDownloadRequest(scope, { previous: order.requestKey, next: result.requestKey });
      console.error(`Download step ${result.reason}; ${result.reason === 'superseded' ? 'continuing from the newer passing Check' : 'retrying with a new request key'}.`);
      continue;
    }
    if ('jobId' in result) {
      if (finished.has(result.jobId)) throw new Error(`The download is stuck on request ${result.jobId}. Check it with: exodus landers status ${result.jobId}, then try again.`);
      await api.follow(result.jobId);
      finished.add(result.jobId);
      continue;
    }
    const { filename, url } = result;
    if (!filename || /[/\\:\x00-\x1f]/.test(filename) || !/\.(html?|zip)$/i.test(filename)) throw new Error('Invalid export filename.');
    // Storage is not the dashboard. Never attach API credentials to this request.
    const res = await fetch(exportAddress(url), { credentials: 'omit', redirect: 'error' });
    if (!res.ok || !res.body) throw new Error(`Artifact download failed (HTTP ${res.status}).`);
    if (Number(res.headers.get('content-length') ?? 0) > DOWNLOAD_LIMIT) throw tooLarge();
    await mkdir(folder, { recursive: true });
    const file = path.resolve(folder, filename);
    const temp = path.join(folder, `.pending-${randomUUID()}`);
    const handle = await open(temp, 'wx', 0o600);
    try {
      const digest = createHash('sha256');
      let bytes = 0;
      try {
        const reader = res.body.getReader();
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          bytes += chunk.value.byteLength;
          if (bytes > DOWNLOAD_LIMIT) { await reader.cancel(); throw tooLarge(); }
          await handle.writeFile(chunk.value);
          digest.update(chunk.value);
        }
        if (!bytes) throw new Error('Downloaded artifact is empty.');
        await handle.sync();
      } finally { await handle.close(); }
      // Publish a complete artifact once. A replay may find these exact bytes, never overwrite a different file.
      try { await link(temp, file); } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
        const held = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
        try {
          const stat = await held.stat();
          if (!stat.isFile() || stat.size !== bytes) throw err;
          const existing = createHash('sha256');
          for await (const chunk of held.createReadStream({ autoClose: false })) existing.update(chunk);
          if (!digest.digest().equals(existing.digest())) throw err;
        } finally { await held.close(); }
      }
    } finally { await unlink(temp); }
    return { pageId, versionId, file };
  }
}
