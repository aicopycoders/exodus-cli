import { apiPostDashboard } from './client.js';
import { resolveBrandWorkspaceId } from './landers-brand-pin.js';
import { follow, followOptionsFromFlags, links } from './landers-api.js';
import { captureFlags, captureFields } from './landers-capture-fields.js';
import { AD_IN_FRONT_FLAGS, appendCliAdInFrontNote, parseCliAdInFrontFlags } from './landers-ad-in-front.js';
import { MODEL_OVERRIDE_FLAGS, parseCliModelOverrides } from './landers-model-flags.js';

const pins = ['brand', 'session', 'capture', 'page', 'version'];
const options = {
  open: ['offer', 'mode'],
  quote: ['offer', 'mode', 'request-key', 'inspection', 'notes', 'level', 'swipe-level', 'choices', ...AD_IN_FRONT_FLAGS, ...MODEL_OVERRIDE_FLAGS, ...captureFlags],
  start: ['request-key', 'quote-token', 'max-micros', 'wait', 'timeout'],
};
export const swipeRemakeSwitches = { 'swipe-remake': [...pins, ...new Set(Object.values(options).flat()), 'json'] };
export const swipeRemakeHelp = `exodus landers swipe-remake open|quote|start --brand ID --session ID --capture JOB --page ID --version ID [--json]
open: show recognized parts and conditional choices. [--offer URL] [--mode copy|both]
quote: add --inspection HASH --request-key KEY [--notes TEXT] [--swipe-level L1|L2|L3|L4|L5] [--level rhythm|new-angle] [--writer-model opus-5.6|sonnet-5.6|haiku-5.5|fable-5.2] [--image-model auto|flare|nano-banana-pro|seedream] [--ad-hook TEXT] [--ad-angle TEXT] [--ad-format static|video|ugc] [--choices JSON|-]. Nothing starts. Repeat the same choices and key to recover a lost quote.
For an email signup, add --capture-action HTTPS --capture-email FIELD [--capture-hidden 'list=weekly']. This is not your offer link.
Choices are an array, e.g. [{"target":"headline-123","action":"literal","words":"My headline","consent":true}].
For keep/replace include consent:true and picture:{contentType,base64} with your exact file bytes (10 MiB each, 64 MiB total). Use --choices - to read JSON from stdin. No file paths or remote references.
start: pass the same pins, --request-key KEY --quote-token TOKEN --max-micros N [--wait|--no-wait] [--timeout SECONDS]. If interrupted repeat that exact start, not quote.`;
const root = '/api/v2/landers/swipes/remake';

type Review = { sessionId: string; jobId: string; pageId: string; versionId: string; inspectionHash: string; mode: string; modes: string[];
  offerUrl: string | null; brandDestination: boolean; relation: string; emailSignup?: boolean; parts: { id: string; role: string; actions: string[]; reason: string }[] };
type Quote = { requestKey: string; quoteToken: string; maxCostMicros: number; expiresAt: number; currency: string; notes: string; mode: string; offerUrl: string | null;
  providerMode: 'stand-in' | 'live';
  signupAction?: string; parts: {target: string; action: string; words?: string; pictureDigest?: string}[]; level?: string };

async function post<T>(phase: string, body: Record<string, unknown>) {
  const workspaceId = typeof body.workspaceId === 'string' ? await resolveBrandWorkspaceId(body.workspaceId) : body.workspaceId;
  const r = await apiPostDashboard<T & { error?: string }>(`${root}/${phase}`, { ...body, workspaceId });
  if (!r.ok || r.data?.error) throw Error(r.data?.error || `Swipe request failed (HTTP ${r.status}). Retry the same step.`);
  return r.data;
}

