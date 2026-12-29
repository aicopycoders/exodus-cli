import {
  formatCliAdInFrontSummary,
  type CliAdInFrontFormat,
  type CliAdInFrontSpec,
} from "../../lib/landers-ad-in-front.js";
import type { LanderVisualMood } from "../../lib/landers-publish.js";
import {
  CLI_DEFAULT_SWIPE_DEPTH_LEVEL,
  CLI_SWIPE_DEPTH_LEVELS,
  type CliSwipeDepthLevel,
  type CliSwipeDepthSpec,
  type CliSwipeDetectedProfile,
} from "./swipe-profile.js";

export const CLI_SWIPE_DEPTH_SPECS: Readonly<Record<CliSwipeDepthLevel, CliSwipeDepthSpec>> = {
  L1: {
    level: 'L1',
    number: 1,
    label: 'Near-clone',
    shortTag: 'Word for word',
    holds: 'Core format, page skeleton, section beats, page conceit, exact layout, colors, fonts & image framing.',
    frees: 'Brand, product/offer, links, and any exact words/parts you direct.',
    copySummary:
      'Closest Mad-Libs copy swap: keep sentence rhythm and wording intact except brand, product/offer, links, and any specific lines you direct.',
    layoutSummary: 'Exact 1:1 layout, reference color palette, reference fonts, spacing, and visual hierarchy.',
    imageSummary:
      'Image-to-image lock holding camera angle, crop, placement, setting, lighting, and visual style — swap only brand/product identity, logo, and labels.',
    keeps: 'Core format, page skeleton, section beats, page conceit, exact layout, colors, fonts & image framing.',
    changes: 'Brand, product/offer, links, and any exact words/parts you direct.',
  },
  L2: {
    level: 'L2',
    number: 2,
    label: 'Close',
    shortTag: 'Same beats',
    holds: 'Core format, page skeleton, section beats, page conceit, layout, and reference fonts.',
    frees: 'Fresh hero hook, brand accent/CTA/highlight colors, brand voice, lighting & small props.',
    copySummary:
      "Write a fresh hero headline/opening hook in your brand's voice; keep body sections after the hook beat-for-beat (same rhythm and length), reworded for your brand & audience.",
    layoutSummary: 'Exact reference layout, paper/ground, and fonts; adapt accent, CTA, and highlight colors to your brand.',
    imageSummary:
      'Reference camera angle, crop, placement, and setting HELD — refresh lighting, color grade, and small props/surface dressing for your brand.',
    keeps: 'Core format, page skeleton, section beats, page conceit, layout, and reference fonts.',
    changes: 'Fresh hero hook, brand accent/CTA/highlight colors, brand voice, lighting & small props.',
  },
  L3: {
    level: 'L3',
    number: 3,
    label: 'Reinterpreted',
    shortTag: 'Same conceit',
    holds: 'Core format, proven section skeleton, and page conceit (the wrapper & conversion device).',
    frees: 'Full brand color palette & brand fonts, fresh angle, mechanism, proof copy, and brand-native image backgrounds/settings.',
    copySummary:
      'Keep the same page wrapper/conceit and section roles; write fresh headlines, hook, angle, mechanism, and proof copy for your brand & audience.',
    layoutSummary:
      'Keep the proven section skeleton and conversion cadence; shift to your full brand color palette and brand fonts.',
    imageSummary:
      'Same shot type and framing HELD — generate fresh brand-native backgrounds, settings, lighting, and props.',
    keeps: 'Core format, proven section skeleton, and page conceit (the wrapper & conversion device).',
    changes: 'Full brand color palette & brand fonts, fresh angle, mechanism, proof copy, and brand-native image backgrounds/settings.',
  },
  L4: {
    level: 'L4',
    number: 4,
    label: 'Loose',
    shortTag: 'Same skeleton',
    holds: 'Core format and section order / conversion arc ONLY.',
    frees: 'Page conceit (brand-new persuasion story/voice/angle), modernized cards/spacing/rhythm in brand design system, new camera angle & closer crop.',
    copySummary:
      'Keep only the section order and conversion arc; drop the source conceit/wrapper for a brand-new persuasion story, voice, hook, angle, and mechanism.',
    layoutSummary:
      'Keep section order & conversion arc only; modernize cards, spacing, and visual rhythm in your full brand palette & fonts.',
    imageSummary:
      'Same visual role HELD — new camera angle, closer editorial crop, new setting/lighting, and brand-led art direction.',
    keeps: 'Core format and section order / conversion arc ONLY.',
    changes:
      'Page conceit (brand-new persuasion story/voice/angle), modernized cards/spacing/rhythm in brand design system, new camera angle & closer crop.',
  },
  L5: {
    level: 'L5',
    number: 5,
    label: 'Inspired',
    shortTag: 'Format only',
    holds: 'Core format ONLY (listicle stays listicle, PDP stays PDP, quiz stays quiz, story stays story, VSL stays VSL).',
    frees: 'Everything else — brand-new page skeleton, section cadence, bespoke dividers/cards, brand palette & fonts, fresh copy & scenes.',
    copySummary:
      'Keep ONLY the core format and conversion goal; build a brand-new page skeleton, section cadence, conceit, headlines, and 100% original brand-native copy.',
    layoutSummary:
      'Keep ONLY the core format; invent a brand-new page skeleton, section cadence, bespoke dividers/cards, brand palette, and fonts.',
    imageSummary:
      'Brand-new scenes — new composition, framing, setting, lighting, and photography direction native to your brand.',
    keeps:
      'Core format ONLY (listicle stays listicle, PDP stays PDP, quiz stays quiz, story stays story, VSL stays VSL).',
    changes:
      'Everything else — brand-new page skeleton, section cadence, bespoke dividers/cards, brand palette & fonts, fresh copy & scenes.',
  },
};

