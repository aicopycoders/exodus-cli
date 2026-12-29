import { defaultTreeAdapter as tree, parse, serialize } from 'parse5';
const DROP = { applet: true, base: true, embed: true, fencedframe: true, frame: true, frameset: true, noscript: true, object: true, portal: true, script: true, template: true, title: true, xmp: true };
const BOUNDARY = { header: true, section: true, footer: true, aside: true, nav: true };
const WRAPPER = { body: true, main: true, article: true };
const SAFE_ATTR = /^(?:class|id|style|lang|dir|role|title|alt|width|height|colspan|rowspan|open|hidden|type|value|placeholder|checked|selected|multiple|disabled|controls|loop|muted|datetime|start|aria-[\w-]+|data-[\w-]+)$/;
const INLINE_IMAGE = /^data:image\/[\w.+-]+[;,]/i;
const INLINE_FONT = /^data:(?:font\/[\w.+-]+|application\/(?:font-[\w.+-]+|x-font-[\w.+-]+|vnd\.ms-fontobject))[;,]/i;
const INLINE_FONT_OCTET = /^data:application\/octet-stream[;,]/i;
const INLINE_CSS_DATA_RE = /^data:text\/css(?:\s*;[^,]*)?,/i;
const CALENDAR_FRAME = 'data-lander-calendar';
const CAL = 'https://app.cal.com';
const CAL_PATH_RE = /^(?:\/[\w.-]+){1,4}\/?$/;
const EXTERNAL_URL_RE = /^(?:https?:)?\/\//i;
const attr = (el, name) => el.attrs.find(item => item.name === name)?.value;
const declared = (el) => attr(el, 'data-slice-id') !== undefined || attr(el, 'data-slice-kind') !== undefined;
const hidden = (el) => attr(el, 'hidden') !== undefined || attr(el, 'aria-hidden')?.toLowerCase() === 'true';
function exportedArticle(el) {
    if (attr(el, 'type') !== 'application/ld+json' || attr(el, 'src') !== undefined)
        return false;
    const text = el.childNodes[0];
    if (!text || !tree.isTextNode(text))
        return false;
    try {
        const data = JSON.parse(text.value);
        return data?.['@context'] === 'https://schema.org' && Array.isArray(data['@graph']) &&
            data['@graph'][0]?.['@type'] === 'Article' && typeof data['@graph'][0].headline === 'string';
    }
    catch {
        return false;
    }
}
const isExodusInjectedScript = (el) => el.attrs.some(({ name, value }) => name === 'data-lander-runtime' || name === 'data-lander-interactive' || name === 'data-lander-cal-ready' ||
    name === 'data-lander-hooks' || name === 'data-prep-facade-script' || name.startsWith('data-exodus-') ||
    (name === 'data-generated' && value === 'landers')) || exportedArticle(el);
