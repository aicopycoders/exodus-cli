import { usd } from '../../lib/landers-money.js';
import { captureFields, captureFlags } from "../../lib/landers-capture-fields.js";
import { apiPostDashboard } from "../../lib/client.js";
import { resolveBrandWorkspaceId } from "../../lib/landers-brand-pin.js";
import { brandFlags, brandPicks, requireQuotedPicks, type BrandPicks } from "../../lib/landers-brand-choices.js";
import { MODEL_OVERRIDE_FLAGS, parseCliModelOverrides } from "../../lib/landers-model-flags.js";
import { swipeRemakeCommand, swipeRemakeHelp } from "../../lib/landers-swipe-remake.js";
import { AD_IN_FRONT_FLAGS, parseCliAdInFrontFlags, resolveCliAd } from "../../lib/landers-ad-in-front.js";
import {
  CLI_DEFAULT_SWIPE_DEPTH_LEVEL,
  CLI_SWIPE_DEPTH_LEVELS,
  formatCliCapturedQuizFlowLines,
  formatCliSwipePageType,
  printableCliSwipeProfile,
  type CliCapturedQuizFlow,
  type CliSwipeDepthLevel,
  type CliSwipeDepthSpec,
  type CliSwipeDetectedProfile,
  type CliSwipePageKind,
  type CliSwipeRecommendedInput,
} from "./swipe-profile.js";
import {
  buildCliSwipeDynamicNotes,
  formatCliSwipeDetectedProfileLines,
  parseCliSwipeDynamicInputFlags,
} from "./swipe-inputs.js";
import {
  appendCliAdInFrontBridgeNote,
  CLI_SWIPE_DEPTH_SPECS,
  formatCliSwipeDepthHolds,
  parseCliSwipeLevelFlags,
} from "./depth-and-mood.js";
import type { Flags } from "./build-actions.js";
import { outsideLine } from "../../lib/outside-text.js";

