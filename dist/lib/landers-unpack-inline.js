import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { defaultTreeAdapter as tree, parse } from 'parse5';
export const INLINE_IMAGE_UNPACK_MIN_BYTES = 4096;
const IMAGE_MIME_EXT = {
    'image/png': '.png', 'image/jpeg': '.jpg', 'image/jpg': '.jpg', 'image/webp': '.webp',
    'image/gif': '.gif', 'image/avif': '.avif', 'image/svg+xml': '.svg',
    'image/x-icon': '.ico', 'image/vnd.microsoft.icon': '.ico', 'image/ico': '.ico', 'image/bmp': '.bmp',
};
const FONT_MIME_RE = /^(?:font\/[\w.+-]+|application\/(?:font-[\w.+-]+|x-font-[\w.+-]+|vnd\.ms-fontobject))$/i;
const DATA_CSS_RE = /^data:text\/css(?:\s*;[^,]*)?,/i;
const ICON_REL_RE = /\b(?:icon|shortcut|apple-touch-icon|mask-icon)\b/i;
const CSS_COMMENT_OR_FONT_FACE_RE = /\/\*[\s\S]*?\*\/|@font-face\s*\{[^}]*\}/gi;
const CSS_URL_DATA_RE = /url\(\s*(?:"(data:[^"]*)"|'(data:[^']*)'|(data:[^)'"\s]+))\s*\)(?:\s*format\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]+))\s*\))?/gi;
const CSS_IMPORT_DATA_RE = /@import\s+(?:url\(\s*(?:"(data:[^"]*)"|'(data:[^']*)'|(data:[^)'"\s]+))\s*\)|"(data:[^"]*)"|'(data:[^']*)')/gi;
const SRCSET_ENTRY_RE = /(?:^|,)\s*(data:[^,\s]+,[^,\s]*|[^,\s]+)(?:\s+([^,]*))?/gi;
const QUICK_UNPACK_CHECK_RE = /data-lander-runtime|data:(?:image\/|font\/|application\/(?:font-|x-font-|vnd\.ms-fontobject|octet-stream)|text\/css)/i;
function decodeDataUri(raw) {
    const trimmed = raw.trim();
    const comma = /^data:/i.test(trimmed) ? trimmed.indexOf(',') : -1;
    if (comma < 5)
        return null;
    const metaParts = trimmed.slice(5, comma).split(';');
    const mime = (metaParts[0] ?? '').trim().toLowerCase() || 'text/plain';
    const payload = trimmed.slice(comma + 1);
    if (metaParts.slice(1).some(part => part.trim().toLowerCase() === 'base64')) {
        const hashIdx = payload.indexOf('#');
        const fragment = hashIdx >= 0 ? payload.slice(hashIdx) : '';
        const b64 = (hashIdx >= 0 ? payload.slice(0, hashIdx) : payload).replace(/\s+/g, '');
        if (!b64 || !/^[A-Za-z0-9+/]*={0,2}$/.test(b64))
            return null;
        return { mime, bytes: new Uint8Array(Buffer.from(b64, 'base64')), fragment };
    }
    let text = payload;
    try {
        text = decodeURIComponent(payload);
    }
    catch { }
    return { mime, bytes: new Uint8Array(Buffer.from(text, 'utf8')), fragment: '' };
}
function fontExtFor(mime, bytes, formatHint, allowOctetStream = false) {
    const isOctet = mime === 'application/octet-stream';
    if (!FONT_MIME_RE.test(mime) && !(allowOctetStream && isOctet))
        return null;
    if (bytes.length >= 4) {
        const [b0, b1, b2, b3] = bytes;
        if (b0 === 0x77 && b1 === 0x4f && b2 === 0x46 && b3 === 0x32)
            return '.woff2';
        if (b0 === 0x77 && b1 === 0x4f && b2 === 0x46 && b3 === 0x46)
            return '.woff';
        if (b0 === 0x4f && b1 === 0x54 && b2 === 0x54 && b3 === 0x4f)
            return '.otf';
        if ((b0 === 0x00 && b1 === 0x01 && b2 === 0x00 && b3 === 0x00) ||
            (b0 === 0x74 && b1 === 0x72 && b2 === 0x75 && b3 === 0x65))
            return '.ttf';
    }
    for (const src of [mime, formatHint ?? '']) {
        if (/woff2/i.test(src))
            return '.woff2';
        if (/woff/i.test(src))
            return '.woff';
        if (/otf|opentype/i.test(src))
            return '.otf';
        if (/ttf|truetype|sfnt/i.test(src))
            return '.ttf';
        if (/vnd\.ms-fontobject|embedded-opentype|eot/i.test(src))
            return '.eot';
    }
    return isOctet ? '.woff2' : null;
}
const escapeAttrDouble = (v) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const hashBytes = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0, 12);
const getAttr = (el, name) => el.attrs.find(a => !a.prefix && a.name === name)?.value;
function relativeAssetRef(fromFile, targetPath) {
    const fromDir = path.posix.dirname(fromFile.replace(/^\/+/, ''));
    return fromDir === '.' ? targetPath : path.posix.relative(fromDir, targetPath);
}
export function unpackInlineHtml(html, entryPath = 'index.html') {
    const assets = new Map();
    if (!html || !QUICK_UNPACK_CHECK_RE.test(html)) {
        return { html, changed: false, assets, strippedRuntimeScripts: 0, unpackedImages: 0, unpackedFonts: 0, unpackedStylesheets: 0 };
    }
    const normEntry = entryPath.replace(/^\/+/, '').normalize('NFC');
    const entryDir = path.posix.dirname(normEntry);
    const basePrefix = entryDir === '.' ? '' : `${entryDir}/`;
    const edits = [];
    let strippedRuntimeScripts = 0, unpackedImages = 0, unpackedFonts = 0, unpackedStylesheets = 0;
    const registerImage = (decoded) => {
        const ext = IMAGE_MIME_EXT[decoded.mime];
        if (!ext || decoded.bytes.byteLength < INLINE_IMAGE_UNPACK_MIN_BYTES)
            return null;
        const relPath = `${basePrefix}assets/unpacked-${hashBytes(decoded.bytes)}${ext}`;
        if (!assets.has(relPath)) {
            assets.set(relPath, decoded.bytes);
            unpackedImages++;
        }
        return relPath;
    };
    const registerFont = (decoded, formatHint, allowOctetStream = false) => {
        const ext = fontExtFor(decoded.mime, decoded.bytes, formatHint, allowOctetStream);
        if (!ext)
            return null;
        const relPath = `${basePrefix}assets/fonts/unpacked-${hashBytes(decoded.bytes)}${ext}`;
        if (!assets.has(relPath)) {
            assets.set(relPath, decoded.bytes);
            unpackedFonts++;
        }
        return relPath;
    };
    const unpackCssDataUri = (rawUri, fromFile, depth) => {
        const decoded = depth <= 8 && DATA_CSS_RE.test(rawUri.trim()) ? decodeDataUri(rawUri) : null;
        if (!decoded)
            return null;
        const { css } = rewriteCss(new TextDecoder('utf-8', { fatal: false }).decode(decoded.bytes), `${basePrefix}assets/unpacked.css`, '"', depth + 1);
        const cssBytes = new Uint8Array(Buffer.from(css, 'utf8'));
        const relPath = `${basePrefix}assets/unpacked-${hashBytes(cssBytes)}.css`;
        if (!assets.has(relPath)) {
            assets.set(relPath, cssBytes);
            unpackedStylesheets++;
        }
        return relativeAssetRef(fromFile, relPath);
    };
    const rewriteCssSegment = (segment, fromFile, quote, inFontFace, depth) => {
        if (!/data:/i.test(segment))
            return { text: segment, changed: false };
        let changed = false, out = segment;
        if (!inFontFace && /@import\b/i.test(out)) {
            out = out.replace(CSS_IMPORT_DATA_RE, (whole, u1, u2, u3, s1, s2) => {
                const rel = unpackCssDataUri(u1 ?? u2 ?? u3 ?? s1 ?? s2 ?? '', fromFile, depth);
                if (!rel)
                    return whole;
                changed = true;
                return `@import url(${quote}${rel}${quote})`;
            });
        }
        out = out.replace(CSS_URL_DATA_RE, (whole, d1, d2, d3, f1, f2, f3) => {
            const formatHint = f1 ?? f2 ?? f3, decoded = decodeDataUri(d1 ?? d2 ?? d3 ?? '');
            if (!decoded)
                return whole;
            const target = inFontFace ? registerFont(decoded, formatHint, true)
                : decoded.mime.startsWith('image/') ? registerImage(decoded)
                    : FONT_MIME_RE.test(decoded.mime) ? registerFont(decoded, formatHint, false) : null;
            if (!target)
                return whole;
            changed = true;
            return `url(${quote}${relativeAssetRef(fromFile, target)}${decoded.fragment}${quote})${formatHint ? ` format(${quote}${formatHint}${quote})` : ''}`;
        });
        return { text: out, changed };
    };
    function rewriteCss(cssText, fromFile, quote, depth) {
        if (!/data:/i.test(cssText))
            return { css: cssText, changed: false };
        let changed = false, cursor = 0;
        const chunks = [];
        for (const match of cssText.matchAll(CSS_COMMENT_OR_FONT_FACE_RE)) {
            const start = match.index ?? 0, token = match[0];
            if (start > cursor) {
                const seg = rewriteCssSegment(cssText.slice(cursor, start), fromFile, quote, false, depth);
                changed ||= seg.changed;
                chunks.push(seg.text);
            }
            if (token.startsWith('/*'))
                chunks.push(token);
            else {
                const seg = rewriteCssSegment(token, fromFile, quote, true, depth);
                changed ||= seg.changed;
                chunks.push(seg.text);
            }
            cursor = start + token.length;
        }
        if (cursor < cssText.length) {
            const seg = rewriteCssSegment(cssText.slice(cursor), fromFile, quote, false, depth);
            changed ||= seg.changed;
            chunks.push(seg.text);
        }
        return { css: changed ? chunks.join('') : cssText, changed };
    }
    const rewriteImageAttr = (el, attrKey, value) => {
        const loc = el.sourceCodeLocation?.attrs?.[attrKey];
        const decoded = loc && /^data:image\//i.test(value.trim()) ? decodeDataUri(value) : null;
        const target = decoded ? registerImage(decoded) : null;
        if (loc && decoded && target)
            edits.push({ start: loc.startOffset, end: loc.endOffset, replacement: `${attrKey}="${relativeAssetRef(normEntry, target)}${decoded.fragment}"` });
    };
    const rewriteSrcsetAttr = (el, attrKey, value) => {
        const loc = el.sourceCodeLocation?.attrs?.[attrKey];
        if (!loc || !/data:image\//i.test(value))
            return;
        let changed = false;
        const parts = [];
        for (const match of value.matchAll(SRCSET_ENTRY_RE)) {
            const ref = match[1]?.trim(), desc = match[2]?.trim() ?? '';
            if (!ref)
                continue;
            let nextRef = ref;
            if (/^data:image\//i.test(ref)) {
                const decoded = decodeDataUri(ref), target = decoded ? registerImage(decoded) : null;
                if (decoded && target) {
                    nextRef = relativeAssetRef(normEntry, target) + decoded.fragment;
                    changed = true;
                }
            }
            parts.push(desc ? `${nextRef} ${desc}` : nextRef);
        }
        if (changed)
            edits.push({ start: loc.startOffset, end: loc.endOffset, replacement: `${attrKey}="${parts.join(', ')}"` });
    };
    const doc = parse(html, { sourceCodeLocationInfo: true });
    const deferredMetaImages = [];
    const visit = (parent) => {
        for (const child of parent.childNodes) {
            if (!tree.isElementNode(child))
                continue;
            const tag = child.tagName.toLowerCase();
            if (tag === 'script') {
                if (child.attrs.some(a => !a.prefix && a.name === 'data-lander-runtime') && child.sourceCodeLocation) {
                    edits.push({ start: child.sourceCodeLocation.startOffset, end: child.sourceCodeLocation.endOffset, replacement: '' });
                    strippedRuntimeScripts++;
                }
                continue;
            }
            if (tag === 'style') {
                for (const textChild of child.childNodes) {
                    if (!tree.isTextNode(textChild) || !textChild.sourceCodeLocation)
                        continue;
                    const { css, changed } = rewriteCss(textChild.value, normEntry, '"', 0);
                    if (changed)
                        edits.push({ start: textChild.sourceCodeLocation.startOffset, end: textChild.sourceCodeLocation.endOffset, replacement: css });
                }
                continue;
            }
            const attrLocs = child.sourceCodeLocation?.attrs;
            if (attrLocs)
                for (const attr of child.attrs) {
                    const key = attr.prefix ? `${attr.prefix}:${attr.name}` : attr.name, val = attr.value;
                    if (!val)
                        continue;
                    if (key === 'style') {
                        const loc = attrLocs[key];
                        if (loc && /data:/i.test(val)) {
                            const { css, changed } = rewriteCss(val, normEntry, "'", 0);
                            if (changed)
                                edits.push({ start: loc.startOffset, end: loc.endOffset, replacement: `style="${escapeAttrDouble(css)}"` });
                        }
                    }
                    else if (tag === 'link' && key === 'href' && /^data:/i.test(val.trim())) {
                        const loc = attrLocs[key], rel = (getAttr(child, 'rel') ?? '').toLowerCase(), asAttr = (getAttr(child, 'as') ?? '').toLowerCase();
                        if (!loc)
                            continue;
                        if (/\bstylesheet\b/.test(rel) && DATA_CSS_RE.test(val.trim())) {
                            const relCss = unpackCssDataUri(val, normEntry, 0);
                            if (relCss)
                                edits.push({ start: loc.startOffset, end: loc.endOffset, replacement: `href="${relCss}"` });
                        }
                        else if (/\bpreload\b/.test(rel) && asAttr === 'font') {
                            const decoded = decodeDataUri(val), target = decoded ? registerFont(decoded, undefined, false) : null;
                            if (decoded && target)
                                edits.push({ start: loc.startOffset, end: loc.endOffset, replacement: `href="${relativeAssetRef(normEntry, target)}${decoded.fragment}"` });
                        }
                        else if (ICON_REL_RE.test(rel) || (/\bpreload\b/.test(rel) && asAttr === 'image'))
                            rewriteImageAttr(child, key, val);
                    }
                    else if (key === 'src' || key === 'data-src' || key === 'poster' || key === 'data-poster' ||
                        ((tag === 'image' || tag === 'use') && (key === 'href' || key === 'xlink:href'))) {
                        rewriteImageAttr(child, key, val);
                    }
                    else if (key === 'srcset' || key === 'data-srcset' || key === 'imagesrcset') {
                        rewriteSrcsetAttr(child, key, val);
                    }
                    else if (tag === 'meta' && key === 'content' && /^data:image\//i.test(val.trim())) {
                        const loc = attrLocs[key], metaKey = (getAttr(child, 'property') ?? getAttr(child, 'name') ?? '').toLowerCase();
                        const decoded = loc && (metaKey === 'og:image' || metaKey === 'twitter:image') ? decodeDataUri(val) : null;
                        if (loc && decoded && decoded.bytes.byteLength >= INLINE_IMAGE_UNPACK_MIN_BYTES)
                            deferredMetaImages.push({ loc, decoded });
                    }
                }
            visit(tag === 'template' && child.namespaceURI === 'http://www.w3.org/1999/xhtml'
                ? tree.getTemplateContent(child) : child);
        }
    };
    visit(doc);
    for (const { loc, decoded } of deferredMetaImages) {
        const ext = IMAGE_MIME_EXT[decoded.mime], candidate = ext ? `${basePrefix}assets/unpacked-${hashBytes(decoded.bytes)}${ext}` : null;
        if (candidate && assets.has(candidate)) {
            edits.push({ start: loc.startOffset, end: loc.endOffset, replacement: `content="${relativeAssetRef(normEntry, candidate)}${decoded.fragment}"` });
        }
    }
    if (!edits.length) {
        return { html, changed: false, assets, strippedRuntimeScripts: 0, unpackedImages: 0, unpackedFonts: 0, unpackedStylesheets: 0 };
    }
    edits.sort((a, b) => a.start - b.start || b.end - a.end);
    const out = [];
    let cursor = 0;
    for (const edit of edits) {
        if (edit.start < cursor)
            continue;
        out.push(html.slice(cursor, edit.start), edit.replacement);
        cursor = edit.end;
    }
    out.push(html.slice(cursor));
    return { html: out.join(''), changed: true, assets, strippedRuntimeScripts, unpackedImages, unpackedFonts, unpackedStylesheets };
}
export async function writeStagedUnpack(entryPath, unpacked, prefix = 'exodus-unpack-') {
    const dir = await mkdtemp(path.join(tmpdir(), prefix));
    const cleanup = () => rm(dir, { recursive: true, force: true });
    try {
        const writeInside = async (relPath, data) => {
            const full = path.resolve(dir, relPath);
            if (!full.startsWith(dir + path.sep))
                throw new Error(`Unsafe unpacked path: ${relPath}`);
            await mkdir(path.dirname(full), { recursive: true });
            await writeFile(full, data);
        };
        await writeInside(entryPath, unpacked.html);
        for (const [relPath, bytes] of unpacked.assets)
            await writeInside(relPath, bytes);
        return { dir, cleanup };
    }
    catch (error) {
        await cleanup().catch(() => undefined);
        throw error;
    }
}
