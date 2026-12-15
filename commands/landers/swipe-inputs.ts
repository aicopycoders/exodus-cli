import {
  inferCliInputKind,
  printableCliSwipeProfile,
  type CliCapturedQuizFlow,
  type CliSwipeDetectedProfile,
  type CliSwipeDynamicInputFlags,
  type CliSwipePageKind,
  type CliSwipeRecommendedInput,
} from "./swipe-profile.js";
import { parseIntFlag } from "./depth-and-mood.js";

export function resolveCliSwipeRecommendedInputs(
  profile?: CliSwipeDetectedProfile | null,
  pageKind?: CliSwipePageKind | string,
  quizFlow?: CliCapturedQuizFlow | null,
): CliSwipeRecommendedInput[] {
  const inputKind = inferCliInputKind(profile, pageKind, quizFlow);
  switch (inputKind) {
    case 'top-n':
      return [
        { flag: '--picks', placeholder: '<winner,second,...>', label: 'Your picks (winner first, comma- or newline-separated)' },
        { flag: '--items', placeholder: '<n>', label: 'How many ranked items', defaultValue: profile?.detectedItemCount ?? 5 },
      ];
    case 'listicle':
      return [
        {
          flag: '--items',
          placeholder: '<n>',
          label: 'How many list items',
          ...(profile?.detectedItemCount ? { defaultValue: profile.detectedItemCount } : {}),
        },
        { flag: '--angle', placeholder: '<text>', label: 'Core angle or hook (optional)' },
      ];
    case 'quiz': {
      const quizSteps = profile?.quizStepCount ?? quizFlow?.stepCount;
      return [
        {
          flag: '--questions',
          placeholder: '<3-12>',
          label: 'How many questions in your version',
          ...(quizSteps ? { defaultValue: quizSteps } : {}),
        },
        { flag: '--outcomes', placeholder: '<2-5>', label: 'How many result outcomes' },
      ];
    }
    case 'vsl':
      return [
        { flag: '--video-url', placeholder: '<https://...>', label: 'Your video link (YouTube, Vimeo, Wistia, or MP4)' },
        { flag: '--offer-note', placeholder: '<text>', label: 'Offer button reveal note (optional)' },
      ];
    case 'pdp':
    case 'sales-page':
      return [
        { flag: '--offer-note', placeholder: '<text>', label: 'Your offer / price / guarantee callout (optional)' },
        { flag: '--angle', placeholder: '<text>', label: 'Primary angle or hook (optional)' },
      ];
    case 'checkout':
      return [
        { flag: '--offer-note', placeholder: '<text>', label: 'Order offer / guarantee summary (optional)' },
      ];
    case 'opt-in':
      return [
        { flag: '--offer-note', placeholder: '<text>', label: 'Lead magnet or booking link / note (optional)' },
      ];
    case 'editorial':
      return [
        { flag: '--angle', placeholder: '<text>', label: 'Opening hook or story angle (optional)' },
      ];
    default:
      return [
        { flag: '--notes', placeholder: '<text>', label: 'Anything specific to change (optional)' },
      ];
  }
}

/**
 * The flag names, placeholders and labels printed here always come from the CLI's own list for the detected kind
 * (`resolveCliSwipeRecommendedInputs`). The server's `recommendedInputs` only says that there are inputs to show:
 * its text is never printed as a flag to type.
 */
export function formatCliSwipeDetectedProfileLines(
  detected?: CliSwipeDetectedProfile | null,
  recommendedInputs?: CliSwipeRecommendedInput[] | null,
  pageKind?: CliSwipePageKind | string,
  quizFlow?: CliCapturedQuizFlow | null,
): string[] {
  const lines: string[] = [];
  const profile = printableCliSwipeProfile(detected);
  if (profile?.summaryLine) {
    lines.push(`Detected profile (${profile.inputKind}): ${profile.summaryLine}`);
  }
  const hasInputs = (Array.isArray(recommendedInputs) && recommendedInputs.length > 0)
    || !!profile || (!!pageKind && pageKind !== 'unknown') || !!quizFlow?.detected;
  const inputs = hasInputs ? resolveCliSwipeRecommendedInputs(profile, pageKind, quizFlow) : [];
  if (inputs.length > 0) {
    lines.push('Recommended page-specific inputs (swipe-remake quote):');
    for (const item of inputs) {
      const def = item.defaultValue !== undefined ? ` (detected: ${item.defaultValue})` : '';
      lines.push(`  ${item.flag} ${item.placeholder} — ${item.label}${def}`);
    }
  }
  return lines;
}