export async function runSwipeRemakeWithLevels(phase: string | undefined, flags: Flags): Promise<string> {
  if (phase === 'start') return swipeRemakeCommand('start', flags);
  if (phase !== 'open' && phase !== 'quote') throw new Error(swipeRemakeHelp);
  const pins = ['brand', 'session', 'capture', 'page', 'version'] as const;
  const openAllowed = [...pins, 'json', 'offer', 'mode'];
  const quoteAllowed = [
    ...pins,
    'json',
    'offer',
    'sends-to',
    'mode',
    'request-key',
    'inspection',
    'notes',
    'level',
    'swipe-level',
    'depth',
    'picks',
    'items',
    'questions',
    'outcomes',
    'video-url',
    'offer-note',
    'angle',
    ...AD_IN_FRONT_FLAGS,
    'ad', 'ad-id',
    ...MODEL_OVERRIDE_FLAGS,
    'choices',
    ...captureFlags,
    ...brandFlags,
  ];
  const allowed = phase === 'open' ? openAllowed : quoteAllowed;
  if (Object.keys(flags).some(k => !allowed.includes(k) || (k !== 'json' && typeof flags[k] !== 'string'))) {
    throw new Error(swipeRemakeHelp);
  }
  const flag = (k: string) => (typeof flags[k] === 'string' ? (flags[k] as string) : undefined);
  if (pins.some(k => !flag(k)?.trim())) throw new Error(swipeRemakeHelp);
  const capture = {
    workspaceId: flag('brand'),
    sessionId: flag('session'),
    jobId: flag('capture'),
    pageId: flag('page'),
    versionId: flag('version'),
  };
  const steering = { mode: flag('mode'), offerUrl: flag('offer') };
  const root = '/api/v2/landers/swipes/remake';

  if (phase === 'open') {
    type OpenView = {
      sessionId: string;
      jobId: string;
      pageId: string;
      versionId: string;
      inspectionHash: string;
      mode: string;
      modes: string[];
      offerUrl: string | null;
      brandDestination: boolean;
      relation: string;
      emailSignup?: boolean;
      pageKind?: CliSwipePageKind;
      quizFlow?: CliCapturedQuizFlow | null;
      detectedProfile?: CliSwipeDetectedProfile | null;
      recommendedInputs?: CliSwipeRecommendedInput[];
      defaultSwipeLevel?: CliSwipeDepthLevel;
      swipeLevels?: Array<Partial<CliSwipeDepthSpec> & Pick<CliSwipeDepthSpec, 'level'>>;
      parts: { id: string; role: string; actions: string[]; reason: string }[];
      error?: string;
    };
    const workspaceId = await resolveBrandWorkspaceId(capture.workspaceId);
    const r = await apiPostDashboard<OpenView>(`${root}/open`, { ...capture, workspaceId, ...steering });
    if (!r.ok || r.data?.error) throw new Error(r.data?.error || `Swipe request failed (HTTP ${r.status}). Retry the same step.`);
    const view = r.data;
    if (!view.inspectionHash || !Array.isArray(view.parts)) throw new Error('The saved capture could not be opened.');
    if (flags.json === true) return JSON.stringify(view);
    const levels: CliSwipeDepthSpec[] = Array.isArray(view.swipeLevels) && view.swipeLevels.length
      ? view.swipeLevels.map(s => {
          const fallback = CLI_SWIPE_DEPTH_SPECS[s.level];
          return {
            ...fallback,
            ...s,
            holds: s.holds ?? fallback.holds,
            frees: s.frees ?? fallback.frees,
            copySummary: s.copySummary ?? fallback.copySummary,
            layoutSummary: s.layoutSummary ?? fallback.layoutSummary,
            imageSummary: s.imageSummary ?? fallback.imageSummary,
          };
        })
      : CLI_SWIPE_DEPTH_LEVELS.map(l => CLI_SWIPE_DEPTH_SPECS[l]);
    const defaultLevel = view.defaultSwipeLevel && CLI_SWIPE_DEPTH_LEVELS.includes(view.defaultSwipeLevel)
      ? view.defaultSwipeLevel
      : CLI_DEFAULT_SWIPE_DEPTH_LEVEL;
    // Words that come back with the capture (ids, part names, reasons, summaries) are printed as one line each,
    // after a CLI label or an indent, so none of them can stand as a line of its own.
    const one = outsideLine;
    const profile = printableCliSwipeProfile(view.detectedProfile);
    const pageTypeDisplay = formatCliSwipePageType(view.pageKind, view.quizFlow);
    const quizFlowLines = formatCliCapturedQuizFlowLines(view.quizFlow);
    const profileLines = formatCliSwipeDetectedProfileLines(
      view.detectedProfile,
      view.recommendedInputs,
      view.pageKind,
      view.quizFlow,
    );
    return [
      `Saved capture ${one(view.jobId)} · ${one(view.pageId)} / ${one(view.versionId)}. Inspection: ${one(view.inspectionHash)}`,
      `Page type: ${pageTypeDisplay}`,
      ...profileLines,
      `Relation: ${one(view.relation)}; ${view.brandDestination ? 'Brand' : 'Selected'} destination: ${one(view.offerUrl) || '(none)'}. Mode: ${one(view.mode)}. Available: ${one((Array.isArray(view.modes) ? view.modes : []).join(', '))}.`,
      ...(view.emailSignup ? ['Email signup: use --capture-action and --capture-email to connect the form. Standalone downloads cannot submit it.'] : []),
      ...quizFlowLines,
      `Whole-lander swipe depth (--swipe-level / --depth / --level <1-5|L1-L5>, default ${defaultLevel}; Copy + Layout + Images):`,
      ...levels.flatMap(s => [
        `  ${one(s.level)} (${Number(s.number)}) ${one(s.label)} (${s.level === 'L1' ? 'Exact Copy' : one(s.shortTag)})`,
        `    Holds: ${one(formatCliSwipeDepthHolds(s, profile))}`,
        `    Copy: ${one(s.copySummary)}`,
        `    Layout & Images: ${one(s.layoutSummary)} Images (GPT Image 2.6 Flare): ${one(s.imageSummary)}`,
      ]),
      'Recognized parts (placements checked again when building):',
      ...view.parts.map(p => `  ${one(p.id)} (${one(p.role)}): ${one((Array.isArray(p.actions) ? p.actions : []).join(', ')) || 'Inspect only'} — ${one(p.reason)}`),
    ].join('\n');
  }

  const requestKey = flag('request-key');
  if (!requestKey || !/^[\w-]{8,100}$/.test(requestKey)) throw new Error(swipeRemakeHelp);
  if (!/^[a-f0-9]{64}$/.test(flag('inspection') ?? '')) throw new Error(swipeRemakeHelp);
  const { swipeLevel, level } = parseCliSwipeLevelFlags(flags);
  const modelOverrides = parseCliModelOverrides(flags);
  const dynamicInputs = parseCliSwipeDynamicInputFlags(flags);
  const adInFront = parseCliAdInFrontFlags(flags);
  const hasDynamicInputs = Object.keys(dynamicInputs).length > 0;
  const baseNotes = hasDynamicInputs
    ? buildCliSwipeDynamicNotes(dynamicInputs, flag('notes'))
    : flag('notes');
  const combinedNotes = appendCliAdInFrontBridgeNote(baseNotes, adInFront, Number.POSITIVE_INFINITY);
  if (combinedNotes !== undefined && combinedNotes.length > 4000) {
    throw new Error('Combined swipe inputs and --notes must be at most 4,000 characters.');
  }
  let json = flag('choices');
  if (json === '-') {
    if (process.stdin.isTTY) throw new Error('Pipe your choices JSON to stdin.');
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of process.stdin) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      if ((size += bytes.length) > Math.ceil((64 * 1024 * 1024) / 3) * 4 + 65_536) throw new Error('Too many image bytes.');
      chunks.push(bytes);
    }
    json = Buffer.concat(chunks).toString('utf8');
  }
  type QuoteView = BrandPicks & {
    requestKey: string;
    quoteToken: string;
    maxCostMicros: number;
    expiresAt: number;
    currency: string;
    notes: string;
    mode: string;
    offerUrl: string | null;
    providerMode: 'stand-in' | 'live';
    signupAction?: string;
    parts: { target: string; action: string; words?: string; pictureDigest?: string }[];
    level?: string;
    swipeLevel?: CliSwipeDepthLevel;
    error?: string;
  };
  const workspaceId = await resolveBrandWorkspaceId(capture.workspaceId);
  const picked = await resolveCliAd(flags, workspaceId);
  const picks = await brandPicks(flags);
  const body = {
    ...capture,
    workspaceId,
    ...steering,
    ...picks,
    requestKey,
    notes: combinedNotes,
    sendsTo: flag('sends-to'),
    ...(picked && { adInFront: picked }),
    ...(level ? { level } : {}),
    ...(swipeLevel ? { swipeLevel } : {}),
    ...modelOverrides,
    captureFields: captureFields(flags),
    inspectionHash: flag('inspection'),
    choices: json === undefined ? [] : JSON.parse(json),
  };
  const r = await apiPostDashboard<QuoteView>(`${root}/quote`, body);
  if (!r.ok || r.data?.error) throw new Error(r.data?.error || `Swipe request failed (HTTP ${r.status}). Retry the same step.`);
  const q = r.data;
  if ((q.providerMode !== 'stand-in' && q.providerMode !== 'live') || q.currency !== 'USD' || !Number.isSafeInteger(q.maxCostMicros) || q.maxCostMicros <= 0 || !q.quoteToken || q.requestKey !== requestKey) {
    throw new Error('Invalid quote. Nothing started.');
  }
  requireQuotedPicks(picks, q);
  if (flags.json === true) return JSON.stringify(q);
  const depthSpec = q.swipeLevel ? CLI_SWIPE_DEPTH_SPECS[q.swipeLevel] : undefined;
  return [
    `Nothing started. ${q.providerMode === 'live' ? 'Live paid remake' : 'Offline rehearsal (no provider charge)'} · ${outsideLine(q.mode)} · destination: ${outsideLine(q.offerUrl) || '(none)'} · notes: ${outsideLine(q.notes) || '(none)'}`,
    ...(depthSpec ? [`Swipe depth: ${depthSpec.level} — ${depthSpec.label} (${depthSpec.level === 'L1' ? 'Exact Copy' : depthSpec.shortTag})`] : []),
    ...(q.signupAction ? [`Sign-up form address: ${outsideLine(q.signupAction)}`] : []),
    ...(Array.isArray(q.parts) ? q.parts : []).map(c => `  ${outsideLine(c.target)}: ${outsideLine(c.action)}${c.words ? ` — ${outsideLine(c.words)}` : ''}${c.pictureDigest ? ` · image ${outsideLine(c.pictureDigest)}` : ''}`),
    ...(q.level ? [`Writing level: ${outsideLine(q.level)}`] : []),
    `Maximum: ${usd(q.maxCostMicros)} USD. Expires: ${new Date(q.expiresAt).toISOString()}.`,
    `To confirm, use swipe-remake start with the same capture and --request-key ${q.requestKey} --max-spend ${usd(q.maxCostMicros).slice(1)} --quote-token ${outsideLine(q.quoteToken)}`,
  ].join('\n');
}
