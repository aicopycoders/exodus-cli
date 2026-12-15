import { requireLocalPath } from './read-bytes.js';
import { createHash } from 'node:crypto';
import { open, unlink } from 'node:fs/promises';
import { apiGetDashboard, getDashboardAttachment, getDashboardUrl } from './client.js';

type Entry = { path: string; file: { sha256: string } };
type Review = { recorded: false; message: string } | { recorded: true; firstPackageHash: string; finalPackageHash: string; preview: string;
  repairs: { target: string; finding: string; action: string }[];
  stages: { phase: string; entries: Entry[] }[]; finalEntries?: Entry[] };
export async function readFirstDraw(page: string, version: string, digest: string | undefined, output: string | undefined, json: boolean) {
  const path = `/api/v2/landers/pages/${encodeURIComponent(page)}/versions/${encodeURIComponent(version)}/first-draw`;
  if (digest !== undefined || output !== undefined) {
    if (!output || !digest || !/^[a-f0-9]{64}$/.test(digest)) throw Error('Use --file SHA256 --out PATH from the private build review.');
    requireLocalPath(output);
    const response = await getDashboardAttachment(`${path}/${digest}`);
    if (!response.ok || !response.body) throw Error(`Private review file unavailable (HTTP ${response.status}).`);
    const file = await open(output, 'wx', 0o600), hash = createHash('sha256');
    try {
      const reader = response.body.getReader();
      for (;;) { const chunk = await reader.read(); if (chunk.done) break; hash.update(chunk.value); await file.writeFile(chunk.value); }
      if (hash.digest('hex') !== digest) throw Error('The review file did not match its saved digest.');
    } catch (error) { await file.close(); await unlink(output); throw error; }
    await file.close(); console.log(json ? JSON.stringify({ file: output, sha256: digest }) : output); return;
  }
  const { ok, status, data } = await apiGetDashboard<Review>(path, { activeBrandOverride: '' });
  if (!ok) throw Error(`Private build review unavailable (HTTP ${status}).`);
  console.log(json ? JSON.stringify(data) : !data.recorded ? data.message : [
    `First draw: ${data.firstPackageHash}`, `Saved result: ${data.finalPackageHash}`,
    `Saved preview: ${new URL(data.preview, getDashboardUrl()).href}`,
    ...data.repairs.map(r => `${r.target}: ${r.finding} → ${r.action}`),
    ...data.stages.flatMap(s => [`Before ${s.phase} repair:`, ...s.entries.map(e => `  ${e.path}  ${e.file.sha256}`)]),
    ...(data.finalEntries?.map(e => `  Saved ${e.path}  ${e.file.sha256}`) ?? []),
    ...(!data.stages.length ? ['First draw and saved result are identical.'] : []),
  ].join('\n'));
}