export function parseCliSwipeDynamicInputFlags(flags: Record<string, string | boolean>): CliSwipeDynamicInputFlags {
  const result: CliSwipeDynamicInputFlags = {};
  if (typeof flags.picks === 'string') {
    const raw = flags.picks;
    const picks = (/\r?\n/.test(raw) ? raw.split(/\r?\n/) : raw.split(','))
      .map(item => item.trim().replace(/^\d+[.)]\s*/, '').trim())
      .filter(Boolean);
    if (!picks.length) {
      throw new Error('--picks needs at least one pick (comma- or newline-separated).');
    }
    result.picks = picks;
  }
  const items = parseIntFlag(typeof flags.items === 'string' ? flags.items : undefined, 'items', 1, 50);
  if (items !== undefined) result.items = items;
  const questions = parseIntFlag(typeof flags.questions === 'string' ? flags.questions : undefined, 'questions', 1, 32);
  if (questions !== undefined) result.questions = questions;
  const outcomes = parseIntFlag(typeof flags.outcomes === 'string' ? flags.outcomes : undefined, 'outcomes', 2, 5);
  if (outcomes !== undefined) result.outcomes = outcomes;
  if (typeof flags['video-url'] === 'string') {
    const videoUrl = flags['video-url'].trim();
    if (!videoUrl || !URL.canParse(videoUrl) || !/^https?:$/i.test(new URL(videoUrl).protocol)) {
      throw new Error('--video-url must be a valid http:// or https:// URL.');
    }
    result.videoUrl = videoUrl;
  }
  if (typeof flags['offer-note'] === 'string') {
    const offerNote = flags['offer-note'].trim();
    if (!offerNote) throw new Error('--offer-note needs a non-empty value.');
    result.offerNote = offerNote;
  }
  if (typeof flags.angle === 'string') {
    const angle = flags.angle.trim();
    if (!angle) throw new Error('--angle needs a non-empty value.');
    result.angle = angle;
  }
  return result;
}

export function buildCliSwipeDynamicNotes(input: CliSwipeDynamicInputFlags, freeformNotes?: string): string {
  const blocks: string[] = [];
  const picks = (input.picks ?? []).map(line => line.trim()).filter(Boolean);
  if (picks.length > 0) {
    const numbered = picks.map((pick, idx) => `${idx + 1}. ${pick.replace(/^\d+[.)]\s*/, '')}`);
    blocks.push(`[Swipe Top Picks:\n${numbered.join('\n')}\n]`);
  }
  if (input.items !== undefined) {
    blocks.push(`[Swipe Item Count: ${input.items}]`);
  }
  if (input.questions !== undefined) {
    blocks.push(`[Swipe Quiz Questions: ${input.questions}]`);
  }
  if (input.outcomes !== undefined) {
    blocks.push(`[Swipe Quiz Outcomes: ${input.outcomes}]`);
  }
  const videoUrl = input.videoUrl?.trim();
  if (videoUrl) {
    blocks.push(`[Swipe Video URL: ${videoUrl}]`);
  }
  const offerNote = input.offerNote?.trim();
  if (offerNote) {
    blocks.push(`[Swipe Offer Callout: ${offerNote}]`);
  }
  const angle = input.angle?.trim();
  if (angle) {
    blocks.push(`[Swipe Angle: ${angle}]`);
  }
  const prefix = blocks.join('\n');
  const tail = freeformNotes?.trim() ?? '';
  if (prefix && tail) return `${prefix}\n\n${tail}`;
  return prefix || tail;
}
