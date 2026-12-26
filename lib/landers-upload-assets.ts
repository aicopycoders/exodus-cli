import path from 'node:path';
import { parse, type DefaultTreeAdapterTypes } from 'parse5';

const IGNORED_DIRS = new Set(['.git', 'node_modules', '__macosx']);
const IGNORED_FILES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini', 'run-record.json']);
const REQUIRED_LINK_RELS = new Set(['stylesheet', 'preload']);
const OPTIONAL_ICON_RELS = new Set(['icon', 'shortcut', 'apple-touch-icon', 'mask-icon']);

const ALLOWED_ASSET_EXTS = new Set([
  // Images
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.avif', '.ico', '.bmp',
  // Video & audio
  '.mp4', '.webm', '.mov', '.m4v', '.ogv', '.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac',
  // Fonts, styles, captions
  '.woff2', '.woff', '.ttf', '.otf', '.eot', '.css', '.vtt',
]);

/** Returns true for OS/VCS/build/scratch junk paths that must never enter page assets. */
export function isIgnoredUploadPath(rawPath: string, isDirectory = false): boolean {
  const parts = rawPath.split('/').filter(Boolean);
  if (!parts.length) return true;
  for (const part of parts) {
    if (IGNORED_DIRS.has(part.toLowerCase())) return true;
  }
  if (isDirectory) return false;
  const base = parts[parts.length - 1]!.toLowerCase();
  return IGNORED_FILES.has(base) || base.startsWith('._') || base.endsWith('.map') || base.startsWith('ref-');
}

/** Allowlist ONLY known page asset extensions plus font-license text files (OFL.txt / LICENSE.txt) under fonts/. */
export function isAllowedPageAssetPath(rawPath: string): boolean {
  const normalized = rawPath.replace(/\\/g, '/').trim();
  if (!normalized || isIgnoredUploadPath(normalized)) return false;
  const lower = normalized.toLowerCase();
  if (/(?:^|\/)fonts\/(?:ofl|license)\.txt$/i.test(lower)) return true;
  const base = lower.split('/').pop() ?? '';
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return false;
  return ALLOWED_ASSET_EXTS.has(base.slice(dot));
}

/** Parses HTML srcset without splitting on commas inside data: URIs (matching preview-policy.ts). */
export function parseSrcsetUrls(srcset: string): string[] {
  const refs: string[] = [];
  for (const match of srcset.matchAll(/(?:^|,)\s*(data:[^,\s]+,[^,\s]*|[^,\s]+)\s*[^,]*/gi)) {
    const ref = match[1]?.trim();
    if (ref) refs.push(ref);
  }
  return refs;
}

export function extractCssRefs(css: string): string[] {
  const cleaned = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const refs: string[] = [];
  for (const match of cleaned.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)/gi)) {
    const ref = match[1] ?? match[2] ?? match[3];
    if (ref) refs.push(ref);
  }
  for (const match of cleaned.matchAll(/@import\s+(?:url\(\s*)?(?:"([^"]+)"|'([^']+)')/gi)) {
    const ref = match[1] ?? match[2];
    if (ref) refs.push(ref);
  }
  return refs;
}

export type ExtractedAssetRef = { ref: string; optional: boolean };

function classifyLinkElement(attrs: readonly { name: string; value: string }[]): 'required' | 'optional' | 'ignore' {
  const rel = attrs.find(a => a.name.toLowerCase() === 'rel')?.value ?? '';
  const rels = rel.toLowerCase().split(/\s+/).filter(Boolean);
  if (rels.some(r => REQUIRED_LINK_RELS.has(r))) return 'required';
  if (rels.some(r => OPTIONAL_ICON_RELS.has(r))) return 'optional';
  return 'ignore';
}

export function extractHtmlAssetRefs(html: string): ExtractedAssetRef[] {
  const doc = parse(html);
  const refs: ExtractedAssetRef[] = [];
  const stack: DefaultTreeAdapterTypes.Node[] = [doc];
  while (stack.length) {
    const node = stack.pop()!;
    if ('attrs' in node) {
      const tag = node.tagName.toLowerCase();
      for (const attr of node.attrs) {
        const name = attr.name.toLowerCase();
        const val = attr.value.trim();
        if (!val) continue;
        if ((name === 'src' || name === 'data-src') && tag !== 'script' && tag !== 'iframe') {
          refs.push({ ref: val, optional: false });
        } else if (name === 'poster' || name === 'data-poster') {
          refs.push({ ref: val, optional: false });
        } else if (name === 'href') {
          if (tag === 'link') {
            const cls = classifyLinkElement(node.attrs);
            if (cls !== 'ignore') refs.push({ ref: val, optional: cls === 'optional' });
          } else if (tag === 'image' || tag === 'use') {
            refs.push({ ref: val, optional: false });
          }
        } else if (name === 'srcset' || name === 'imagesrcset' || name === 'data-srcset') {
          for (const url of parseSrcsetUrls(val)) refs.push({ ref: url, optional: false });
        } else if (name === 'style') {
          for (const url of extractCssRefs(val)) refs.push({ ref: url, optional: false });
        }
      }
      if (tag === 'style' && 'childNodes' in node) {
        const cssText = node.childNodes.map(child => ('value' in child ? child.value : '')).join('');
        for (const url of extractCssRefs(cssText)) refs.push({ ref: url, optional: false });
      }
    }
    if ('childNodes' in node && node.childNodes) {
      for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]!);
    }
  }
  return refs;
}