function formatCliSwipeCoreFormat(profile?: CliSwipeDetectedProfile | null): string | null {
  if (!profile || profile.inputKind === 'generic') return null;
  switch (profile.inputKind) {
    case 'top-n':
      return `Top-${profile.detectedItemCount ?? 5} ranking`;
    case 'listicle':
      return profile.detectedItemCount ? `${profile.detectedItemCount}-item listicle` : 'Listicle';
    case 'quiz':
      return profile.quizStepCount ? `${profile.quizStepCount}-step quiz` : 'Interactive quiz';
    case 'vsl':
      return 'VSL';
    case 'pdp':
      return 'Product page (PDP)';
    case 'editorial':
      return 'Editorial / advertorial';
    case 'sales-page':
      return 'Sales page';
    case 'opt-in':
      return 'Opt-in';
    case 'checkout':
      return 'Checkout';
    default:
      return null;
  }
}

export function formatCliSwipeDepthHolds(
  spec: CliSwipeDepthSpec,
  profile?: CliSwipeDetectedProfile | null,
): string {
  const core = formatCliSwipeCoreFormat(profile);
  if (!core) return spec.holds;
  switch (spec.level) {
    case 'L1':
      return `${core} format, page skeleton, section beats, page conceit, exact layout & image framing.`;
    case 'L2':
      return `${core} format, page skeleton, section beats, and page conceit.`;
    case 'L3':
      return `${core} format, page skeleton, and page conceit (the wrapper & conversion device).`;
    case 'L4':
      return `${core} format and page skeleton (section order & conversion arc) ONLY.`;
    case 'L5':
      return `${core} format only — everything else changes`;
  }
}

export const CLI_VARIATION_CHANGE_PRESETS = {
  product: 'Sell another product with its own button link.',
  persona: 'Speak to another Persona.',
  mechanism: 'Explain another Mechanism.',
  hero: 'Change the main headline and the line under it.',
  'page-look': 'Change the colors, type and spacing without changing the words or images.',
  concept: 'Lead with another supported claim, proof or mechanism.',
  demographic: 'Adapt the wording for the chosen audience.',
  style: 'Change the visual style of the imagery.',
  template: 'Change the named part of the template.',
  custom: '',
  angle:
    'Angle: rewrite the hero hook, lead story, and core direct-response argument from a fresh, distinct angle for this audience.',
  'new-angle':
    'New Angle: rewrite the hero hook, lead story, and core direct-response argument from a fresh, distinct angle for this audience.',
  headlines: 'Write new headlines and subheadings. Keep the rest of the page as it is.',
  images: 'Generate fresh, scroll-stopping images. Keep the copy as it is.',
  pictures: 'Use different pictures. Keep the words as they are.',
  'headlines-images': 'Write new headlines and subheadings, and generate fresh images. Keep the rest of the page as it is.',
  both: 'Write new headlines and subheadings, and use different pictures. Keep the rest of the page as it is.',
  'visual-refresh':
    'Visual Refresh: refresh the visual aesthetic, section pacing, and imagery for a stronger scroll-stopping look while preserving our offer and links.',
  'match-ads':
    'Match My Ads: align the hero headline, opening hook, and lead promise tightly with our winning ad angle while keeping the rest of the page structure intact.',
  'fix-weak-spot':
    'Fix Weak Spot: audit and strengthen the weakest persuasion section — sharpen the mechanism proof, objection handling, and CTA urgency.',
} as const;
export type CliVariationChangePreset = keyof typeof CLI_VARIATION_CHANGE_PRESETS;