function decodeDataCssUri(href, maxBytes) {
    const comma = href.indexOf(',');
    if (comma < 0)
        return undefined;
    const meta = href.slice(5, comma).toLowerCase();
    const body = href.slice(comma + 1);
    if (/;\s*base64\b/.test(meta)) {
        const buf = Buffer.from(body.replace(/\s+/g, ''), 'base64');
        return buf.byteLength <= maxBytes ? buf.toString('utf8') : undefined;
    }
    try {
        const decoded = decodeURIComponent(body);
        return decoded.length <= maxBytes ? decoded : undefined;
    }
    catch {
        return undefined;
    }
}
export function previewAssetPathLocal(reference, from) {
    const value = reference.trim();
    if (!value || /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(value) || /[\\\u0000-\u001f]/.test(value))
        return null;
    try {
        return decodeURIComponent(new URL(value, new URL(`/${from}`, 'https://package.invalid')).pathname.slice(1)).normalize('NFC');
    }
    catch {
        return null;
    }
}
const maskCssComments = (source) => source.replace(/"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\/\*[\s\S]*?\*\//g, t => t.startsWith('/*') ? ' '.repeat(t.length) : t);
function* scanCssImports(css) {
    const pattern = /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|(@import\b\s*)(?:(url\(\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'()]+))\s*\)|"([^"]*)"|'([^']*)')?\s*([^;{}]*)(?:;|(?=[{}]|$))/gi;
    let cursor = 0, active = true;
    for (const m of css.matchAll(pattern)) {
        const [, prefix, , dUrl, sUrl, bUrl, dbl, sgl, cond] = m;
        if (prefix === undefined)
            continue;
        const start = m.index;
        active &&= /^(?:\s|@(?:layer|charset)\s+[^;{}]+;)*$/i.test(css.slice(cursor, start));
        cursor = start + m[0].length;
        yield { start, end: cursor, active, reference: dUrl ?? sUrl ?? bUrl ?? dbl ?? sgl, conditions: cond?.trim() ?? '' };
    }
}
function wrapCssImportRules(imported, conditions) {
    const wrappers = [];
    for (const kind of ['layer', 'supports']) {
        if (!conditions.startsWith(kind))
            continue;
        const off = kind.length;
        if (conditions[off] !== '(') {
            if (kind === 'layer' && /^layer(?:\s|$)/.test(conditions)) {
                wrappers.push('@layer');
                conditions = conditions.slice(off).trim();
            }
            continue;
        }
        let depth = 1, end = off + 1;
        for (; end < conditions.length && depth; end++) {
            if (conditions[end] === '(')
                depth++;
            if (conditions[end] === ')')
                depth--;
        }
        if (depth)
            return;
        const c = conditions.slice(off + 1, end - 1);
        wrappers.push(kind === 'layer' ? `@layer ${c}` : `@supports (${c})`);
        conditions = conditions.slice(end).trim();
    }
    if (conditions)
        wrappers.push(`@media ${conditions}`);
    for (const w of wrappers.reverse())
        imported = `${w}{${imported}}`;
    return imported;
}
function calendarFrameAttrs(src, marked) {
    if (!marked || !src || !/^https:\/\//i.test(src) || /[\x00-\x20\\\x7f]/.test(src))
        return;
    let url;
    try {
        url = new URL(src);
    }
    catch {
        return;
    }
    const calPath = url.pathname.replace(/\/$/, '').replace(/\/embed$/, '');
    const cal = url.origin === CAL || url.origin === 'https://cal.com';
    if (url.username || url.password || !CAL_PATH_RE.test(cal ? calPath : url.pathname))
        return;
    const canonical = cal ? `${CAL}${calPath}/embed?embed=landers&embedType=inline`
        : url.origin === 'https://calendly.com' ? `${url.origin}${url.pathname}${url.search}`
            : url.origin === 'https://savvycal.com' ? `https://savvycal.com${url.pathname}?context=embed&placement=inline&show_view_changer=false&inline=true`
                : url.origin === 'https://tidycal.com' ? `https://tidycal.com${url.pathname}?embed=1`
                    : url.origin === 'https://meetings.hubspot.com' ? `https://meetings.hubspot.com${url.pathname}?embed=true` : undefined;
    if (canonical !== src)
        return;
    const ready = src.startsWith(`${CAL}/`);
    const attrs = {
        [CALENDAR_FRAME]: '', src, title: 'Scheduling calendar', loading: 'lazy', referrerpolicy: 'no-referrer',
        sandbox: 'allow-scripts allow-same-origin allow-forms',
        style: `${ready ? 'position:fixed!important;visibility:hidden!important;inset:0 auto auto 0;height:clamp(700px,85vh,900px)' : 'display:block;height:clamp(340px,58vh,480px)'};width:100%;margin:12px auto 0;border:1px solid #d6dadd;border-radius:8px;background:white;box-sizing:border-box`,
    };
    if (ready) {
        attrs.allow = 'payment';
        attrs.name = 'cal-embed=landers';
    }
    return attrs;
}
export function projectPreviewLocal(html, entryPath, assets, styles = new Map()) {
    const doc = parse(html);
    const usedAssets = new Set(), blockedExtStyles = new Set(), blockedExtFonts = new Set();
    const blockedExtImages = new Set(), missingLocal = new Set();
    let strippedSvgCount = 0, strippedScriptCount = 0, strippedBaseCount = 0, strippedIframeCount = 0, strippedEventHandlerCount = 0, buyLinkCount = 0;
    let stylesIncomplete = false, importBudget = 2 * 1024 * 1024;
    const resolve = (reference, from, inline) => {
        const value = reference.trim();
        if (inline && (INLINE_IMAGE.test(value) || ((inline === 'css' || inline === 'font-face') && (INLINE_FONT.test(value) || (inline === 'font-face' && INLINE_FONT_OCTET.test(value))))))
            return value;
        if (EXTERNAL_URL_RE.test(value)) {
            if (/\.(?:woff2?|ttf|otf|eot)(?:[?#]|$)/i.test(value) || /fonts\.g(?:oogleapis|static)\.com/i.test(value))
                blockedExtFonts.add(value);
            else
                blockedExtImages.add(value);
            return undefined;
        }
        const p = previewAssetPathLocal(value, from);
        const url = p === null ? undefined : assets.get(p);
        if (url)
            usedAssets.add(url);
        else if (p !== null)
            missingLocal.add(p);
        return url;
    };
    const rewriteUrlTokens = (value, from, mode) => value.replace(/\burl\(\s*(?:"([^"\r\n]*)"|'([^'\r\n]*)'|([^\s)]+))\s*\)/gi, (_, d, s, b) => `url("${(resolve(d ?? s ?? b, from, mode) ?? '').replace(/["\\]/g, '\\$&')}")`);
    const rewriteUrls = (value, from) => {
        if (!/@font-face\b/i.test(value))
            return rewriteUrlTokens(value, from, 'css');
        const out = [];
        let cursor = 0;
        for (const m of value.matchAll(/@font-face\s*\{[^}]*\}/gi)) {
            const start = m.index ?? 0;
            if (start > cursor)
                out.push(rewriteUrlTokens(value.slice(cursor, start), from, 'css'));
            out.push(rewriteUrlTokens(m[0], from, 'font-face'));
            cursor = start + m[0].length;
        }
        if (cursor < value.length)
            out.push(rewriteUrlTokens(value.slice(cursor), from, 'css'));
        return out.join('');
    };
    function css(value, from, stack = [from]) {
        if (!/@import\b/i.test(value))
            return rewriteUrls(value, from).replace(/<(?=\/style\b)/gi, '\\3c ');
        const result = [];
        let cursor = 0;
        for (const { start, end, active, reference, conditions } of scanCssImports(maskCssComments(value))) {
            result.push(rewriteUrls(value.slice(cursor, start), from));
            cursor = end;
            if (!active || reference === undefined)
                continue;
            if (EXTERNAL_URL_RE.test(reference.trim())) {
                if (/fonts\.g(?:oogleapis|static)\.com|typekit|use\.fontawesome/i.test(reference))
                    blockedExtFonts.add(reference.trim());
                else
                    blockedExtStyles.add(reference.trim());
                continue;
            }
            const p = previewAssetPathLocal(reference, from);
            if (!p)
                continue;
            const text = styles.get(p);
            if (text === undefined || text.length > importBudget || stack.length >= 16 || stack.includes(p)) {
                stylesIncomplete = true;
                if (text === undefined)
                    missingLocal.add(p);
                continue;
            }
            importBudget -= text.length;
            const imported = wrapCssImportRules(css(text, p, [...stack, p]), conditions);
            if (imported === undefined)
                stylesIncomplete = true;
            else
                result.push(imported);
        }
        result.push(rewriteUrls(value.slice(cursor), from));
        return result.join('').replace(/<(?=\/style\b)/gi, '\\3c ');
    }
    const sourcePositions = new Map(), ids = new Map(), roots = new Set(), sourceOrder = [];
    const sliceRoot = (element) => {
        let boundary, fallback = element, reachedWrapper = false;
        for (let node = element; node;) {
            if (declared(node))
                return node;
            if (!boundary && Object.hasOwn(BOUNDARY, node.tagName))
                boundary = node;
            const parent = node.parentNode;
            if (!parent || !tree.isElementNode(parent))
                break;
            reachedWrapper ||= Object.hasOwn(WRAPPER, parent.tagName);
            if (!reachedWrapper)
                fallback = parent;
            if (parent.tagName === 'body')
                break;
            node = parent;
        }
        return boundary ?? fallback;
    };
    function walk(parent, parentPath, inBody, invisible, depth) {
        if (depth > 256)
            throw new Error('Lander preview document is too deep.');
        let position = 0;
        for (const node of [...parent.childNodes]) {
            if (tree.isCommentNode(node))
                tree.detachNode(node);
            if (!tree.isElementNode(node))
                continue;
            position++;
            const tag = node.tagName;
            if (node.namespaceURI !== 'http://www.w3.org/1999/xhtml' || Object.hasOwn(DROP, tag)) {
                if (tag === 'svg')
                    strippedSvgCount++;
                else if (tag === 'script') {
                    if (!isExodusInjectedScript(node))
                        strippedScriptCount++;
                }
                else if (tag === 'base')
                    strippedBaseCount++;
                tree.detachNode(node);
                continue;
            }
            if (tag === 'meta') {
                if (attr(node, 'name')?.toLowerCase() !== 'viewport')
                    tree.detachNode(node);
                else
                    node.attrs = [{ name: 'name', value: 'viewport' }, { name: 'content', value: 'width=device-width, initial-scale=1' }];
                continue;
            }
            if (tag === 'iframe') {
                const attrs = inBody ? calendarFrameAttrs(attr(node, 'src'), attr(node, CALENDAR_FRAME) !== undefined) : undefined;
                if (!attrs) {
                    strippedIframeCount++;
                    tree.detachNode(node);
                }
                else {
                    node.attrs = Object.entries(attrs).map(([name, value]) => ({ name, value }));
                    node.childNodes = [];
                }
                continue;
            }
            if (tag === 'link') {
                const href = attr(node, 'href') ?? '', p = href ? previewAssetPathLocal(href, entryPath) : null;
                const isSheet = attr(node, 'rel')?.toLowerCase() === 'stylesheet' && attr(node, 'disabled') === undefined;
                const sheet = p && isSheet ? styles.get(p) : undefined;
                if (p && sheet !== undefined) {
                    const media = attr(node, 'media'), el = tree.createElement('style', node.namespaceURI, media ? [{ name: 'media', value: media }] : []);
                    tree.insertText(el, css(sheet, p));
                    tree.insertBefore(parent, el, node);
                }
                else if (isSheet && INLINE_CSS_DATA_RE.test(href.trim())) {
                    const decoded = decodeDataCssUri(href.trim(), importBudget);
                    if (decoded !== undefined) {
                        importBudget -= decoded.length;
                        const media = attr(node, 'media'), el = tree.createElement('style', node.namespaceURI, media ? [{ name: 'media', value: media }] : []);
                        tree.insertText(el, css(decoded, entryPath));
                        tree.insertBefore(parent, el, node);
                    }
                    else {
                        stylesIncomplete = true;
                    }
                }
                else if (p && isSheet) {
                    stylesIncomplete = true;
                    missingLocal.add(p);
                }
                else if (isSheet && EXTERNAL_URL_RE.test(href.trim())) {
                    if (/fonts\.g(?:oogleapis|static)\.com|typekit|use\.fontawesome/i.test(href))
                        blockedExtFonts.add(href.trim());
                    else
                        blockedExtStyles.add(href.trim());
                }
                tree.detachNode(node);
                continue;
            }
            const isBody = inBody || tag === 'body', isHidden = invisible || hidden(node);
            const nodePath = parentPath ? `${parentPath} > ${tag}:nth-child(${position})` : tag === 'body' ? 'body' : '';
            if (isBody && !isHidden && tag !== 'style') {
                sourcePositions.set(node, nodePath);
                sourceOrder.push(node);
                if (declared(node))
                    roots.add(node);
                if (tag === 'img' || /\burl\(/i.test(attr(node, 'style') ?? '') || node.childNodes.some(c => tree.isTextNode(c) && c.value.trim()))
                    roots.add(sliceRoot(node));
            }
            if (tag === 'style') {
                const raw = node.childNodes.map(c => tree.isTextNode(c) ? c.value : '').join('');
                node.childNodes = [];
                tree.insertText(node, css(raw, entryPath));
            }
            if (tag === 'form')
                node.tagName = node.nodeName = 'div';
            node.attrs = node.attrs.filter(item => {
                if (item.namespace)
                    return false;
                const { name, value } = item;
                if (/^on[a-z]/i.test(name)) {
                    strippedEventHandlerCount++;
                    return false;
                }
                if (tag === 'style' && name === 'media')
                    return true;
                if (tag === 'details' && name === 'name' && /^swipe-tabs-[\d-]+$/.test(value))
                    return true;
                if (tag === 'label' && name === 'for')
                    return true;
                if (tag === 'input' && name === 'name' && /^(?:radio|checkbox)$/i.test(attr(node, 'type') ?? ''))
                    return true;
                if (name === 'href') {
                    if (tag === 'a' && /^https?:\/\//i.test(value.trim()))
                        buyLinkCount++;
                    return tag === 'a' && /^#[^\s]*$/.test(value);
                }
                if ((name === 'src' && /^(?:img|audio|video|source|track)$/.test(tag)) || (name === 'poster' && tag === 'video')) {
                    const pic = name === 'poster' || tag === 'img' || (tag === 'source' && tree.isElementNode(parent) && parent.tagName === 'picture');
                    const url = resolve(value, entryPath, pic ? 'image' : undefined);
                    if (url)
                        item.value = url;
                    return Boolean(url);
                }
                if (name === 'srcset' && /^(?:img|source)$/.test(tag)) {
                    const entries = [];
                    for (const [, ref, desc] of value.matchAll(/(?:^|,)\s*(data:[^,\s]+,\S*[^,\s]|[^,\s]+)\s*([^,]*)/gi)) {
                        const size = desc.trim();
                        if (!/^(?:\d+w|\d+(?:\.\d+)?x)?$/.test(size))
                            continue;
                        const url = resolve(ref, entryPath, 'image');
                        if (url)
                            entries.push(size ? `${url} ${size}` : url);
                    }
                    item.value = entries.join(', ');
                    return Boolean(item.value);
                }
                if (name === 'style')
                    item.value = css(value, entryPath);
                if (name === 'id')
                    ids.set(value, (ids.get(value) ?? 0) + 1);
                return SAFE_ATTR.test(name);
            });
            const field = tag === 'select' || tag === 'textarea' || (tag === 'input' && !/^(?:submit|button|reset|image|radio|checkbox)$/i.test(attr(node, 'type') ?? ''));
            if (field && attr(node, 'disabled') === undefined)
                node.attrs.push({ name: 'disabled', value: '' });
            walk(node, nodePath, isBody, isHidden, depth + 1);
        }
    }
    walk(doc, '', false, false, 0);
    const candidates = sourceOrder.filter(n => roots.has(n)).map(n => ({ node: n, id: attr(n, 'data-slice-id')?.trim() || `slice:${sourcePositions.get(n)}` }));
    const counts = new Map();
    for (const { id } of candidates)
        counts.set(id, (counts.get(id) ?? 0) + 1);
    let sliceIdx = 0;
    for (const { node, id } of candidates) {
        if (counts.get(id) !== 1 || !node.parentNode)
            continue;
        let fragment = attr(node, 'id');
        if (!fragment || ids.get(fragment) !== 1 || !/^[\w-]+$/.test(fragment)) {
            fragment = `lander-preview-slice-${sliceIdx}`;
            while (ids.has(fragment))
                fragment += '-';
            ids.set(fragment, 1);
            node.attrs = node.attrs.filter(item => item.name !== 'id');
            node.attrs.push({ name: 'id', value: fragment });
        }
        sliceIdx++;
    }
    if (stylesIncomplete) {
        const root = doc.childNodes.find(n => tree.isElementNode(n) && n.tagName === 'html');
        const body = root && tree.isElementNode(root) && root.childNodes.find(n => tree.isElementNode(n) && n.tagName === 'body');
        if (body && tree.isElementNode(body)) {
            const notice = tree.createElement('p', body.namespaceURI, [
                { name: 'role', value: 'status' },
                { name: 'style', value: 'display:block!important;color:#331!important;background:#fff3cd!important;padding:12px!important;margin:0!important;font:14px system-ui!important' },
            ]);
            tree.insertText(notice, 'Some stylesheets could not be shown in this preview.');
            if (body.childNodes[0])
                tree.insertBefore(body, notice, body.childNodes[0]);
            else
                tree.appendChild(body, notice);
        }
    }
    const messages = [];
    if (strippedSvgCount)
        messages.push(`Stripped ${strippedSvgCount} inline <svg> element(s) — Exodus preview drops non-XHTML namespaces; use local PNG/WebP or CSS/Unicode icons.`);
    if (strippedScriptCount)
        messages.push(`Stripped ${strippedScriptCount} <script> tag(s) — use pure-CSS <details> or :checked controls instead of JavaScript.`);
    if (strippedBaseCount)
        messages.push(`Stripped ${strippedBaseCount} <base href> tag(s) — use relative local asset paths.`);
    if (strippedEventHandlerCount)
        messages.push(`Stripped ${strippedEventHandlerCount} inline event handler attribute(s) (on*).`);
    if (strippedIframeCount)
        messages.push(`Stripped ${strippedIframeCount} non-calendar <iframe> element(s).`);
    if (blockedExtFonts.size)
        messages.push(`Blocked ${blockedExtFonts.size} external CDN font(s) — package fonts locally or use system font stacks.`);
    if (blockedExtStyles.size)
        messages.push(`Blocked ${blockedExtStyles.size} external stylesheet(s) — inline or package CSS locally.`);
    if (blockedExtImages.size)
        messages.push(`Blocked ${blockedExtImages.size} external image link(s) — save images locally under assets/.`);
    if (missingLocal.size)
        messages.push(`Missing ${missingLocal.size} local asset(s): ${[...missingLocal].slice(0, 8).join(', ')}.`);
    return {
        html: serialize(doc), usedAssets, stylesIncomplete,
        warnings: {
            strippedSvgCount, strippedScriptCount, strippedBaseCount, strippedIframeCount, strippedEventHandlerCount, buyLinkCount,
            blockedExternalStylesheets: [...blockedExtStyles], blockedExternalFonts: [...blockedExtFonts],
            blockedExternalImages: [...blockedExtImages], missingLocalAssets: [...missingLocal], messages,
        },
    };
}
