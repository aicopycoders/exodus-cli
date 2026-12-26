import { getApiUrl } from './client.js';

/** Never forward a local file or the member's credentials through a redirect. */
export async function transferLanderFile(uploadUrl: string, body: ArrayBuffer | Uint8Array<ArrayBuffer>, contentType: string, sha256: string) {
  let url: URL;
  try { url = new URL(uploadUrl); } catch { throw new Error('Invalid Landers upload destination.'); }
  if (url.origin !== new URL(getApiUrl()).origin || url.pathname !== '/landers/upload' || url.username || url.password ||
      !url.searchParams.get('fileId') || !url.searchParams.get('token') || (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)))) throw new Error('Invalid Landers upload destination.');
  const res = await fetch(url, { method: 'POST', body, redirect: 'error', credentials: 'omit',
    headers: { 'Content-Type': contentType } }).catch(() => { throw new Error('Upload interrupted. Retry the same import.'); });
  if (!res.ok) throw new Error(`File transfer refused (HTTP ${res.status}). Retry the same import.`);
  const receipt = await res.json().catch(() => null);
  if (receipt?.ok !== true || receipt.file?.sha256 !== sha256) throw new Error('File verification failed. Retry the same import.');
}