export type CliVisualMood = LanderVisualMood | 'warm-lifestyle';

const CLI_MOOD_ALIASES: Readonly<Record<string, CliVisualMood>> = {
  'raw-ugc': 'raw-ugc',
  editorial: 'editorial',
  'clean-editorial': 'editorial',
  'warm-lifestyle': 'warm-lifestyle',
  clinical: 'clinical',
  'clinical-studio': 'clinical',
  'bold-dr': 'bold-dr',
  'high-contrast-dr': 'bold-dr',
};

export const CLI_QUIZ_DEFAULT_QUESTIONS: Readonly<Record<string, number>> = {
  'quiz/diagnostic': 6,
  'quiz/funnel': 4,
  'quiz/plan-builder': 8,
  'quiz/product-finder': 6,
  'quiz/qualification-call': 7,
  'quiz/short-discount-gate': 4,
  'quiz/short-type-to-vsl': 6,
  'quiz/worksheet': 4,
  'quiz/checklist-review': 3,
  'quiz/choice-review': 3,
};

export function normalizeCliSwipeDepth(raw: string): CliSwipeDepthLevel | undefined {
  const trimmed = raw.trim().toUpperCase();
  if (/^[1-5]$/.test(trimmed)) return `L${trimmed}` as CliSwipeDepthLevel;
  if (/^L[1-5]$/.test(trimmed)) return trimmed as CliSwipeDepthLevel;
  return undefined;
}

export function parseCliSwipeLevelFlags(flags: Record<string, string | boolean>): {
  swipeLevel?: CliSwipeDepthLevel;
  level?: 'rhythm' | 'new-angle';
} {
  const rawSwipe = typeof flags['swipe-level'] === 'string' ? flags['swipe-level'] : undefined;
  const rawDepth = typeof flags.depth === 'string' ? flags.depth : undefined;
  const rawLevel = typeof flags.level === 'string' ? flags.level : undefined;

  let swipeLevel: CliSwipeDepthLevel | undefined;
  let level: 'rhythm' | 'new-angle' | undefined;

  if (rawSwipe !== undefined) {
    const parsed = normalizeCliSwipeDepth(rawSwipe);
    if (!parsed) throw new Error('--swipe-level must be 1-5 or L1-L5.');
    swipeLevel = parsed;
  }
  if (rawDepth !== undefined) {
    const parsed = normalizeCliSwipeDepth(rawDepth);
    if (!parsed) throw new Error('--depth must be 1-5 or L1-L5.');
    if (swipeLevel && swipeLevel !== parsed) throw new Error('Conflicting --swipe-level and --depth values.');
    swipeLevel = parsed;
  }
  if (rawLevel !== undefined) {
    const depth = normalizeCliSwipeDepth(rawLevel);
    if (depth) {
      if (swipeLevel && swipeLevel !== depth) throw new Error('Conflicting --level and --swipe-level/--depth values.');
      swipeLevel = depth;
    } else {
      const lowered = rawLevel.trim().toLowerCase();
      if (lowered === 'rhythm' || lowered === 'new-angle') {
        level = lowered;
      } else {
        throw new Error('--level must be 1-5, L1-L5, rhythm, or new-angle.');
      }
    }
  }
  return { ...(swipeLevel ? { swipeLevel } : {}), ...(level ? { level } : {}) };
}

export function parseCliVisualMood(raw: string | undefined): CliVisualMood | undefined {
  if (raw === undefined) return undefined;
  const normalized = CLI_MOOD_ALIASES[raw.trim().toLowerCase()];
  if (!normalized) {
    throw new Error('--mood must be one of: raw-ugc, editorial, clinical, bold-dr, warm-lifestyle (or clean-editorial, clinical-studio, high-contrast-dr).');
  }
  return normalized;
}

