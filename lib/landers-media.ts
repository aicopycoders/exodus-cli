import { requireLocalPath } from './read-bytes.js';
import { resolve } from 'node:path';
import { createLocalFile, readLocalText, replaceLocalText } from './landers-local-file.js';
import { defaultTreeAdapter as tree, parse, type DefaultTreeAdapterTypes } from 'parse5';

type Element = DefaultTreeAdapterTypes.Element;
type ParentNode = DefaultTreeAdapterTypes.ParentNode;

export const CLI_MOTION_MEDIA_KINDS = ['gif', 'mp4', 'youtube', 'vimeo', 'wistia', 'loom'] as const;
export type CliMotionMediaKind = (typeof CLI_MOTION_MEDIA_KINDS)[number];

export const CLI_MOTION_MEDIA_MODES = ['loop', 'vsl'] as const;
export type CliMotionMediaMode = (typeof CLI_MOTION_MEDIA_MODES)[number];

export const CLI_MOTION_MEDIA_ASPECTS = ['16:9', '9:16', '4:5', '1:1'] as const;
export type CliMotionMediaAspect = (typeof CLI_MOTION_MEDIA_ASPECTS)[number];

export type ParsedCliMotionMedia = {
  kind: CliMotionMediaKind;
  embedUrl: string;
  sourceUrl: string;
  providerLabel: string;
  isVideoTag: boolean;
  defaultMode: CliMotionMediaMode;
};

export type CliMotionMediaHtmlSpec = {
  media: ParsedCliMotionMedia;
  mode?: CliMotionMediaMode;
  aspect?: CliMotionMediaAspect;
  posterUrl?: string;
  caption?: string;
  title?: string;
};

export type CliMotionMediaInjectResult = {
  html: string;
  replaced: boolean;
  slotIndex: number;
  totalSlots: number;
  replacedTag?: string;
  embedHtml: string;
};

export type CliMotionMediaInjectFileOptions = {
  filePath: string;
  outPath?: string;
  slotIndex?: number;
  url: string;
  mode?: CliMotionMediaMode;
  aspect?: CliMotionMediaAspect;
  posterUrl?: string;
  caption?: string;
  title?: string;
};

export type CliMotionMediaInjectReceipt = {
  action: 'injected';
  filePath: string;
  outPath: string;
  inPlace: boolean;
  slotIndex: number;
  totalSlots: number;
  replacedTag: string;
  media: ParsedCliMotionMedia;
  mode: CliMotionMediaMode;
  aspect: CliMotionMediaAspect;
  posterUrl?: string;
  caption?: string;
  embedHtml: string;
  bytesWritten: number;
};

const ASPECT_TO_CSS: Readonly<Record<CliMotionMediaAspect, string>> = {
  '16:9': '16 / 9',
  '9:16': '9 / 16',
  '4:5': '4 / 5',
  '1:1': '1 / 1',
};

const SAFE_DATA_GIF_RE = /^data:image\/gif;base64,[A-Za-z0-9+/=\s]+$/i;
const SAFE_RELATIVE_ASSET_RE = /^(?:\/(?!\/)|\.\/)[^\s"'<>\\]+$/i;
const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{6,20}$/;
const VIMEO_ID_RE = /^\d{4,16}$/;
const VIMEO_HASH_RE = /^[A-Za-z0-9]{6,32}$/;
const WISTIA_ID_RE = /^[A-Za-z0-9]{6,32}$/;
const LOOM_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const VIDEO_IFRAME_HOST_RE = /(?:^|\.)(?:youtube\.com|youtube-nocookie\.com|youtu\.be|vimeo\.com|wistia\.com|wistia\.net|loom\.com)$/i;
const HIDDEN_STYLE_RE = /\b(?:display\s*:\s*none|visibility\s*:\s*hidden)\b/i;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeTerminal(value: string): string {
  return value.replace(/\p{Cc}/gu, ' ');
}

function validatePosterUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error('--poster needs a non-empty link.');
  if (/^(?:javascript|vbscript|file|blob|about):/i.test(trimmed) || /^data:/i.test(trimmed)) {
    throw new Error('--poster must be an https:// link or local /path image.');
  }
  if (SAFE_RELATIVE_ASSET_RE.test(trimmed) && !trimmed.includes('..')) {
    return trimmed;
  }
  if (!URL.canParse(trimmed)) {
    throw new Error('--poster must be a valid https:// link or local /path image.');
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'https:') {
    throw new Error('--poster must use https:// (or a local /path image).');
  }
  return parsed.toString();
}

