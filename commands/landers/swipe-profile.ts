import { outsideLine } from "../../lib/outside-text.js";

export type CliSwipeDepthLevel = 'L1' | 'L2' | 'L3' | 'L4' | 'L5';
export type CliSwipeDepthSpec = {
  level: CliSwipeDepthLevel;
  number: 1 | 2 | 3 | 4 | 5;
  label: string;
  shortTag: string;
  holds: string;
  frees: string;
  copySummary: string;
  layoutSummary: string;
  imageSummary: string;
  keeps: string;
  changes: string;
};

export const CLI_SWIPE_DEPTH_LEVELS: readonly CliSwipeDepthLevel[] = ['L1', 'L2', 'L3', 'L4', 'L5'] as const;
export const CLI_DEFAULT_SWIPE_DEPTH_LEVEL: CliSwipeDepthLevel = 'L3';
export type CliSwipePageKind = 'quiz' | 'advertorial' | 'vsl' | 'pdp' | 'checkout' | 'opt-in' | 'sales-page' | 'unknown';
export type CliCapturedQuizStep = {
  stepNumber: number;
  question: string;
  subtitle?: string;
  choices: string[];
  inputKind: 'choice' | 'multi-choice' | 'number' | 'text' | 'result';
  progressText?: string;
};
export type CliCapturedQuizFlow = {
  detected: true;
  stepCount: number;
  hasResultScreen: boolean;
  steps: CliCapturedQuizStep[];
  resultHeadline?: string;
  resultSummary?: string;
  capped?: boolean;
};

export type CliSwipeDetectedInputKind =
  | 'top-n'
  | 'listicle'
  | 'quiz'
  | 'vsl'
  | 'pdp'
  | 'opt-in'
  | 'checkout'
  | 'editorial'
  | 'sales-page'
  | 'generic';

const CLI_SWIPE_DETECTED_INPUT_KINDS: readonly string[] = [
  'top-n', 'listicle', 'quiz', 'vsl', 'pdp', 'opt-in', 'checkout', 'editorial', 'sales-page', 'generic',
] satisfies readonly CliSwipeDetectedInputKind[];

export type CliSwipeDetectedProfile = {
  inputKind: CliSwipeDetectedInputKind;
  detectedItemCount?: number;
  hasVideoPlayer?: boolean;
  hasCalendarLink?: boolean;
  hasOfferStack?: boolean;
  quizStepCount?: number;
  summaryLine: string;
};

export type CliSwipeRecommendedInput = {
  flag: string;
  placeholder: string;
  label: string;
  defaultValue?: number;
};

export type CliSwipeDynamicInputFlags = {
  picks?: string[];
  items?: number;
  questions?: number;
  outcomes?: number;
  videoUrl?: string;
  offerNote?: string;
  angle?: string;
};

export const CLI_SWIPE_PAGE_TYPE_LABELS: Readonly<Record<CliSwipePageKind, string>> = {
  quiz: 'Interactive Quiz',
  advertorial: 'Advertorial',
  vsl: 'VSL',
  pdp: 'Product Page (PDP)',
  checkout: 'Checkout',
  'opt-in': 'Opt-in',
  'sales-page': 'Sales Page',
  unknown: 'Landing Page',
};

export const CLI_SWIPE_LOCALHOST_ERROR =
  "Localhost or private network links can't be swiped directly. Pass a live public link — or use 'exodus landers iterate <pageId>' to remix a page already in Exodus.";

export const CLI_SWIPE_DIRECT_VIDEO_ERROR =
  'Paste a web page link, not a direct video or media file (like YouTube, TikTok, Vimeo, or .mp4).';

const CLI_DIRECT_MEDIA_EXT_RE = /\.(?:mp4|mov|webm|m4v|avi|mkv|mp3|wav|pdf)$/i;

export function isCliDirectVideoOrMediaUrl(url: URL): boolean {
  const host = url.hostname.trim().toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
  const pathname = url.pathname.toLowerCase();
  if (CLI_DIRECT_MEDIA_EXT_RE.test(pathname)) return true;
  if (host === 'youtu.be') return true;
  if (
    (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') &&
    (/^\/watch(?:\/|$)/.test(pathname) ||
      /^\/shorts(?:\/|$)/.test(pathname) ||
      /^\/embed(?:\/|$)/.test(pathname) ||
      /^\/live(?:\/|$)/.test(pathname))
  ) {
    return true;
  }
  if ((host === 'vimeo.com' || host === 'player.vimeo.com') && /^\/(?:video\/)?\d+(?:\/|$)/.test(pathname)) {
    return true;
  }
  if (
    (host === 'tiktok.com' || host === 'm.tiktok.com' || host === 'vm.tiktok.com') &&
    (host === 'vm.tiktok.com' ? pathname.length > 1 : /\/video\/\d+/.test(pathname))
  ) {
    return true;
  }
  if (host === 'instagram.com' && /^\/(?:reel|reels)(?:\/|$)/.test(pathname)) {
    return true;
  }
  if (host === 'loom.com' && /^\/(?:share|embed)\//.test(pathname)) {
    return true;
  }
  return false;
}

function isPrivateIpv4(a: number, b: number): boolean {
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

export function isCliPrivateOrLocalHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host) return false;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.lan') ||
    host.endsWith('.home') ||
    host === '::1' ||
    host === '::' ||
    host === '0:0:0:0:0:0:0:1' ||
    host === '0:0:0:0:0:0:0:0'
  ) {
    return true;
  }
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4) {
    const octets = ipv4.slice(1).map(Number);
    if (octets.every(n => n >= 0 && n <= 255)) {
      return isPrivateIpv4(octets[0]!, octets[1]!);
    }
  }
  if (host.startsWith('::ffff:')) {
    const tail = host.slice(7);
    const mappedV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(tail);
    if (mappedV4) {
      const octets = mappedV4.slice(1).map(Number);
      if (octets.every(n => n >= 0 && n <= 255)) return isPrivateIpv4(octets[0]!, octets[1]!);
    }
    const mappedHex = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(tail);
    if (mappedHex) {
      const hi = Number.parseInt(mappedHex[1]!, 16);
      return isPrivateIpv4((hi >> 8) & 0xff, hi & 0xff);
    }
  }
  if (/^f[cd][0-9a-f]{2}:/i.test(host) || /^fe[89ab][0-9a-f]:/i.test(host)) {
    return true;
  }
  return false;
}