export async function swipeRemakeCommand(phase: string | undefined, flags: Record<string, string | boolean>) {
  if (phase !== 'open' && phase !== 'quote' && phase !== 'start') throw Error(swipeRemakeHelp);
  const allowed = [...pins, 'json', ...options[phase]];
  if (Object.keys(flags).some(k => !allowed.includes(k) || (k !== 'json' && k !== 'wait' && typeof flags[k] !== 'string') || (k === 'wait' && typeof flags[k] !== 'boolean'))) throw Error(swipeRemakeHelp);
  const flag = (k: string) => typeof flags[k] === 'string' ? flags[k] as string : undefined;
  if (pins.some(k => !flag(k)?.trim())) throw Error(swipeRemakeHelp);
  const capture = { workspaceId: flag('brand'), sessionId: flag('session'), jobId: flag('capture'), pageId: flag('page'), versionId: flag('version') };
  const steering = { mode: flag('mode'), offerUrl: flag('offer') };
  if (phase === 'open') {
    const view = await post<Review>(phase, { ...capture, ...steering });
    if (!view.inspectionHash || !Array.isArray(view.parts)) throw Error('The saved capture could not be opened.');
    return flags.json ? JSON.stringify(view) : [
      `Saved capture ${view.jobId} · ${view.pageId} / ${view.versionId}. Inspection: ${view.inspectionHash}`,
      `${view.relation}; ${view.brandDestination ? 'Brand' : 'Selected'} destination: ${view.offerUrl ?? '(none)'}. Mode: ${view.mode}. Available: ${view.modes.join(', ')}.`,
      ...(view.emailSignup ? ['Email signup: use --capture-action and --capture-email to connect the form. Standalone downloads cannot submit it.'] : []),
      'Recognized parts (placements checked again when building):',
      ...view.parts.map(p => `${p.id} (${p.role}): ${p.actions.join(', ') || 'Inspect only'} — ${p.reason}`),
    ].join('\n');
  }
  const requestKey = flag('request-key');
  if (!requestKey || !/^[\w-]{8,100}$/.test(requestKey)) throw Error(swipeRemakeHelp);
  if (phase === 'quote') {
    if (!/^[a-f0-9]{64}$/.test(flag('inspection') ?? '')) throw Error(swipeRemakeHelp);
    let json = flag('choices');
    if (json === '-') {
      if (process.stdin.isTTY) throw Error('Pipe your choices JSON to stdin.');
      const chunks: Buffer[] = []; let size = 0;
      for await (const chunk of process.stdin) {
        const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        // Base64 expansion of the worker's 64 MiB combined limit plus bounded steering and padding.
        if ((size += bytes.length) > Math.ceil(64 * 1024 * 1024 / 3) * 4 + 65_536) throw Error('Too many picture bytes.');
        chunks.push(bytes);
      }
      json = Buffer.concat(chunks).toString('utf8');
    }
    const adInFront = parseCliAdInFrontFlags(flags);
    const notes = appendCliAdInFrontNote(flag('notes'), adInFront);
    const modelOverrides = parseCliModelOverrides(flags);
    const rawSwipeLevel = flag('swipe-level')?.trim().toUpperCase();
    const swipeLevel = rawSwipeLevel && /^[1-5]$/.test(rawSwipeLevel) ? `L${rawSwipeLevel}` : rawSwipeLevel;
    if (swipeLevel && !/^L[1-5]$/.test(swipeLevel)) throw Error('--swipe-level must be L1, L2, L3, L4, or L5.');
    const q = await post<Quote>(phase, { ...capture, ...steering, requestKey, notes, level: flag('level'),
      ...(swipeLevel ? { swipeLevel } : {}),
      ...modelOverrides,
      captureFields: captureFields(flags), inspectionHash: flag('inspection'), choices: json === undefined ? [] : JSON.parse(json) });
    if ((q.providerMode !== 'stand-in' && q.providerMode !== 'live') || q.currency !== 'USD' || !Number.isSafeInteger(q.maxCostMicros) || q.maxCostMicros <= 0 || !q.quoteToken || q.requestKey !== requestKey) throw Error('Invalid quote. Nothing started.');
    return flags.json ? JSON.stringify(q) : [`Nothing started. ${q.providerMode === 'live' ? 'Live paid remake' : 'Offline rehearsal (no provider charge)'} · ${q.mode} · destination: ${q.offerUrl ?? '(none)'} · notes: ${q.notes || '(none)'}`,
      ...(q.signupAction ? [`Sign-up form address: ${q.signupAction}`] : []),
      ...q.parts.map(c => `${c.target}: ${c.action}${c.words ? ` — ${c.words}` : ''}${c.pictureDigest ? ` · picture ${c.pictureDigest}` : ''}`),
      ...(q.level ? [`Writing level: ${q.level}`] : []), `Maximum: ${q.maxCostMicros} USD micros. Expires: ${new Date(q.expiresAt).toISOString()}.`,
      `To confirm, use start with the same capture and --request-key ${q.requestKey} --max-micros ${q.maxCostMicros} --quote-token ${q.quoteToken}`].join('\n');
  }
  const quoteToken = flag('quote-token'), amount = flag('max-micros');
  if (!quoteToken || !amount || !/^[1-9]\d*$/.test(amount) || !Number.isSafeInteger(Number(amount))) throw Error(swipeRemakeHelp);
  const followOpts = followOptionsFromFlags(flags);
  const job = await post<{ jobId: string; status: string }>(phase, { ...capture, requestKey, quoteToken, maxCostMicros: Number(amount) });
  if (!job.jobId || !job.status) throw Error('Missing job receipt. Repeat the exact start to recover it.');
  if (flags.wait === true) {
    const done = await follow(job.jobId, followOpts);
    const jobLinks = links(done);
    return flags.json
      ? JSON.stringify({ ...done, requestKey, links: jobLinks })
      : [`${done.jobId}: ${done.status}`, done.progress, done.error, ...jobLinks].filter(Boolean).join('\n');
  }
  const payload = { ...job, requestKey, waited: false };
  return flags.json
    ? JSON.stringify(payload)
    : `Remake ${job.jobId}: ${job.status} (request key: ${requestKey}). Follow with exodus landers status ${job.jobId}.`;
}
