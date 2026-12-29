import { isLocalPath } from "./read-bytes.js";
import { randomUUID } from 'node:crypto';
import { open, unlink } from 'node:fs/promises';
import { apiPostDashboard } from './client.js';
import type { Job } from './landers-api.js';

export const finishReviewSwitches = {
  tidy: ['version', 'request-key', 'result', 'json'],
  'visual-review': ['version', 'capture', 'yes', 'max-spend', 'request-key', 'screenshot', 'json'],
};
export const finishReviewHelp = `  exodus landers tidy PAGE --version ID [--request-key UUID | --result UUID] [--json]
      Tidy the current version for free. --result reads that request without starting work.
  exodus landers visual-review PAGE --version ID [--screenshot NEW.png | --capture --yes --max-spend USD [--request-key UUID]] [--json]
      Read the latest saved visual review or save the available phone screenshot. Only --capture buys a new review.`;
export type VisualReport = { mode: 'stand-in' | 'live'; decision: 'ship' | 'fix' | null; message: string;
  findings: { change: string; impact: 'high' | 'medium' | 'low'; viewport: string }[] };
type Pin = { pageId: string; versionId: string };
type Tidy = Pin & { sequence: number; jobId: string; status: Job['status']; outcome: 'changed' | 'unchanged' | 'not-tidied' | 'unavailable' | null; savedVersionId?: string };
type Review = Pin & { sequence: number; prepared: boolean; hasPhoneScreenshot: boolean; report: null | { jobId: string; details: VisualReport | null } };

export async function runFinishReviewCommand(command: keyof typeof finishReviewSwitches, workspaceId: string, pageId: string,
  flags: Record<string, string | boolean>, parseUsdMicros: (usd: string) => number): Promise<string> {
  const versionId = flags.version;
  if (!pageId || pageId.startsWith('-') || typeof versionId !== 'string' || !versionId.trim() ||
    Object.keys(flags).some(key => !finishReviewSwitches[command].includes(key)) || flags.json !== undefined && typeof flags.json !== 'boolean') throw new Error(finishReviewHelp);
  const pin = { workspaceId, pageId, versionId };
  async function post<T extends Pin>(choices: object) {
    const { ok, status, data } = await apiPostDashboard<T & { error?: string }>('/api/v2/landers/finish-review', { ...pin, ...choices });
    if (!ok || data?.error) throw new Error(data?.error || `Landers request failed (HTTP ${status}).`);
    if (data?.pageId !== pageId || data.versionId !== versionId) throw new Error('Landers returned a different saved version.');
    return data;
  }
  const supplied = flags['request-key'] ?? flags.result;
  if (supplied !== undefined && (typeof supplied !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(supplied))) throw new Error('Provide a UUID request key.');
  if (command === 'tidy') {
    if (flags.result !== undefined && flags['request-key'] !== undefined) throw new Error(finishReviewHelp);
    const requestKey = supplied ?? randomUUID();
    if (!flags.result) console.error(`Tidy request key: ${requestKey}`);
    const result = await post<Tidy>({ action: flags.result ? 'tidy-result' : 'tidy', requestKey });
    if (flags.json) return JSON.stringify({ ...result, requestKey });
    const outcome = result.outcome === 'changed' ? `Saved a new version: ${result.savedVersionId}.` : result.outcome === 'unchanged' ? 'No changes needed. No new version was saved.' :
      result.outcome === 'not-tidied' ? 'The page did not pass the check. No tidy result was saved.' : result.outcome === 'unavailable' ? 'The tidy result is unavailable.' :
      `View the result: exodus landers tidy ${pageId} --version ${versionId} --result ${requestKey}`;
    return `Version ${result.sequence} (${versionId}) — Tidy: ${result.status}. Request: ${result.jobId}.\n${outcome}`;
  }
  if (flags.capture !== undefined && typeof flags.capture !== 'boolean' || flags.capture && flags.screenshot !== undefined ||
      !flags.capture && [flags.yes, flags['max-spend'], supplied].some(v => v !== undefined)) throw new Error(finishReviewHelp);
  if (flags.capture) {
    if (flags.yes !== true || typeof flags['max-spend'] !== 'string') throw new Error('Capture requires --yes and --max-spend USD. Nothing started.');
    const limit = parseUsdMicros(flags['max-spend']);
    if (!Number.isSafeInteger(limit) || limit < 0) throw new Error('Invalid spending limit.');
    const requestKey = supplied ?? randomUUID();
    const quote = await post<Pin & { quoteToken: string; currency: string; maxCostMicros: number }>({ action: 'quote', requestKey });
    if (quote.currency !== 'USD' || !Number.isSafeInteger(quote.maxCostMicros) || quote.maxCostMicros <= 0 || !quote.quoteToken) throw new Error('Invalid visual review quote. Nothing started.');
    console.error(`Visual review ceiling: $${(quote.maxCostMicros / 1e6).toFixed(2)} USD. Request key: ${requestKey}`);
    if (quote.maxCostMicros > limit) throw new Error('Quote exceeds --max-spend. Nothing started.');
    const job = await post<Pin & Pick<Job, 'jobId' | 'status'>>({ action: 'capture', requestKey, quoteToken: quote.quoteToken, maxCostMicros: quote.maxCostMicros });
    return flags.json ? JSON.stringify({ ...job, requestKey }) : `Visual review of ${versionId}: ${job.status}. Request: ${job.jobId}.\nRead the saved report: exodus landers visual-review ${pageId} --version ${versionId}`;
  }
  if (flags.screenshot !== undefined) {
    const destination = flags.screenshot;
    if (typeof destination !== 'string' || !isLocalPath(destination) || !/\.png$/i.test(destination)) throw new Error('Choose a new .png file for the phone screenshot.');
    const result = await post<Pin & { filename: string; png: string }>({ action: 'screenshot' });
    if (!/^phone-v\d+\.png$/.test(result.filename) || typeof result.png !== 'string' || result.png.length > 4 * 1024 * 1024) throw new Error('Invalid phone screenshot.');
    const bytes = Buffer.from(result.png, 'base64');
    if (!bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) throw new Error('Invalid phone screenshot.');
    const file = await open(destination, 'wx', 0o600).catch(() => { throw new Error('Choose a new writable .png file; no existing file was replaced.'); });
    try { await file.writeFile(bytes); }
    catch { await file.close(); await unlink(destination); throw new Error('Could not save the phone screenshot.'); }
    await file.close();
    return flags.json ? JSON.stringify({ pageId, versionId, screenshot: 'saved', bytes: bytes.length }) : `Phone screenshot saved for version ${versionId}.`;
  }
  const read = await post<Review>({ action: 'read' });
  if (flags.json) return JSON.stringify(read);
  const details = read.report?.details;
  const headline = !read.prepared ? 'A passing check with prepared files is needed.' : !read.report ? 'No saved visual review.' : !details ? 'The saved review details are unavailable.' :
    `${details.mode === 'stand-in' ? 'Offline capture' : 'Live visual review'}: ${details.message}`;
  return [`Version ${read.sequence} (${versionId}) — ${headline}`, ...(details?.findings.map(f => `${f.change} (${f.viewport}, ${f.impact} impact)`) ?? []),
    read.hasPhoneScreenshot ? 'Save the phone screenshot with --screenshot NEW.png.' : 'No saved phone screenshot.'].join('\n');
}