export function assertCliPublicSwipeUrl(rawUrl: string): void {
  const trimmed = rawUrl.trim();
  if (!trimmed) return;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  const parsed = URL.canParse(candidate) ? new URL(candidate) : null;
  if (!parsed) return;
  if (isCliPrivateOrLocalHost(parsed.hostname)) {
    throw new Error(CLI_SWIPE_LOCALHOST_ERROR);
  }
  if (isCliDirectVideoOrMediaUrl(parsed)) {
    throw new Error(CLI_SWIPE_DIRECT_VIDEO_ERROR);
  }
}

/**
 * The profile as the CLI prints it: a kind from the CLI's own list, counts that are numbers, and the page's summary
 * on one line. The summary is built from the captured page, so it is shown as that page's words, not as CLI text.
 */
export function printableCliSwipeProfile(profile?: CliSwipeDetectedProfile | null): CliSwipeDetectedProfile | null {
  if (!profile || typeof profile !== 'object') return null;
  const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);
  return {
    inputKind: CLI_SWIPE_DETECTED_INPUT_KINDS.includes(profile.inputKind) ? profile.inputKind : 'generic',
    detectedItemCount: count(profile.detectedItemCount),
    hasVideoPlayer: profile.hasVideoPlayer === true,
    hasCalendarLink: profile.hasCalendarLink === true,
    hasOfferStack: profile.hasOfferStack === true,
    quizStepCount: count(profile.quizStepCount),
    summaryLine: outsideLine(profile.summaryLine),
  };
}

export function formatCliSwipePageType(
  pageKind: CliSwipePageKind | string | undefined,
  quizFlow?: CliCapturedQuizFlow | null,
): string {
  if (quizFlow?.detected && quizFlow.stepCount > 0) {
    return `${CLI_SWIPE_PAGE_TYPE_LABELS.quiz} · ${Number(quizFlow.stepCount)} ${quizFlow.stepCount === 1 ? 'step' : 'steps'} captured`;
  }
  if (pageKind && Object.hasOwn(CLI_SWIPE_PAGE_TYPE_LABELS, pageKind)) {
    return CLI_SWIPE_PAGE_TYPE_LABELS[pageKind as CliSwipePageKind];
  }
  return CLI_SWIPE_PAGE_TYPE_LABELS.unknown;
}

export function formatCliCapturedQuizFlowLines(quizFlow: CliCapturedQuizFlow | null | undefined): string[] {
  if (!quizFlow?.detected || !Array.isArray(quizFlow.steps) || !quizFlow.steps.length) return [];
  const stepWord = quizFlow.stepCount === 1 ? 'step' : 'steps';
  const resultTag = quizFlow.hasResultScreen ? ' + result screen' : '';
  const cappedTag = quizFlow.capped ? ', capped' : '';
  const lines = [
    `Captured quiz flow (${Number(quizFlow.stepCount)} ${stepWord}${resultTag}${cappedTag}):`,
    ...quizFlow.steps.map(step => {
      const choiceCount = Array.isArray(step.choices) ? step.choices.length : 0;
      const choiceTag = choiceCount > 0 ? ` (${choiceCount} ${choiceCount === 1 ? 'option' : 'options'})` : '';
      return `  Step ${Number(step.stepNumber)}: ${outsideLine(step.question)}${choiceTag}`;
    }),
  ];
  const resultHeadline = outsideLine(quizFlow.resultHeadline);
  if (resultHeadline) lines.push(`  Result screen: ${resultHeadline}`);
  return lines;
}

export function inferCliInputKind(
  profile?: CliSwipeDetectedProfile | null,
  pageKind?: CliSwipePageKind | string,
  quizFlow?: CliCapturedQuizFlow | null,
): CliSwipeDetectedInputKind {
  if (profile?.inputKind) return profile.inputKind;
  if (pageKind === 'quiz' || quizFlow?.detected) return 'quiz';
  switch (pageKind) {
    case 'vsl':
      return 'vsl';
    case 'pdp':
      return 'pdp';
    case 'sales-page':
      return 'sales-page';
    case 'opt-in':
      return 'opt-in';
    case 'checkout':
      return 'checkout';
    case 'advertorial':
      return 'editorial';
    default:
      return 'generic';
  }
}

