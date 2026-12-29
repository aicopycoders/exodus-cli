import { apiPostDashboard } from './client.js';
import { outsideLine } from './outside-text.js';

export type CliAdInFrontFormat = 'static' | 'video' | 'ugc';

export type CliAdInFrontSpec = {
  hook: string;
  id?: string;
  version?: string;
  body?: string;
  angle?: string;
  format?: CliAdInFrontFormat;
  assetName?: string;
  assetUrl?: string;
};

export const AD_IN_FRONT_FLAGS = ['ad-hook', 'ad-angle', 'ad-format'] as const;

export async function resolveCliAd(flags: Record<string, string | boolean>, workspaceId: string) {
  const id = flags['ad-id'], text = flags.ad;
  if (id === undefined && text === undefined) return;
  if (id !== undefined && text !== undefined || AD_IN_FRONT_FLAGS.some(key => flags[key] !== undefined)) {
    throw Error('Choose just one ad with --ad-id or --ad.');
  }
  const value = id ?? text;
  if (typeof value !== 'string' || !value.trim()) throw Error('Use --ad-id ID or --ad with a link or the ad’s copy.');
  const { ok, data } = await apiPostDashboard<{ ad?: CliAdInFrontSpec; readback?: string; error?: string }>(
    '/api/v2/landers/ad-in-front', { workspaceId, ...(id !== undefined ? { id: value.trim() } : { text: value.trim() }) });
  if (!ok || !data?.ad || !data.readback || id && (data.ad.id !== value.trim() || !data.ad.version)) {
    throw Error(outsideLine(data?.error || 'Could not read the ad. Pick another ad or paste its copy.'));
  }
  console.error(outsideLine(data.readback));
  return data.ad;
}

const AD_FORMAT_LABELS: Readonly<Record<CliAdInFrontFormat, string>> = {
  static: 'Static',
  video: 'Video',
  ugc: 'UGC',
};

const AD_FORMAT_LOOKUP: Readonly<Record<string, CliAdInFrontFormat>> = {
  static: 'static',
  video: 'video',
  ugc: 'ugc',
};

const AD_HEADER = '[Ad in front]';
const AD_MATCH_DIRECTIVE =
  "Match Step 1's hero promise, visual cue, and opening voice directly to this ad for seamless message continuity.";

function cleanInline(value: string | undefined, maxLength: number): string {
  return (value ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, maxLength);
}

function sanitizeTerminal(value: string): string {
  return value.replace(/\p{Cc}/gu, ' ');
}

export function normalizeCliAdFormat(value: string | undefined): CliAdInFrontFormat | undefined {
  if (value === undefined) return undefined;
  const normalized = AD_FORMAT_LOOKUP[value.trim().toLowerCase()];
  if (!normalized) {
    throw new Error('--ad-format must be one of: static, video, ugc.');
  }
  return normalized;
}

export function parseCliAdInFrontFlags(flags: Record<string, string | boolean>): CliAdInFrontSpec | null {
  const rawHook = flags['ad-hook'];
  const rawAngle = flags['ad-angle'];
  const rawFormat = flags['ad-format'];

  if (rawHook !== undefined && (typeof rawHook !== 'string' || !rawHook.trim())) {
    throw new Error('--ad-hook needs a non-empty value.');
  }
  if (rawAngle !== undefined && (typeof rawAngle !== 'string' || !rawAngle.trim())) {
    throw new Error('--ad-angle needs a non-empty value.');
  }
  if (rawFormat !== undefined && (typeof rawFormat !== 'string' || !rawFormat.trim())) {
    throw new Error('--ad-format must be one of: static, video, ugc.');
  }

  const format = normalizeCliAdFormat(typeof rawFormat === 'string' ? rawFormat : undefined);
  const hook = typeof rawHook === 'string' ? cleanInline(rawHook, 280) : '';
  const angle = typeof rawAngle === 'string' ? cleanInline(rawAngle, 280) : undefined;

  if (!hook && !angle) {
    if (format) {
      throw new Error('--ad-format requires --ad-hook or --ad-angle.');
    }
    return null;
  }

  return {
    hook,
    ...(angle ? { angle } : {}),
    ...(format ? { format } : {}),
  };
}

export function formatCliAdInFrontNote(ad: CliAdInFrontSpec | null | undefined): string {
  if (!ad) return '';
  const hook = cleanInline(ad.hook, 280);
  const angle = cleanInline(ad.angle, 280);
  const assetName = cleanInline(ad.assetName, 160);
  const assetUrl = cleanInline(ad.assetUrl, 1000);
  if (!hook && !angle && !assetName && !assetUrl) return '';

  const lines: string[] = [AD_HEADER];
  if (ad.format && Object.hasOwn(AD_FORMAT_LABELS, ad.format)) {
    lines.push(`Format: ${AD_FORMAT_LABELS[ad.format]}`);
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
  lines.push(AD_MATCH_DIRECTIVE);
  return lines.join('\n');
}

export function appendCliAdInFrontNote(
  existing: string | undefined,
  ad: CliAdInFrontSpec | null | undefined,
  maxLength = 4_000,
): string | undefined {
  const note = formatCliAdInFrontNote(ad);
  if (!note) return existing;
  const base = (existing ?? '').trim();
  if (!base) return note.slice(0, maxLength);
  const combined = `${base}\n\n${note}`;
  if (combined.length <= maxLength) return combined;
  const budget = Math.max(0, maxLength - note.length - 2);
  return budget > 0 ? `${base.slice(0, budget).trimEnd()}\n\n${note}` : note.slice(0, maxLength);
}

export function formatCliAdInFrontSummary(ad: CliAdInFrontSpec): string {
  const parts: string[] = [];
  if (ad.format && Object.hasOwn(AD_FORMAT_LABELS, ad.format)) {
    parts.push(`[${AD_FORMAT_LABELS[ad.format]}]`);
  }
  if (ad.hook.trim()) parts.push(`"${ad.hook.trim()}"`);
  if (ad.angle?.trim()) parts.push(`Angle: ${ad.angle.trim()}`);
  return sanitizeTerminal(parts.join(' · '));
}