export function parseIntFlag(raw: string | undefined, flagName: string, min: number, max: number): number | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) throw new Error(`--${flagName} must be a whole number from ${min} to ${max}.`);
  const n = Number(trimmed);
  if (!Number.isSafeInteger(n) || n < min || n > max) {
    throw new Error(`--${flagName} must be a whole number from ${min} to ${max}.`);
  }
  return n;
}

export function parseCliVariationChange(raw: string | undefined): CliVariationChangePreset | undefined {
  if (raw === undefined) return undefined;
  const normalized = raw.trim().toLowerCase();
  if (!Object.hasOwn(CLI_VARIATION_CHANGE_PRESETS, normalized)) {
    throw new Error(`--change must be one of: ${Object.keys(CLI_VARIATION_CHANGE_PRESETS).join(', ')}.`);
  }
  return normalized as CliVariationChangePreset;
}

export function buildCliVariationInstruction(input: {
  changePreset?: CliVariationChangePreset;
  direction?: string;
  notes?: string;
}): string {
  const presetText = input.changePreset ? CLI_VARIATION_CHANGE_PRESETS[input.changePreset] : '';
  const dirText = input.direction?.trim() ?? '';
  const base = presetText
    ? dirText && !dirText.startsWith(presetText)
      ? `${presetText}\n\n${dirText}`
      : dirText || presetText
    : dirText;
  const noteText = input.notes?.trim() ?? '';
  if (!noteText) return base;
  return base ? `${base}\n\nSpecial notes: ${noteText}` : noteText;
}

const CLI_AD_BRIDGE_HEADER = '[Ad in front]';
const CLI_AD_BRIDGE_DIRECTIVE =
  "BRIDGE RULE: Above-the-fold headline, opening 2 sentences, and hero visual MUST directly continue this ad's exact hook, promise, and visual cue with zero topic reset.";

const CLI_AD_BRIDGE_FORMAT_LABELS: Readonly<Record<CliAdInFrontFormat, string>> = {
  static: 'Static',
  video: 'Video',
  ugc: 'UGC',
};

function cleanAdBridgeInline(value: string | undefined, maxLength: number): string {
  return (value ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, maxLength);
}

export function formatCliAdInFrontBridgeNote(ad: CliAdInFrontSpec | null | undefined): string {
  if (!ad) return '';
  const hook = cleanAdBridgeInline(ad.hook, 280);
  const angle = cleanAdBridgeInline(ad.angle, 280);
  const assetName = cleanAdBridgeInline(ad.assetName, 160);
  const assetUrl = cleanAdBridgeInline(ad.assetUrl, 1000);
  if (!hook && !angle && !assetName && !assetUrl) return '';

  const lines: string[] = [CLI_AD_BRIDGE_HEADER];
  if (ad.format && Object.hasOwn(CLI_AD_BRIDGE_FORMAT_LABELS, ad.format)) {
    lines.push(`Format: ${CLI_AD_BRIDGE_FORMAT_LABELS[ad.format]}`);
  }
  if (hook) lines.push(`Ad Hook: ${hook}`);
  if (angle) lines.push(`Visual/Angle: ${angle}`);
  if (assetName && assetUrl) {
    lines.push(`Creative asset: ${assetName} (${assetUrl})`);
  } else if (assetName) {
    lines.push(`Creative asset: ${assetName}`);
  } else if (assetUrl) {
    lines.push(`Creative asset: ${assetUrl}`);
  }
  lines.push(CLI_AD_BRIDGE_DIRECTIVE);
  return lines.join('\n');
}

export function appendCliAdInFrontBridgeNote(
  existing: string | undefined,
  ad: CliAdInFrontSpec | null | undefined,
  maxLength = 4_000,
): string | undefined {
  const note = formatCliAdInFrontBridgeNote(ad);
  if (!note) return existing;
  const base = (existing ?? '').trim();
  if (!base) return note.slice(0, maxLength);
  const combined = `${base}\n\n${note}`;
  if (combined.length <= maxLength) return combined;
  const budget = Math.max(0, maxLength - note.length - 2);
  return budget > 0 ? `${base.slice(0, budget).trimEnd()}\n\n${note}` : note.slice(0, maxLength);
}

