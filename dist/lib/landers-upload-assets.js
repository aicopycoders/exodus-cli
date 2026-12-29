import { parse } from 'parse5';
const IGNORED_DIRS = new Set(['.git', 'node_modules', '__macosx']);
const IGNORED_FILES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini', 'run-record.json']);
const REQUIRED_LINK_RELS = new Set(['stylesheet', 'preload']);
const OPTIONAL_ICON_RELS = new Set(['icon', 'shortcut', 'apple-touch-icon', 'mask-icon']);
const ALLOWED_ASSET_EXTS = new Set([
    '.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.avif', '.ico', '.bmp',
    '.mp4', '.webm', '.mov', '.m4v', '.ogv', '.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac',
    '.woff2', '.woff', '.ttf', '.otf', '.eot', '.css', '.vtt',
]);
export function isIgnoredUploadPath(rawPath, isDirectory = false) {
    const parts = rawPath.split('/').filter(Boolean);
    if (!parts.length)
        return true;
    for (const part of parts) {
        if (IGNORED_DIRS.has(part.toLowerCase()))
            return true;
    }
    if (isDirectory)
        return false;
    const base = parts[parts.length - 1].toLowerCase();
    return IGNORED_FILES.has(base) || base.startsWith('._') || base.endsWith('.map') || base.startsWith('ref-');
}
export function isAllowedPageAssetPath(rawPath) {
    const normalized = rawPath.replace(/\\/g, '/').trim();
    if (!normalized || isIgnoredUploadPath(normalized))
        return false;
    const lower = normalized.toLowerCase();
    if (/(?:^|\/)fonts\/(?:ofl|license)\.txt$/i.test(lower))
        return true;
    const base = lower.split('/').pop() ?? '';
    const dot = base.lastIndexOf('.');
    if (dot <= 0)
        return false;
    return ALLOWED_ASSET_EXTS.has(base.slice(dot));
}
export function parseSrcsetUrls(srcset) {
    const refs = [];
    for (const match of srcset.matchAll(/(?:^|,)\s*(data:[^,\s]+,[^,\s]*|[^,\s]+)\s*[^,]*/gi)) {
        const ref = match[1]?.trim();
        if (ref)
            refs.push(ref);
    }
    return refs;
}
const cssUrl = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)/gi;
export function extractCssRefs(css) {
    const cleaned = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const refs = [];
    for (const match of cleaned.matchAll(cssUrl)) {
        const ref = match[1] ?? match[2] ?? match[3];
        if (ref)
            refs.push(ref);
    }
    for (const match of cleaned.matchAll(/@import\s+(?:url\(\s*)?(?:"([^"]+)"|'([^']+)')/gi)) {
        const ref = match[1] ?? match[2];
        if (ref)
            refs.push(ref);
    }
    return refs;
}
function classifyLinkElement(attrs) {
    const rel = attrs.find(a => a.name.toLowerCase() === 'rel')?.value ?? '';
    const rels = rel.toLowerCase().split(/\s+/).filter(Boolean);
    if (rels.some(r => REQUIRED_LINK_RELS.has(r)))
        return 'required';
    if (rels.some(r => OPTIONAL_ICON_RELS.has(r)))
        return 'optional';
    return 'ignore';
}
export function extractHtmlAssetRefs(html, visit) {
    const doc = parse(html, { sourceCodeLocationInfo: !!visit });
    const refs = [];
    const stack = [doc];
    while (stack.length) {
        const node = stack.pop();
        if ('attrs' in node) {
            visit?.(node);
            const tag = node.tagName.toLowerCase();
            const loc = node.sourceCodeLocation;
            const sheetOffset = loc?.startTag && !node.attrs.some(attr => attr.name === 'data-placeholder-image' && attr.value.trim())
                ? loc.startOffset + tag.length + 1 : undefined;
            for (const attr of node.attrs) {
                const name = attr.name.toLowerCase();
                const val = attr.value.trim();
                if (!val)
                    continue;
                if ((name === 'src' || name === 'data-src') && tag !== 'script' && tag !== 'iframe') {
                    refs.push({ ref: val, optional: false, sheetOffset });
                }
                else if (tag === 'meta' && name === 'content' && socialImage(node)) {
                    refs.push({ ref: val, optional: false, sheetOffset });
                }
                else if (name === 'poster' || name === 'data-poster') {
                    refs.push({ ref: val, optional: false, sheetOffset });
                }
                else if (name === 'href') {
                    if (tag === 'link') {
                        const cls = classifyLinkElement(node.attrs);
                        if (cls !== 'ignore')
                            refs.push({ ref: val, optional: cls === 'optional', sheetOffset });
                    }
                    else if (tag === 'image' || tag === 'use') {
                        refs.push({ ref: val, optional: false, sheetOffset });
                    }
                }
                else if (name === 'srcset' || name === 'imagesrcset' || name === 'data-srcset') {
                    for (const url of parseSrcsetUrls(val))
                        refs.push({ ref: url, optional: false, sheetOffset });
                }
                else if (name === 'style') {
                    for (const url of extractCssRefs(val))
                        refs.push({ ref: url, optional: false, sheetOffset });
                }
            }
            if (tag === 'style' && 'childNodes' in node) {
                const cssText = node.childNodes.map(child => ('value' in child ? child.value : '')).join('');
                for (const url of extractCssRefs(cssText))
                    refs.push({ ref: url, optional: false, sheetOffset });
            }
        }
        if ('content' in node)
            stack.push(node.content);
        if ('childNodes' in node && node.childNodes) {
            for (let i = node.childNodes.length - 1; i >= 0; i--)
                stack.push(node.childNodes[i]);
        }
    }
    return refs;
}
export function buildLowerPathIndex(paths) {
    const byLower = new Map();
    for (const p of paths) {
        const key = p.toLowerCase();
        const list = byLower.get(key);
        if (list)
            list.push(p);
        else
            byLower.set(key, [p]);
    }
    return byLower;
}
export function resolvePackageAssetRef(fromFile, rawRef, available, byLower) {
    const trimmed = rawRef.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
        return { kind: 'external' };
    }
    const withoutQuery = trimmed.split(/[?#]/, 1)[0] ?? '';
    if (!withoutQuery || withoutQuery === '/')
        return { kind: 'external' };
    const candidates = new Set([withoutQuery]);
    try {
        candidates.add(decodeURIComponent(withoutQuery));
    }
    catch { }
    const dir = fromFile.slice(0, fromFile.lastIndexOf('/') + 1);
    let primaryNormalized = null;
    for (const candidate of candidates) {
        const parts = [];
        for (const part of (candidate.startsWith('/') ? candidate : dir + candidate).split('/')) {
            if (!part || part === '.')
                continue;
            if (part === '..') {
                if (!parts.pop())
                    return { kind: 'disallowed', path: candidate };
            }
            else
                parts.push(part);
        }
        const normalized = parts.join('/').normalize('NFC');
        if (!normalized || normalized.startsWith('../') || normalized === '..') {
            return { kind: 'disallowed', path: candidate };
        }
        if (!primaryNormalized)
            primaryNormalized = normalized;
        if (!isAllowedPageAssetPath(normalized)) {
            return { kind: 'disallowed', path: normalized };
        }
        if (available.has(normalized)) {
            return { kind: 'found', sourcePath: normalized, targetPath: normalized };
        }
        const ciMatches = byLower.get(normalized.toLowerCase());
        if (ciMatches && ciMatches.length === 1) {
            return { kind: 'found', sourcePath: ciMatches[0], targetPath: normalized };
        }
    }
    return primaryNormalized ? { kind: 'missing', path: primaryNormalized } : { kind: 'external' };
}
export function appendFontLicenseAssets(resolved, byLower) {
    for (const targetPath of [...resolved.keys()]) {
        if (!/(?:^|\/)fonts\/[^/]+$/i.test(targetPath) || /\/(?:ofl|license)\.txt$/i.test(targetPath))
            continue;
        for (const license of ['OFL.txt', 'LICENSE.txt']) {
            const targetLicense = targetPath.replace(/[^/]+$/, license);
            const matches = byLower.get(targetLicense.toLowerCase());
            if (matches && matches.length === 1 && isAllowedPageAssetPath(targetLicense)) {
                if (!resolved.has(targetLicense))
                    resolved.set(targetLicense, matches[0]);
            }
        }
    }
}
const imagePath = /\.(?:png|jpe?g|webp|gif|svg|avif|ico|bmp)$/i;
const imageSpot = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400"><rect width="640" height="400" fill="#e8eee9"/><path fill="#bfd3c5" d="M0 360L190 150L340 304L454 206L640 380V400H0Z"/><circle cx="450" cy="95" r="44" fill="#edc179"/><text x="320" y="200" text-anchor="middle" font-family="sans-serif" font-size="24" fill="#234635">Add Image</text></svg>');
const escapeAttr = (text) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
function socialImage(node) {
    return node.attrs.some(a => a.name === 'property' && a.value.toLowerCase() === 'og:image' ||
        a.name === 'name' && a.value.toLowerCase() === 'twitter:image');
}
function markCssImages(css, missingPath) {
    let spot;
    const text = css.replace(cssUrl, (original, double, single, bare) => {
        const path = missingPath(double ?? single ?? bare);
        if (!path || !imagePath.test(path))
            return original;
        spot ??= path;
        return `url("${imageSpot}")`;
    });
    return { text, spot };
}
export function portableFunnelLink(href, marker, routeTarget) {
    const cleanMarker = marker?.trim();
    const cleanTarget = routeTarget?.trim().toLowerCase();
    if (cleanMarker === undefined ? cleanTarget !== 'next' : !/^(?:hop-\d+)?$/i.test(cleanMarker))
        return;
    const file = /^(?:\.\/)?funnel-([a-zA-Z0-9_-]+)\.html(#[a-zA-Z0-9_-]+)?$/i.exec(href);
    if (file)
        return { hopId: file[1], fragment: file[2] ?? '' };
    const step = /^\/landers\/funnels\/([a-zA-Z0-9_-]+)\?rev=(\d+)&hop=([a-zA-Z0-9_-]+)(#[a-zA-Z0-9_-]+)?$/i.exec(href);
    if (step)
        return { routeId: step[1], revision: Number(step[2]), hopId: step[3], fragment: step[4] ?? '' };
}
function inspectHtml(html, missingPath) {
    const spots = new Map();
    const emptyMarkers = new Map();
    const anchors = new Set();
    const links = [], placeholderImages = [];
    const removedMetadata = new Set();
    const edits = [];
    let title = '';
    const refs = extractHtmlAssetRefs(html, node => {
        const { tagName: tag, attrs, sourceCodeLocation: loc } = node;
        const get = (name) => attrs.find(a => a.name === name)?.value.trim();
        if (tag === 'meta') {
            const field = uploadMeta(get, node.parentNode?.nodeName === 'head' && node.namespaceURI === 'http://www.w3.org/1999/xhtml');
            if (typeof field === 'string')
                removedMetadata.add(field);
        }
        else if (tag === 'script' && !get('src')) {
            const type = get('type')?.toLowerCase();
            if (type === 'application/ld+json')
                removedMetadata.add('structured data (application/ld+json)');
            if (type === 'application/json' && get('data-lander-hooks') === undefined)
                removedMetadata.add('application/json');
        }
        if (!title && tag === 'title' && node.namespaceURI === 'http://www.w3.org/1999/xhtml') {
            title = node.childNodes.map(child => 'value' in child ? child.value : '').join('').replace(/[\s\p{Cc}]+/gu, ' ').trim();
        }
        const id = get('id') || (tag === 'a' && get('name'));
        if (id)
            anchors.add('#' + id);
        if (tag === 'a' || tag === 'area') {
            const href = get('href');
            if (!href || /^javascript:/i.test(href)) {
                const label = node.childNodes.map(child => 'value' in child ? child.value : '').join('').trim();
                if (href !== undefined || !id)
                    links.push(label || get('aria-label') || 'Unnamed link');
            }
            else if (!/^(?:(?:https?:)?\/\/|mailto:|tel:|sms:|\?)/i.test(href) &&
                !portableFunnelLink(href, get('data-route-link'), get('data-route-target')))
                links.push(href);
        }
        const marker = get('data-placeholder-image');
        if (marker)
            placeholderImages.push(marker);
        const empty = marker === '' && loc?.attrs?.['data-placeholder-image'];
        if (empty && loc)
            emptyMarkers.set(loc.startOffset + tag.length + 1, empty);
        if (tag === 'style' && loc?.startTag && loc.endTag) {
            const offset = loc.startOffset + tag.length + 1;
            const start = loc.startTag.endOffset, end = loc.endTag.startOffset;
            const { text, spot } = markCssImages(html.slice(start, end), missingPath);
            if (spot) {
                edits.push({ start, end, text });
                if (!marker)
                    spots.set(offset, spot);
            }
        }
        for (const { name, value } of attrs) {
            const range = loc?.attrs?.[name];
            if (!range || !(tag === 'meta' && name === 'content' && socialImage(node)) && !/^(?:src|data-src|poster|data-poster|srcset|data-srcset|imagesrcset|style|href)$/.test(name))
                continue;
            if (name === 'href' && tag !== 'image' && tag !== 'use' || tag === 'script' || tag === 'iframe')
                continue;
            let replacement = value, spot;
            if (name === 'style') {
                const marked = markCssImages(value, missingPath);
                replacement = marked.text;
                spot = marked.spot;
            }
            else if (name.endsWith('srcset')) {
                const parts = value.split(',');
                const nextParts = parts.map(part => {
                    const match = /^(\s*)(\S+)([\s\S]*)$/.exec(part);
                    if (!match)
                        return part;
                    const path = missingPath(match[2]);
                    if (!path || !imagePath.test(path))
                        return part;
                    spot ??= path;
                    return `${match[1]}${imageSpot}${match[3]}`;
                });
                replacement = nextParts.join(',');
            }
            else {
                const path = missingPath(value);
                if (path && imagePath.test(path)) {
                    spot = path;
                    replacement = imageSpot;
                }
            }
            if (!spot)
                continue;
            if (!marker && loc)
                spots.set(loc.startOffset + tag.length + 1, spot);
            const fallback = tag === 'img' && name === 'data-src' && !get('src') ? ` src="${imageSpot}"` : '';
            edits.push({ start: range.startOffset, end: range.endOffset, text: `${name}="${escapeAttr(replacement)}"${fallback}` });
        }
    });
    const missingLinks = [...new Set(links.filter(link => !anchors.has(link)))];
    function markPage() {
        for (const [offset, spot] of spots) {
            const empty = emptyMarkers.get(offset);
            edits.push({ start: empty?.startOffset ?? offset, end: empty?.endOffset ?? offset,
                text: `${empty ? '' : ' '}data-placeholder-image="${escapeAttr(spot)}"` });
        }
        if (!edits.length)
            return html;
        const parts = [];
        let start = 0;
        for (const edit of edits.sort((a, b) => a.start - b.start)) {
            parts.push(html.slice(start, edit.start), edit.text);
            start = edit.end;
        }
        return parts.join('') + html.slice(start);
    }
    return { refs, title, missingLinks, placeholderImages, removedMetadata: [...removedMetadata], spots, markPage };
}
export function hasPlaceholderImage(html) {
    if (!/data-placeholder-image/i.test(html))
        return false;
    let found = false;
    extractHtmlAssetRefs(html, node => { if (node.attrs.some(a => a.name === 'data-placeholder-image' && a.value.trim()))
        found = true; });
    return found;
}
export async function resolvePackageAssets(entryPath, entryHtml, available, readCssText) {
    const byLower = buildLowerPathIndex(available);
    const assets = new Map([[entryPath, entryPath]]);
    const assetLower = new Map([[entryPath.toLowerCase(), entryPath]]);
    const missing = new Set();
    const disallowed = new Set();
    const cssQueue = [];
    const visitedCss = new Set();
    const enqueue = (fromFile, rawRefs) => {
        for (const { ref, optional, sheetOffset } of rawRefs) {
            const res = resolvePackageAssetRef(fromFile, ref, available, byLower);
            if (res.kind === 'external')
                continue;
            if (res.kind === 'disallowed') {
                if (!optional)
                    disallowed.add(res.path);
                continue;
            }
            if (res.kind === 'missing') {
                if (!optional)
                    missing.add(res.path);
                continue;
            }
            const lowerKey = res.targetPath.toLowerCase();
            const targetPath = assetLower.get(lowerKey) ?? res.targetPath;
            if (!assets.has(targetPath)) {
                assets.set(targetPath, res.sourcePath);
                assetLower.set(lowerKey, targetPath);
            }
            if (/\.css$/i.test(targetPath) && !visitedCss.has(res.sourcePath)) {
                visitedCss.add(res.sourcePath);
                cssQueue.push({ targetPath, sourcePath: res.sourcePath, sheetOffset });
            }
        }
    };
    const markedCss = new Map();
    const { refs, spots, markPage, ...details } = inspectHtml(entryHtml, ref => {
        const result = resolvePackageAssetRef(entryPath, ref, available, byLower);
        return result.kind === 'missing' ? result.path : undefined;
    });
    enqueue(entryPath, refs);
    while (cssQueue.length) {
        const next = cssQueue.shift();
        const cssText = await readCssText(next.sourcePath);
        enqueue(next.targetPath, extractCssRefs(cssText).map(ref => ({ ref, optional: false, sheetOffset: next.sheetOffset })));
        if (missing.size) {
            const { text, spot } = markCssImages(cssText, ref => {
                const result = resolvePackageAssetRef(next.targetPath, ref, available, byLower);
                return result.kind === 'missing' && missing.has(result.path) ? result.path : undefined;
            });
            if (spot) {
                if (next.sheetOffset !== undefined)
                    spots.set(next.sheetOffset, spot);
                markedCss.set(next.sourcePath, text);
            }
        }
    }
    appendFontLicenseAssets(assets, byLower);
    return { assets, ...details, markedHtml: markPage(), markedCss,
        missingImages: [...missing].filter(path => imagePath.test(path)).sort(), missing: [...missing].sort(), disallowed: [...disallowed].sort() };
}
export function uploadMeta(get, inHead) {
    const key = get('property') ? 'property' : 'name';
    const field = get(key)?.trim().toLowerCase() ?? '';
    const content = get('content')?.trim() ?? '';
    if (get('http-equiv') === undefined && (get('charset') !== undefined || field === 'viewport'))
        return;
    const directive = get('http-equiv');
    const label = `meta: ${(directive || field || 'unnamed').replace(/[^a-zA-Z0-9:_.-]/g, '').slice(0, 80)}`;
    if (!inHead || directive !== undefined || !/^(?:description|robots|(?:og|twitter|article):[a-z0-9_:-]+)$/.test(field))
        return label;
    const image = /^(?:og|twitter):image(?::(?:secure_)?(?:url|src))?$/.test(field);
    if (image && /^(?:data:image\/(?:jpeg|png|gif|webp|avif);base64,[a-z0-9+/]+=*|[^:\\?#]+\.(?:jpe?g|png|gif|webp|avif))$/i.test(content) && !content.startsWith('//')) {
        return { key, field, content, embed: true };
    }
    if ((image || /:(?:url|player|audio|video)$/.test(field) || /^https?:\/\//i.test(content)) && !publicWebLink(content))
        return label;
    return { key, field, content, embed: false };
}
export const privateApiPath = /^\/api\/(?:landers|storage)(?=\/|$)/i;
export function publicWebLink(value) {
    if (!/^https?:\/\//i.test(value))
        return false;
    try {
        const url = new URL(value);
        const host = url.hostname.replace(/\.+$/, '');
        return host.includes('.') && !/(?:^|\.)(?:localhost|local|internal|invalid)$|^(?:0\.|127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/i.test(host) &&
            !(/^\/landers(?:\/|$)/i.test(url.pathname) && /(?:^|\.)xo\.copycoders\.ai$/i.test(host)) &&
            !privateApiPath.test(url.pathname) && !url.username && !url.password &&
            ![...url.searchParams.keys()].some(key => /^(?:x-amz-|x-goog-|.*(?:token|signature|credential|password|secret|api[_-]?key|ticket|jwt)$|expires$)/i.test(key));
    }
    catch {
        return false;
    }
}