export type ResolvedAssetRef =
  | { kind: 'external' }
  | { kind: 'disallowed'; path: string }
  | { kind: 'missing'; path: string }
  | { kind: 'found'; sourcePath: string; targetPath: string };

export function buildLowerPathIndex(paths: Iterable<string>): Map<string, string[]> {
  const byLower = new Map<string, string[]>();
  for (const p of paths) {
    const key = p.toLowerCase();
    const list = byLower.get(key);
    if (list) list.push(p);
    else byLower.set(key, [p]);
  }
  return byLower;
}

/**
 * Resolves a local HTML/CSS asset reference against available paths.
 * Enforces the asset extension allowlist, rejects traversal/disallowed files, and performs
 * unique case-insensitive fallback while preserving the exact casing referenced by HTML/CSS.
 */
export function resolvePackageAssetRef(
  fromFile: string,
  rawRef: string,
  available: ReadonlySet<string>,
  byLower: ReadonlyMap<string, readonly string[]>,
): ResolvedAssetRef {
  const trimmed = rawRef.trim();
  if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    return { kind: 'external' };
  }
  const withoutQuery = trimmed.split(/[?#]/, 1)[0] ?? '';
  if (!withoutQuery || withoutQuery === '/') return { kind: 'external' };
  const candidates = new Set<string>([withoutQuery]);
  try { candidates.add(decodeURIComponent(withoutQuery)); } catch { /* keep literal */ }
  const dir = path.posix.dirname(fromFile);
  let primaryNormalized: string | null = null;
  for (const candidate of candidates) {
    const joined = candidate.startsWith('/')
      ? path.posix.normalize(candidate.slice(1))
      : path.posix.normalize(dir === '.' ? candidate : path.posix.join(dir, candidate));
    const normalized = joined.normalize('NFC');
    if (!normalized || normalized.startsWith('../') || normalized === '..') {
      return { kind: 'disallowed', path: candidate };
    }
    if (!primaryNormalized) primaryNormalized = normalized;
    if (!isAllowedPageAssetPath(normalized)) {
      return { kind: 'disallowed', path: normalized };
    }
    if (available.has(normalized)) {
      return { kind: 'found', sourcePath: normalized, targetPath: normalized };
    }
    const ciMatches = byLower.get(normalized.toLowerCase());
    if (ciMatches && ciMatches.length === 1) {
      return { kind: 'found', sourcePath: ciMatches[0]!, targetPath: normalized };
    }
  }
  return primaryNormalized ? { kind: 'missing', path: primaryNormalized } : { kind: 'external' };
}

/** Adds sibling OFL.txt / LICENSE.txt whenever any packaged font under fonts/ is referenced. */
export function appendFontLicenseAssets(
  resolved: Map<string, string>,
  byLower: ReadonlyMap<string, readonly string[]>,
): void {
  for (const targetPath of [...resolved.keys()]) {
    if (!/(?:^|\/)fonts\/[^/]+$/i.test(targetPath) || /\/(?:ofl|license)\.txt$/i.test(targetPath)) continue;
    for (const license of ['OFL.txt', 'LICENSE.txt']) {
      const targetLicense = targetPath.replace(/[^/]+$/, license);
      const matches = byLower.get(targetLicense.toLowerCase());
      if (matches && matches.length === 1 && isAllowedPageAssetPath(targetLicense)) {
        if (!resolved.has(targetLicense)) resolved.set(targetLicense, matches[0]!);
      }
    }
  }
}

export type PackageAssetPlan = {
  /** Maps targetPath (HTML-referenced casing) -> sourcePath (actual path in folder/archive). */
  assets: Map<string, string>;
  missing: string[];
  disallowed: string[];
};

/** Inspects an HTML entry + transitive CSS files using an async/sync CSS reader. */
export async function resolvePackageAssets(
  entryPath: string,
  entryHtml: string,
  available: ReadonlySet<string>,
  readCssText: (sourcePath: string) => Promise<string>,
): Promise<PackageAssetPlan> {
  const byLower = buildLowerPathIndex(available);
  const assets = new Map<string, string>([[entryPath, entryPath]]);
  const missing = new Set<string>();
  const disallowed = new Set<string>();
  const cssQueue: Array<{ targetPath: string; sourcePath: string }> = [];
  const visitedCss = new Set<string>();

  const enqueue = (fromFile: string, rawRefs: readonly ExtractedAssetRef[]) => {
    for (const { ref, optional } of rawRefs) {
      const res = resolvePackageAssetRef(fromFile, ref, available, byLower);
      if (res.kind === 'external') continue;
      if (res.kind === 'disallowed') {
        if (!optional) disallowed.add(res.path);
        continue;
      }
      if (res.kind === 'missing') {
        if (!optional) missing.add(res.path);
        continue;
      }
      if (!assets.has(res.targetPath)) assets.set(res.targetPath, res.sourcePath);
      if (/\.css$/i.test(res.targetPath) && !visitedCss.has(res.sourcePath)) {
        visitedCss.add(res.sourcePath);
        cssQueue.push({ targetPath: res.targetPath, sourcePath: res.sourcePath });
      }
    }
  };

  enqueue(entryPath, extractHtmlAssetRefs(entryHtml));
  while (cssQueue.length) {
    const next = cssQueue.shift()!;
    const cssText = await readCssText(next.sourcePath);
    enqueue(next.targetPath, extractCssRefs(cssText).map(ref => ({ ref, optional: false })));
  }

  appendFontLicenseAssets(assets, byLower);
  return { assets, missing: [...missing].sort(), disallowed: [...disallowed].sort() };
}