export function normalizeCliMotionMediaMode(raw: string | undefined): CliMotionMediaMode | undefined {
  if (raw === undefined) return undefined;
  const lowered = raw.trim().toLowerCase();
  if (lowered === 'loop' || lowered === 'vsl') return lowered;
  throw new Error(`--mode must be one of: ${CLI_MOTION_MEDIA_MODES.join(', ')}.`);
}

export function normalizeCliMotionMediaAspect(raw: string | undefined): CliMotionMediaAspect | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  if ((CLI_MOTION_MEDIA_ASPECTS as readonly string[]).includes(trimmed)) {
    return trimmed as CliMotionMediaAspect;
  }
  throw new Error(`--aspect must be one of: ${CLI_MOTION_MEDIA_ASPECTS.join(', ')}.`);
}

/**
 * Parse and strictly validate a motion-media URL (YouTube, Vimeo, Wistia, Loom, MP4/WebM, or GIF).
 * Rejects javascript:, data:text/html, http://, and malformed URLs.
 */
export function parseCliMotionMediaUrl(rawUrl: string): ParsedCliMotionMedia | { error: string } {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) {
    return { error: 'Media link is empty. Provide a YouTube, Vimeo, Wistia, Loom, .mp4/.webm, or .gif link.' };
  }
  if (/[\r\n\t\0<>]/.test(trimmed)) {
    return { error: 'Media link contains unsupported control characters or HTML brackets.' };
  }
  if (/^(?:javascript|vbscript|file|blob|about):/i.test(trimmed)) {
    return { error: 'Unsupported link scheme. Use https://, a local /assets/... path, or data:image/gif;base64,...' };
  }

  if (/^data:/i.test(trimmed)) {
    if (SAFE_DATA_GIF_RE.test(trimmed)) {
      const payload = trimmed.slice(trimmed.indexOf(',') + 1).replace(/\s+/g, '');
      if (payload.length >= 8) {
        return {
          kind: 'gif',
          embedUrl: trimmed,
          sourceUrl: trimmed,
          providerLabel: 'Animated GIF',
          isVideoTag: false,
          defaultMode: 'loop',
        };
      }
    }
    return { error: 'Only data:image/gif;base64,... data URIs are allowed (data:text/html and other data URIs are rejected).' };
  }

  if (SAFE_RELATIVE_ASSET_RE.test(trimmed)) {
    if (trimmed.includes('..')) {
      return { error: 'Local media paths cannot contain ".." traversal segments.' };
    }
    const cleanPath = trimmed.split(/[?#]/)[0]!.toLowerCase();
    if (cleanPath.endsWith('.gif')) {
      return {
        kind: 'gif',
        embedUrl: trimmed,
        sourceUrl: trimmed,
        providerLabel: 'Animated GIF',
        isVideoTag: false,
        defaultMode: 'loop',
      };
    }
    if (cleanPath.endsWith('.mp4') || cleanPath.endsWith('.webm')) {
      return {
        kind: 'mp4',
        embedUrl: trimmed,
        sourceUrl: trimmed,
        providerLabel: 'MP4 Loop',
        isVideoTag: true,
        defaultMode: 'loop',
      };
    }
    return { error: 'Local media paths must end with .gif, .mp4, or .webm.' };
  }

  if (!URL.canParse(trimmed)) {
    return { error: 'Invalid media link. Provide a valid https:// link for YouTube, Vimeo, Wistia, Loom, .mp4/.webm, or .gif.' };
  }

  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'https:') {
    return { error: 'Only https:// URLs are allowed for remote motion media.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  const bareHost = host.replace(/^www\./, '');
  const pathname = parsed.pathname;
  const lowerPath = pathname.toLowerCase();

  // YouTube
  if (
    bareHost === 'youtube.com' ||
    bareHost === 'm.youtube.com' ||
    bareHost === 'youtu.be' ||
    bareHost === 'youtube-nocookie.com'
  ) {
    let id: string | null = null;
    if (bareHost === 'youtu.be') {
      id = pathname.split('/').filter(Boolean)[0] ?? null;
    } else if (/^\/watch(?:\/|$)/i.test(pathname)) {
      id = parsed.searchParams.get('v');
    } else {
      const m = /^\/(?:embed|shorts|live)\/([^/?#]+)/i.exec(pathname);
      id = m?.[1] ?? null;
    }
    if (!id || !YOUTUBE_ID_RE.test(id)) {
      return { error: 'Could not extract a valid YouTube video ID from that link.' };
    }
    return {
      kind: 'youtube',
      embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
      sourceUrl: parsed.toString(),
      providerLabel: 'YouTube VSL',
      isVideoTag: false,
      defaultMode: 'vsl',
    };
  }

  // Vimeo
  if (bareHost === 'vimeo.com' || bareHost === 'player.vimeo.com') {
    const segments = pathname.split('/').filter(Boolean);
    let id: string | null = null;
    let hash: string | null = parsed.searchParams.get('h');

    if (bareHost === 'player.vimeo.com') {
      if (segments[0]?.toLowerCase() === 'video' && segments[1] && VIMEO_ID_RE.test(segments[1])) {
        id = segments[1];
      }
    } else if (segments[0] && VIMEO_ID_RE.test(segments[0])) {
      id = segments[0];
      if (!hash && segments[1] && VIMEO_HASH_RE.test(segments[1])) {
        hash = segments[1];
      }
    } else if (segments[0]?.toLowerCase() === 'video' && segments[1] && VIMEO_ID_RE.test(segments[1])) {
      id = segments[1];
    } else if (segments[0]?.toLowerCase() === 'channels' && segments[2] && VIMEO_ID_RE.test(segments[2])) {
      id = segments[2];
    } else if (
      segments[0]?.toLowerCase() === 'groups' &&
      segments[2]?.toLowerCase() === 'videos' &&
      segments[3] &&
      VIMEO_ID_RE.test(segments[3])
    ) {
      id = segments[3];
    }

    if (!id) {
      return { error: 'Could not extract a valid Vimeo video ID from that link.' };
    }
    const safeHash = hash && VIMEO_HASH_RE.test(hash) ? hash : null;
    return {
      kind: 'vimeo',
      embedUrl: `https://player.vimeo.com/video/${id}${safeHash ? `?h=${safeHash}` : ''}`,
      sourceUrl: parsed.toString(),
      providerLabel: 'Vimeo',
      isVideoTag: false,
      defaultMode: 'vsl',
    };
  }

  // Wistia
  if (
    bareHost === 'wistia.com' ||
    bareHost.endsWith('.wistia.com') ||
    bareHost === 'fast.wistia.net' ||
    bareHost === 'wi.st'
  ) {
    let id: string | null = null;
    const mediaMatch = /^\/medias\/([^/?#]+)/i.exec(pathname);
    const iframeMatch = /^\/embed\/iframe\/([^/?#]+)/i.exec(pathname);
    if (mediaMatch?.[1]) id = mediaMatch[1];
    else if (iframeMatch?.[1]) id = iframeMatch[1];
    else id = parsed.searchParams.get('wvideo');

    if (!id || !WISTIA_ID_RE.test(id)) {
      return { error: 'Could not extract a valid Wistia media ID from that link.' };
    }
    return {
      kind: 'wistia',
      embedUrl: `https://fast.wistia.net/embed/iframe/${id}`,
      sourceUrl: parsed.toString(),
      providerLabel: 'Wistia',
      isVideoTag: false,
      defaultMode: 'vsl',
    };
  }

  // Loom
  if (bareHost === 'loom.com') {
    const m = /^\/(?:share|embed)\/([^/?#]+)/i.exec(pathname);
    const id = m?.[1] ?? null;
    if (!id || !LOOM_ID_RE.test(id)) {
      return { error: 'Could not extract a valid Loom video ID from that link.' };
    }
    return {
      kind: 'loom',
      embedUrl: `https://www.loom.com/embed/${id}`,
      sourceUrl: parsed.toString(),
      providerLabel: 'Loom',
      isVideoTag: false,
      defaultMode: 'vsl',
    };
  }

  // Direct MP4 / WebM
  if (lowerPath.endsWith('.mp4') || lowerPath.endsWith('.webm')) {
    return {
      kind: 'mp4',
      embedUrl: parsed.toString(),
      sourceUrl: parsed.toString(),
      providerLabel: 'MP4 Loop',
      isVideoTag: true,
      defaultMode: 'loop',
    };
  }

  // Direct Animated GIF
  if (lowerPath.endsWith('.gif')) {
    return {
      kind: 'gif',
      embedUrl: parsed.toString(),
      sourceUrl: parsed.toString(),
      providerLabel: 'Animated GIF',
      isVideoTag: false,
      defaultMode: 'loop',
    };
  }

  return {
    error: 'Unsupported media link. Supported sources: YouTube, Vimeo, Wistia, Loom, direct .mp4/.webm video, or .gif image.',
  };
}

/**
 * Generate responsive, mobile-safe HTML for an animated GIF, looping MP4/WebM, click-to-play VSL, or video iframe.
 */
export function buildCliMotionMediaHtml(spec: CliMotionMediaHtmlSpec): string {
  const { media } = spec;
  const mode: CliMotionMediaMode = spec.mode ?? media.defaultMode;
  const aspect: CliMotionMediaAspect = spec.aspect ?? '16:9';
  const cssAspect = ASPECT_TO_CSS[aspect];
  const caption = spec.caption?.trim();
  const safePoster = spec.posterUrl ? validatePosterUrl(spec.posterUrl) : undefined;
  const title = (spec.title?.trim() || caption || `${media.providerLabel} embed`).slice(0, 200);

  const figcaptionHtml = caption
    ? `\n  <figcaption style="margin-top:8px;font-size:14px;line-height:1.4;color:#4b5563;">${escapeHtml(caption)}</figcaption>`
    : '';

  if (media.kind === 'gif') {
    return [
      `<figure data-xl-motion="gif" data-xl-motion-mode="${mode}" style="margin:0;width:100%;max-width:100%;">`,
      `  <img src="${escapeHtml(media.embedUrl)}" alt="${escapeHtml(title)}" loading="lazy" data-xl-motion="gif" style="width:100%;max-width:100%;height:auto;border-radius:12px;display:block" />${figcaptionHtml}`,
      '</figure>',
    ].join('\n');
  }

  if (media.isVideoTag || media.kind === 'mp4') {
    const posterAttr = safePoster ? ` poster="${escapeHtml(safePoster)}"` : '';
    if (mode === 'loop') {
      return [
        `<figure data-xl-motion="mp4" data-xl-motion-mode="${mode}" style="margin:0;width:100%;max-width:100%;">`,
        `  <video src="${escapeHtml(media.embedUrl)}" autoplay muted loop playsinline preload="metadata"${posterAttr} style="width:100%;max-width:100%;aspect-ratio:${cssAspect};border-radius:12px;display:block;object-fit:cover"></video>${figcaptionHtml}`,
        '</figure>',
      ].join('\n');
    }
    const overlayOnClick =
      "var p=this.parentElement;var v=p&&p.querySelector('video');if(v){v.controls=true;var r=v.play();if(r&&r.catch)r.catch(function(){});}this.style.display='none';";
    const playOverlay = `<button type="button" data-lander-vsl-overlay="1" aria-label="${escapeHtml(`Play ${title}`)}" onclick="${overlayOnClick}" style="position:absolute;inset:0;width:100%;height:100%;border:0;margin:0;padding:16px;background:rgba(0,0,0,0.28);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;cursor:pointer;color:#fff"><span aria-hidden="true" style="width:64px;height:64px;border-radius:9999px;background:rgba(15,23,42,0.82);border:2px solid rgba(255,255,255,0.92);display:inline-flex;align-items:center;justify-content:center;box-shadow:0 8px 24px rgba(0,0,0,0.35)"><svg width="24" height="24" viewBox="0 0 24 24" fill="#ffffff" aria-hidden="true"><polygon points="8,5 20,12 8,19"></polygon></svg></span><span style="font-size:0.875rem;font-weight:600;line-height:1.2;text-shadow:0 1px 4px rgba(0,0,0,0.6)">Click to watch</span></button>`;
    return [
      `<figure data-xl-motion="mp4" data-xl-motion-mode="${mode}" style="margin:0;width:100%;max-width:100%;">`,
      `  <div style="position:relative;width:100%;max-width:100%;aspect-ratio:${cssAspect};overflow:hidden;border-radius:12px;">`,
      `    <video src="${escapeHtml(media.embedUrl)}" playsinline preload="metadata"${posterAttr} style="width:100%;max-width:100%;aspect-ratio:${cssAspect};border-radius:12px;display:block;object-fit:cover"></video>`,
      `    ${playOverlay}`,
      `  </div>${figcaptionHtml}`,
      '</figure>',
    ].join('\n');
  }

  // Hosted iframe VSL/video embed (YouTube, Vimeo, Wistia, Loom)
  return [
    `<figure data-xl-motion="${media.kind}" data-xl-motion-mode="${mode}" style="margin:0;width:100%;max-width:100%;">`,
    `  <div style="position:relative;width:100%;max-width:100%;aspect-ratio:${cssAspect};overflow:hidden;border-radius:12px;background:#000;">`,
    `    <iframe src="${escapeHtml(media.embedUrl)}" title="${escapeHtml(title)}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen style="position:absolute;inset:0;width:100%;height:100%;border:0;display:block;"></iframe>`,
    `  </div>${figcaptionHtml}`,
    '</figure>',
  ].join('\n');
}

function getAttr(el: Element, name: string): string | undefined {
  const lower = name.toLowerCase();
  return el.attrs.find(a => a.name.toLowerCase() === lower)?.value;
}

function isHiddenEl(el: Element): boolean {
  if (getAttr(el, 'hidden') !== undefined) return true;
  if (getAttr(el, 'aria-hidden')?.toLowerCase() === 'true') return true;
  const style = getAttr(el, 'style');
  return Boolean(style && HIDDEN_STYLE_RE.test(style));
}

function isVideoIframe(el: Element): boolean {
  const src = getAttr(el, 'src')?.trim();
  if (!src || !URL.canParse(src)) return false;
  try {
    return VIDEO_IFRAME_HOST_RE.test(new URL(src).hostname.toLowerCase());
  } catch {
    return false;
  }
}

type MediaSlotTarget = {
  element: Element;
  explicitSlot?: number;
  startOffset: number;
  endOffset: number;
  tagName: string;
};

function figureWrapsSingleMedia(fig: Element, child: Element): boolean {
  for (const node of fig.childNodes) {
    if (tree.isTextNode(node)) {
      if (node.value.trim()) return false;
      continue;
    }
    if (tree.isElementNode(node)) {
      if (node === child) continue;
      if (node.tagName === 'figcaption') continue;
      return false;
    }
  }
  return true;
}

function collectMediaSlots(html: string): MediaSlotTarget[] {
  const doc = parse(html, { sourceCodeLocationInfo: true });
  const slots: MediaSlotTarget[] = [];

  function pushTarget(targetEl: Element, explicitSlotStr?: string) {
    const loc = targetEl.sourceCodeLocation;
    if (!loc || typeof loc.startOffset !== 'number' || typeof loc.endOffset !== 'number') return;
    const explicitSlot =
      explicitSlotStr && /^[1-9]\d*$/.test(explicitSlotStr.trim()) ? Number(explicitSlotStr.trim()) : undefined;
    slots.push({
      element: targetEl,
      explicitSlot,
      startOffset: loc.startOffset,
      endOffset: loc.endOffset,
      tagName: targetEl.tagName,
    });
  }

  function walk(parent: ParentNode, inBody: boolean, hiddenAncestor: boolean, depth: number) {
    if (depth > 256) return;
    for (const node of parent.childNodes) {
      if (!tree.isElementNode(node)) continue;
      const tag = node.tagName;
      if (tag === 'script' || tag === 'style' || tag === 'template' || tag === 'noscript') continue;
      const nextInBody = inBody || tag === 'body';
      const nodeHidden = hiddenAncestor || isHiddenEl(node);
      if (nodeHidden) continue;

      if (nextInBody) {
        if (tag === 'figure' && getAttr(node, 'data-xl-motion') !== undefined) {
          pushTarget(node, getAttr(node, 'data-slot'));
          continue;
        }
        if (tag === 'video' || tag === 'picture' || tag === 'img' || (tag === 'iframe' && isVideoIframe(node))) {
          const explicitSlot = getAttr(node, 'data-slot');
          const parentEl =
            node.parentNode && tree.isElementNode(node.parentNode) ? (node.parentNode as Element) : undefined;
          if (parentEl && parentEl.tagName === 'figure' && figureWrapsSingleMedia(parentEl, node)) {
            pushTarget(parentEl, explicitSlot ?? getAttr(parentEl, 'data-slot'));
          } else {
            pushTarget(node, explicitSlot);
          }
          continue;
        }
      }

      walk(node, nextInBody, nodeHidden, depth + 1);
    }
  }

  walk(doc, false, false, 0);
  return slots;
}

/**
 * Deterministically replace 1-based media slot N in an HTML document with responsive motion media HTML.
 */
export function injectCliMotionMediaIntoHtml(
  html: string,
  options: CliMotionMediaHtmlSpec & { slotIndex?: number },
): CliMotionMediaInjectResult {
  const slotIndex = options.slotIndex ?? 1;
  if (!Number.isSafeInteger(slotIndex) || slotIndex < 1) {
    throw new Error('--slot must be a whole number starting at 1.');
  }
  const embedHtml = buildCliMotionMediaHtml(options);
  const slots = collectMediaSlots(html);
  const target = slots.find(s => s.explicitSlot === slotIndex) ?? slots[slotIndex - 1];
  if (!target) {
    return {
      html,
      replaced: false,
      slotIndex,
      totalSlots: slots.length,
      embedHtml,
    };
  }
  const updated = `${html.slice(0, target.startOffset)}${embedHtml}${html.slice(target.endOffset)}`;
  return {
    html: updated,
    replaced: true,
    slotIndex,
    totalSlots: slots.length,
    replacedTag: target.tagName,
    embedHtml,
  };
}

/**
 * Replace slot N (1-based) in a local HTML lander file with motion media and write the updated file.
 */
export async function injectCliMotionMediaIntoFile(
  options: CliMotionMediaInjectFileOptions,
): Promise<CliMotionMediaInjectReceipt> {
  const parsed = parseCliMotionMediaUrl(options.url);
  if ('error' in parsed) {
    throw new Error(parsed.error);
  }
  const slotIndex = options.slotIndex ?? 1;
  const mode: CliMotionMediaMode = options.mode ?? parsed.defaultMode;
  const aspect: CliMotionMediaAspect = options.aspect ?? '16:9';
  const originalHtml = await readLocalText(options.filePath, 10 * 1024 * 1024);

  const injected = injectCliMotionMediaIntoHtml(originalHtml, {
    slotIndex,
    media: parsed,
    mode,
    aspect,
    posterUrl: options.posterUrl,
    caption: options.caption,
    title: options.title,
  });

  if (!injected.replaced) {
    throw new Error(
      `Media item ${slotIndex} not found in ${options.filePath} (found ${injected.totalSlots} replaceable media ${injected.totalSlots === 1 ? 'item' : 'items'}).`,
    );
  }

  const outPath = options.outPath?.trim() || options.filePath;
  await (resolve(requireLocalPath(outPath)) === resolve(options.filePath) ? replaceLocalText(outPath, injected.html) : createLocalFile(outPath, injected.html));
  const bytesWritten = Buffer.byteLength(injected.html, 'utf8');

  return {
    action: 'injected',
    filePath: options.filePath,
    outPath,
    inPlace: outPath === options.filePath,
    slotIndex,
    totalSlots: injected.totalSlots,
    replacedTag: injected.replacedTag ?? 'img',
    media: parsed,
    mode,
    aspect,
    ...(options.posterUrl ? { posterUrl: validatePosterUrl(options.posterUrl) } : {}),
    ...(options.caption?.trim() ? { caption: options.caption.trim() } : {}),
    embedHtml: injected.embedHtml,
    bytesWritten,
  };
}

export const mediaSwitches: Record<string, string[]> = {
  media: ['file', 'slot', 'video', 'gif', 'mode', 'aspect', 'poster', 'caption', 'out', 'json'],
};

export const mediaHelp = `  exodus landers media (--video LINK | --gif LINK) [--file PATH.html [--slot N] [--out PATH.html]]
      [--mode loop|vsl] [--aspect 16:9|9:16|4:5|1:1] [--poster LINK] [--caption TEXT] [--json]
      Generate mobile-safe GIF, looping MP4/WebM, or YouTube/Vimeo/Wistia/Loom VSL embed HTML.`;

export const mediaSubcommandHelp = [
  'Usage:',
  '  exodus landers media --video LINK [options]',
  '  exodus landers media --gif LINK [options]',
  '',
  'Embed animated GIFs, looping MP4/WebM clips, or YouTube/Vimeo/Wistia/Loom VSL videos into landers',
  '(100% offline, $0 cost, mobile Safari autoplay-safe). Omit --file to print ready-to-paste HTML.',
  '',
  'Options:',
  '  --video LINK          YouTube, Vimeo, Wistia, Loom, or direct .mp4/.webm link',
  '  --gif LINK            Animated .gif link (https://, local /path.gif, or data:image/gif;base64,...)',
  '  --file PATH.html     Optional local HTML lander file to patch in place (or to --out)',
  '  --slot N             1-based media item index to replace when --file is set (default: 1)',
  '  --mode loop|vsl      Playback mode (default: loop for mp4/gif, vsl for youtube/vimeo/wistia/loom)',
  '  --aspect RATIO       Aspect ratio: 16:9, 9:16, 4:5, or 1:1 (default: 16:9)',
  '  --poster LINK         Optional https:// or local /path poster image link for <video> tags',
  '  --caption TEXT       Optional <figcaption> text (also used as alt/title)',
  '  --out PATH.html      Optional output path when using --file (defaults to updating --file in place)',
  '  --json               Output machine-readable JSON',
  '',
  'Examples:',
  '  exodus landers media --video "https://www.youtube.com/watch?v=dQw4w9WgXcQ" --mode vsl --json',
  '  exodus landers media --video "https://cdn.example.com/demo.mp4" --mode loop --aspect 4:5 --file lander.html --slot 2',
  '  exodus landers media --gif "https://cdn.example.com/reveal.gif" --file lander.html --slot 1 --out lander-motion.html',
  '',
  'exodus landers --help shows everything.',
].join('\n');

type Flags = Record<string, string | boolean>;

function readFlagString(flags: Flags, key: string): string | undefined {
  const val = flags[key];
  if (val === undefined) return undefined;
  if (typeof val !== 'string' || !val.trim()) {
    throw new Error(`--${key} needs a non-empty value.`);
  }
  return val.trim();
}

export async function mediaCommand(flags: Flags): Promise<string> {
  const videoUrl = readFlagString(flags, 'video');
  const gifUrl = readFlagString(flags, 'gif');
  if (videoUrl && gifUrl) {
    throw new Error('Pass either --video <link> or --gif <link>, not both.');
  }
  if (!videoUrl && !gifUrl) {
    throw new Error(`Provide --video <link> or --gif <link>.\n\n${mediaSubcommandHelp}`);
  }

  const rawUrl = (videoUrl ?? gifUrl)!;
  const parsed = parseCliMotionMediaUrl(rawUrl);
  if ('error' in parsed) {
    throw new Error(parsed.error);
  }
  if (gifUrl && parsed.kind !== 'gif') {
    throw new Error('--gif expects an animated .gif link (use --video for YouTube, Vimeo, Wistia, Loom, or MP4/WebM).');
  }
  if (videoUrl && parsed.kind === 'gif') {
    throw new Error('Use --gif for animated GIF URLs.');
  }

  const mode = normalizeCliMotionMediaMode(readFlagString(flags, 'mode')) ?? parsed.defaultMode;
  const aspect = normalizeCliMotionMediaAspect(readFlagString(flags, 'aspect')) ?? '16:9';
  const posterUrl = readFlagString(flags, 'poster');
  const caption = readFlagString(flags, 'caption');
  const filePath = readFlagString(flags, 'file');
  const outPath = readFlagString(flags, 'out');
  const slotRaw = readFlagString(flags, 'slot');

  if (outPath && !filePath) {
    throw new Error('--out requires --file <path.html>.');
  }

  let slotIndex = 1;
  if (slotRaw !== undefined) {
    if (!/^[1-9]\d*$/.test(slotRaw)) {
      throw new Error('--slot must be a whole number starting at 1.');
    }
    slotIndex = Number(slotRaw);
  }

  if (filePath) {
    const receipt = await injectCliMotionMediaIntoFile({
      filePath,
      outPath,
      slotIndex,
      url: rawUrl,
      mode,
      aspect,
      posterUrl,
      caption,
    });
    if (flags.json === true) {
      return JSON.stringify(receipt, null, 2);
    }
    const kb = Math.round((receipt.bytesWritten / 1024) * 10) / 10;
    return [
      `Injected ${receipt.media.providerLabel} (${receipt.mode} · ${receipt.aspect}) into media item ${receipt.slotIndex} of ${receipt.totalSlots} (replaced <${receipt.replacedTag}>).`,
      `Source: ${sanitizeTerminal(receipt.media.embedUrl)}`,
      `Saved: ${sanitizeTerminal(receipt.outPath)} (${kb} KB)`,
    ].join('\n');
  }

  const safePoster = posterUrl ? validatePosterUrl(posterUrl) : undefined;
  const embedHtml = buildCliMotionMediaHtml({
    media: parsed,
    mode,
    aspect,
    posterUrl: safePoster,
    caption,
  });

  if (flags.json === true) {
    return JSON.stringify(
      {
        action: 'snippet',
        media: parsed,
        mode,
        aspect,
        ...(safePoster ? { posterUrl: safePoster } : {}),
        ...(caption ? { caption } : {}),
        embedHtml,
      },
      null,
      2,
    );
  }

  return [
    `Motion Media Embed — ${parsed.providerLabel} (${mode} · ${aspect})`,
    `Embed link: ${sanitizeTerminal(parsed.embedUrl)}`,
    '',
    embedHtml,
  ].join('\n');
}
