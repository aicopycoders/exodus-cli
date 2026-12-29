import { randomUUID } from 'node:crypto';
import { apiPostDashboard } from './client.js';
import type { Job } from './landers-api.js';

export const checkHelp = 'exodus landers check PAGE --version ID [--run [--request-key UUID]] [--json]\n  Read the saved Page Check. --run checks this version, or checks it again if already checked. Retry a submission with the same request key.';

type Pin = { pageId: string; versionId: string; sequence: number };
export type CheckResult = Pin & (
  | { action: 'check' | 'recheck'; jobId: string; status: Job['status'] }
  | { action: 'read'; check: null | { status: 'passed' | 'failed' | 'unavailable'; downloadCheck: 'passed' | 'failed' | 'unverified'; failures: number;
      details: null | { missingPictures: { slot: string; label: string; reason: string; sliceId?: string }[]; findings: { label: string; message: string }[] } } }
);

export async function runCheckCommand(workspaceId: string, pageId: string, flags: Record<string, string | boolean>): Promise<string> {
  const versionId = flags.version;
  if (!pageId || pageId.startsWith('-') || typeof versionId !== 'string' || !versionId.trim()) throw new Error(checkHelp);
  const supplied = flags['request-key'];
  if ((flags.run !== undefined && typeof flags.run !== 'boolean') || (flags.json !== undefined && typeof flags.json !== 'boolean') ||
      (supplied !== undefined && (!flags.run || typeof supplied !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(supplied)))) throw new Error(checkHelp);
  const requestKey = flags.run ? supplied || randomUUID() : undefined;
  if (requestKey) console.error(`Check request key: ${requestKey} (retry with --run --request-key ${requestKey})`);
  const { ok, status, data } = await apiPostDashboard<CheckResult & { error?: string }>('/api/v2/landers/check',
    { workspaceId, pageId, versionId, ...(requestKey ? { action: 'run', requestKey } : { action: 'read' }) });
  if (!ok || data?.error) throw new Error(data?.error || `Landers request failed (HTTP ${status}).`);
  if (data.pageId !== pageId || data.versionId !== versionId) throw new Error('Landers returned a different saved version.');
  if (flags.json) return JSON.stringify(data);
  const version = `Version ${data.sequence} (${versionId})`;
  if (data.action !== 'read') return `${version} — ${data.action === 'check' ? 'Page Check' : 'Recheck'}: ${data.status}.\nRequest: ${data.jobId}. View it with exodus landers status ${data.jobId}.\nRead findings with exodus landers check ${pageId} --version ${versionId}.`;
  const { check } = data;
  if (!check) return `${version} — Not checked yet.`;
  const headline = check.downloadCheck === 'passed' ? 'Ready to download' : check.downloadCheck === 'failed'
    ? `${check.failures} ${check.failures === 1 ? 'thing' : 'things'} to fix before you download` : check.status === 'unavailable' ? 'Check unavailable' : 'Check before you download';
  const lines = [`${version} — ${headline}`];
  if (!check.details) lines.push('The check details could not be loaded. Check this version again.');
  else {
    for (const picture of check.details.missingPictures) lines.push(`${picture.label}: ${picture.reason}`);
    for (const finding of check.details.findings) lines.push(`${finding.label}: ${finding.message}`);
  }
  // A page's authored labels and text aren't trusted terminal control sequences.
  return lines.map(line => line.replace(/\p{Cc}/gu, ' ')).join('\n');
}
