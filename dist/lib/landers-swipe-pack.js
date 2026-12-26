import { defaultTreeAdapter as tree, parse, serialize } from 'parse5';
import { maskCssComments, scanCssImports, styleElementText, wrapCssImportRules } from "./landers-css-import.js";
import { swipePageLimit } from "./landers-swipe-file.js";
import { crc32, LanderUploadError, selectUploadPage, UPLOAD_LIMITS, UPLOAD_PATH_DIAGNOSTIC, UPLOAD_WORDS } from "./landers-upload-archive.js";
export const packedPageTooBig = 'This page and its pictures are over 8 MB. Save a smaller copy and try again.';
const types = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif',
    svg: 'image/svg+xml', ico: 'image/x-icon', bmp: 'image/bmp',
    woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf',
};
const fontOrder = ['font/woff2', 'font/woff', 'font/ttf', 'font/otf'];
const cssUrl = /url\(\s*(?!["']?data:)(?:"([^"]*)"|'([^']*)'|((?:\\.|[^)'"\s\\])+))\s*\)/gi;
const fontOrUrl = new RegExp(`${cssUrl.source}|@font-face\\s*\\{[^}]*\\}`, 'gi');
const pictureAttributes = new Set(['src', 'data-src', 'poster', 'data-poster', 'background']);
function fileType(path, bytes) {
    const head = String.fromCharCode(...bytes.subarray(0, 12));
    const magic = head.startsWith('\x89PNG') ? 'png' : head.startsWith('\xff\xd8\xff') ? 'jpg' : head.startsWith('GIF8') ? 'gif'
        : /^RIFF[^]{4}WEBP/.test(head) ? 'webp' : head.startsWith('wOF2') ? 'woff2' : head.startsWith('wOFF') ? 'woff' : undefined;
    return types[magic ?? /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase() ?? ''];
}
function base64(bytes) {
    const parts = [];
    for (let i = 0; i < bytes.length; i += 24_576)
        parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24_576))));
    return parts.join('');
}
export function savedPageChoices(pages) {
    const own = pages.filter(({ path }) => !/_files\//i.test(path));
    return own.length ? own : pages;
}
export async function packSavedPage(files, entry) {
    const byLower = new Map(Array.from(files.keys(), path => [path.toLowerCase(), path]));
    const encoded = new Map();
    let room = swipePageLimit.bytes;
    const spend = (text) => {
        if ((room -= text.length) < 0)
            throw new LanderUploadError(packedPageTooBig);
        return text;
    };
    function locate(reference, from) {
        const ref = reference.trim();
        if (!ref || /^(?:#|\/\/|[a-z][a-z0-9+.-]*:)/i.test(ref))
            return;
        try {
            const url = new URL(ref, `https://saved.invalid/${from.split('/').map(encodeURIComponent).join('/')}`);
            const path = decodeURIComponent(url.pathname).slice(1).normalize('NFC');
            const found = files.has(path) ? path : byLower.get(path.toLowerCase());
            return found && { path: found, hash: url.hash };
        }
        catch { }
    }
    async function encode(path) {
        const bytes = await files.get(path)();
        const type = bytes.length ? fileType(path, bytes) : undefined;
        if (!type)
            return;
        if (bytes.length > swipePageLimit.bytes * .75)
            throw new LanderUploadError(packedPageTooBig);
        return { type, uri: `data:${type};base64,${base64(bytes)}` };
    }
    async function asset(reference, from) {
        const file = locate(reference, from);
        if (!file)
            return;
        let found = encoded.get(file.path);
        if (!found)
            encoded.set(file.path, found = encode(file.path));
        const data = await found;
        return data && { type: data.type, uri: data.uri + file.hash };
    }
    const cssReference = ([, double, single, bare]) => (double ?? single ?? bare).replace(/\\(?:([0-9a-f]{1,6})\s?|(.))/gi, (_, hex, char) => hex ? String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff)) : char);
    async function packFont(block, from) {
        const saved = Array.from(block.matchAll(cssUrl), match => {
            const reference = cssReference(match), name = (locate(reference, from) || undefined)?.path ?? '';
            const rank = fontOrder.indexOf(types[/\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? ''] ?? '');
            return { reference, rank: rank < 0 ? fontOrder.length : rank };
        }).sort((a, b) => a.rank - b.rank);
        let best;
        for (const { reference } of saved) {
            best = await asset(reference, from);
            if (best && fontOrder.includes(best.type))
                break;
            best = undefined;
        }
        return best && block.replace(/(?<=[{;]\s*)src\s*:(?:url\([^)]*\)|"[^"]*"|[^;}])*;?/gi, '').replace(/;?\s*\}$/, () => `;src:url("${best.uri}")}`);
    }
    async function packRules(css, from) {
        let out = '', cursor = 0;
        for (const match of maskCssComments(css).matchAll(fontOrUrl)) {
            const value = match[0].startsWith('@') ? await packFont(match[0], from)
                : await asset(cssReference(match), from).then(found => found && `url("${found.uri}")`);
            if (!value)
                continue;
            out += css.slice(cursor, match.index) + spend(value);
            cursor = match.index + match[0].length;
        }
        return out + css.slice(cursor);
    }
    async function packCss(css, from, parents = []) {
        let out = '', cursor = 0;
        for (const { start, end, active, reference, conditions } of scanCssImports(maskCssComments(css))) {
            const file = active && reference ? locate(reference, from) : undefined;
            if (!file)
                continue;
            const rules = parents.includes(file.path) ? '' : await readCss(file.path, [...parents, file.path]);
            out += await packRules(css.slice(cursor, start), from) + (wrapCssImportRules(rules, conditions) ?? '');
            cursor = end;
        }
        return out + await packRules(css.slice(cursor), from);
    }
    const readCss = async (path, parents) => packCss(spend(new TextDecoder().decode(await files.get(path)())).replace(/^\s*@charset\s[^;]*;/i, ''), path, parents);
    async function packSrcset(value) {
        const sizes = Array.from(value.matchAll(/(?:^|,)\s*([^,\s]+)(?:\s+([\d.]+)[wx])?/gi), ([, reference, descriptor]) => ({ reference: reference, size: Number(descriptor ?? 1) })).sort((a, b) => b.size - a.size);
        for (const { reference } of sizes) {
            const found = await asset(reference, entry);
            if (found)
                return found.uri;
        }
    }
    async function packElement(node) {
        const { tagName: tag } = node;
        const read = (name) => node.attrs.find(attr => attr.name === name)?.value;
        const drop = (...names) => { node.attrs = node.attrs.filter(attr => !names.includes(attr.name)); };
        if (tag === 'link') {
            const rel = read('rel')?.toLowerCase().split(/\s+/) ?? [], file = locate(read('href') ?? '', entry);
            if (!file)
                return;
            if (!rel.includes('stylesheet') || rel.includes('alternate')) {
                tree.detachNode(node);
                return;
            }
            const style = tree.createElement('style', node.namespaceURI, node.attrs.filter(attr => ['media', 'id', 'class'].includes(attr.name)));
            tree.insertText(style, styleElementText(await readCss(file.path, [file.path])));
            tree.insertBefore(node.parentNode, style, node);
            tree.detachNode(node);
            return;
        }
        if (tag === 'style') {
            for (const child of node.childNodes)
                if (tree.isTextNode(child))
                    child.value = styleElementText(await packCss(child.value, entry));
            return;
        }
        let packedSrc = false;
        for (const attr of node.attrs) {
            if (attr.name === 'style')
                attr.value = await packCss(attr.value, entry);
            else if (pictureAttributes.has(attr.name) && tag !== 'script' && tag !== 'iframe' ||
                attr.name === 'href' && (tag === 'image' || tag === 'use')) {
                const found = await asset(attr.value, entry);
                if (!found)
                    continue;
                attr.value = spend(found.uri);
                packedSrc ||= attr.name === 'src';
            }
        }
        const srcset = read('srcset');
        if (srcset === undefined || tag !== 'img' && tag !== 'source')
            return;
        const packed = packedSrc ? undefined : await packSrcset(srcset);
        if (packed) {
            const target = node.attrs.find(attr => attr.name === 'src' && tag === 'img') ?? node.attrs.find(attr => attr.name === 'srcset');
            target.value = spend(packed);
            packedSrc = target.name === 'src';
        }
        const picture = node.parentNode;
        if (tag === 'img' && packedSrc)
            drop('srcset', 'sizes');
        else if (tag === 'source' && packed)
            drop('sizes');
        else if (tag === 'source' && picture && 'tagName' in picture && picture.tagName === 'picture') {
            const img = picture.childNodes.find(child => 'tagName' in child && child.tagName === 'img');
            if (img && 'attrs' in img && locate(img.attrs.find(attr => attr.name === 'src')?.value ?? '', entry))
                tree.detachNode(node);
        }
    }
    async function visit(parent) {
        for (const child of [...parent.childNodes]) {
            if (!tree.isElementNode(child))
                continue;
            await packElement(child);
            await visit(child.tagName === 'template' ? tree.getTemplateContent(child) : child);
        }
    }
    let html;
    try {
        html = new TextDecoder('utf-8', { fatal: true }).decode(await files.get(entry)());
    }
    catch (error) {
        throw error instanceof TypeError ? new LanderUploadError(UPLOAD_WORDS.htmlEncoding) : error;
    }
    if (!html.trim())
        throw new LanderUploadError(UPLOAD_WORDS.emptyHtml);
    const document = parse(html);
    await visit(document);
    const page = new TextEncoder().encode(serialize(document));
    if (page.length > swipePageLimit.bytes)
        throw new LanderUploadError(packedPageTooBig);
    return page;
}
function zipReader(archive) {
    let room = UPLOAD_LIMITS.totalBytes;
    return async ({ path, start, compressed, size, crc, method }) => {
        if (size > swipePageLimit.bytes)
            throw new LanderUploadError(packedPageTooBig);
        const wrong = () => new LanderUploadError(`${UPLOAD_PATH_DIAGNOSTIC.checksum}${path}`);
        const file = new Uint8Array(size), end = start + compressed;
        let cursor = start, length = 0, sum = 0;
        const packed = new ReadableStream({ pull(stream) {
                if (cursor === end)
                    return stream.close();
                const next = Math.min(end, cursor + 4096);
                stream.enqueue(new Uint8Array(archive.slice(cursor, next)));
                cursor = next;
            } }, { highWaterMark: 0 });
        const reader = (method === 0 ? packed : packed.pipeThrough(new DecompressionStream('deflate-raw'))).getReader();
        try {
            for (;;) {
                const { done, value } = await reader.read().catch(() => { throw new LanderUploadError(`${UPLOAD_PATH_DIAGNOSTIC.contents}${path}`); });
                if (done)
                    break;
                if (length + value.length > size)
                    throw wrong();
                if ((room -= value.length) < 0)
                    throw new LanderUploadError(UPLOAD_WORDS.unpackedSize);
                file.set(value, length);
                length += value.length;
                sum = crc32(value, sum);
            }
        }
        finally {
            await reader.cancel().catch(() => undefined);
        }
        if (length !== size || sum !== crc)
            throw wrong();
        return file;
    };
}
export async function packSwipeSource(source, requested) {
    if (source.format === 'html')
        return source.file;
    const entry = selectUploadPage(requested ? source.pages : savedPageChoices(source.pages), requested, swipePageLimit);
    let files;
    if (source.format === 'folder') {
        files = new Map(source.entries.map(({ path, file }) => [path, async () => new Uint8Array(await file.arrayBuffer())]));
    }
    else {
        const read = zipReader(source.bytes);
        files = new Map(source.entries.map(item => [item.path, () => read(item)]));
    }
    return new File([await packSavedPage(files, entry)], entry.slice(entry.lastIndexOf('/') + 1), { type: 'text/html' });
}
