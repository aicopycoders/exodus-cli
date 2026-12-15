import { setTimeout as sleep } from 'node:timers/promises';
import { apiGetDashboard, apiPostDashboard } from './client.js';
import type { Job } from './landers-api.js';

export const swipeCaptureSwitches = { 'swipe-capture': ['brand', 'request-key', 'product', 'json'], 'swipe-choices': ['json'] };
export const swipeCaptureHelp = `  exodus landers swipe-capture URL --brand ID --request-key KEY [--product ID] [--json]
Capture a public page as a private reference. No remake is started. Omit --product to use the dashboard default.
Use 8–100 letters, digits, underscores or hyphens for KEY. If interrupted, repeat the same command and key.`;
export const swipeChoicesHelp = `  exodus landers swipe-choices CAPTURE_JOB [--json]
List the possible choices for your saved reference in the active brand. This does not check the preview or start a remake.`;
const root = '/api/v2/landers/swipes';
type Capture = Pick<Job, 'jobId' | 'status' | 'pageId' | 'versionId' | 'error'> & { sessionId: string };

export async function swipeCaptureCommand(sourceUrl: string | undefined, flags: Record<string, string | boolean>): Promise<string> {
  const { brand: workspaceId, 'request-key': requestKey, product: productId } = flags;
  if (!sourceUrl || sourceUrl.startsWith('-') || typeof workspaceId !== 'string' || !workspaceId.trim() ||
      typeof requestKey !== 'string' || !/^[\w-]{8,100}$/.test(requestKey) ||
      (productId !== undefined && (typeof productId !== 'string' || !productId.trim()))) throw new Error(swipeCaptureHelp);
  let response = await apiPostDashboard<Capture>(root + '/capture',
    { workspaceId, sourceUrl, requestKey, ...(productId && { productId }) }, { activeBrandOverride: '' });
  for (;;) {
    if (!response.ok) throw new Error(response.data?.error || `Capture request failed (HTTP ${response.status}). Retry with the same key.`);
    const capture = response.data;
    if (!capture?.jobId || !capture.sessionId) throw new Error('Missing capture reference. Retry the same command with the same key.');
    switch (capture.status) {
      case 'done':
        if (!capture.pageId || !capture.versionId) throw new Error('The saved capture version is unavailable.');
        return flags.json ? JSON.stringify(capture) : [
          `Saved reference: page ${capture.pageId}, version ${capture.versionId}`,
          `Swipe session: ${capture.sessionId}. Capture job: ${capture.jobId}. No remake was started.`,
          `Show the saved versions: exodus landers versions ${capture.pageId}`,
        ].join('\n');
      case 'failed': case 'cancelled': throw new Error(`Capture ${capture.jobId} ${capture.status}: ${capture.error || 'No reference saved.'}`);
      case 'queued': case 'running':
        await sleep(2000);
        response = await apiGetDashboard<Capture>(`${root}/${encodeURIComponent(capture.jobId)}`, { activeBrandOverride: '' });
        break;
      default: throw new Error('Unknown capture status. Retry the same command with the same key.');
    }
  }
}

const modeNames = { copy: 'Copy only', both: 'Copy and pictures' };
const sourceNames = { 'same-site': 'Same site as the brand link', 'other-site': 'Different site from the brand link', 'no-brand-link': 'No brand link' };
const actionNames = { write: 'write new copy', literal: 'use exact wording', bind: 'use brand details', keep: 'keep', replace: 'replace', omit: 'omit' };
type Mode = keyof typeof modeNames;
type SwipeChoices = {
  jobId: string; sessionId: string; pageId: string; versionId: string; sourceRelation: keyof typeof sourceNames;
  modes: Mode[]; defaultMode: Mode; review: string; limitations: string[];
  parts: { position: number; label: string; slot?: number; lock?: string; candidates: Partial<Record<Mode, (keyof typeof actionNames)[]>> }[];
};

export async function swipeChoicesCommand(args: string[]): Promise<string> {
  const [jobId, format] = args;
  if (!jobId || jobId.startsWith('-') || jobId.length > 128 || /[\s./\\:?#]/u.test(jobId) ||
      args.length > 2 || (format !== undefined && format !== '--json')) throw new Error(swipeChoicesHelp);
  const response = await apiGetDashboard<SwipeChoices>(`${root}/${encodeURIComponent(jobId)}/choices`, { activeBrandOverride: '' });
  if (!response.ok) throw new Error(`Could not read the saved choices (HTTP ${response.status}). Use a current capture from your active brand.`);
  const view = response.data;
  if (view?.jobId !== jobId || !view.pageId || !view.versionId) throw new Error('The reply did not identify this saved capture.');
  if (format === '--json') return JSON.stringify(view);
  return [
    `Saved Swipe: page ${view.pageId}, version ${view.versionId}`,
    `${sourceNames[view.sourceRelation]}. Possible modes: ${view.modes.map(m => modeNames[m]).join(', ')}. Default: ${modeNames[view.defaultMode]}.`,
    ...view.parts.map(part => {
      const picks = view.modes.some(mode => part.candidates[mode]?.length) ? view.modes.map(mode => {
        const actions = part.candidates[mode];
        return `${modeNames[mode]}: ${actions?.length ? actions.map(action => actionNames[action]).join(', ') : 'inspection only'}`;
      }).join('; ') : 'inspection only';
      return `${part.position}. ${part.label}${part.slot !== undefined ? ` (slot ${part.slot})` : ''} — ${picks}${part.lock ? `. ${part.lock}` : ''}`;
    }),
    ...view.limitations, view.review,
  ].join('\n');
}
