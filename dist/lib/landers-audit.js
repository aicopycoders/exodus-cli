import { readLocalText } from './landers-local-file.js';
import { fragmentTargetExists, isDisclosureControl, isOfferAction, registerTarget } from './landers-fragments.js';
import { defaultTreeAdapter as tree, parse } from 'parse5';
import { AD_IN_FRONT_FLAGS, formatCliAdInFrontSummary, parseCliAdInFrontFlags, } from './landers-ad-in-front.js';
export const auditSwitches = {
    audit: ['file', ...AD_IN_FRONT_FLAGS, 'json'],
};
export const auditHelp = `  exodus landers audit --file PATH.html [--ad-hook TEXT] [--ad-angle TEXT] [--ad-format static|video|ugc] [--json]
      Run a free, offline Page Health & Speed check on a local HTML file (plus an Ad-to-Page Congruence score when --ad-hook/--ad-angle is passed).`;
const STATUS_ICONS = {
    pass: '✓',
    warn: '⚠',
    fail: '✗',
};
const NON_CONTENT_TAGS = new Set(['script', 'style', 'template', 'noscript', 'svg', 'iframe']);
const CTA_CLASS_RE = /\b(?:btn|button|cta|buy|order|checkout|shop-now|primary-action)\b/i;
const UTILITY_BUTTON_RE = /\b(?:close|dismiss|menu|nav|hamburger|toggle|accordion|prev|next|back|carousel)\b/i;
const BROKEN_IMG_SRC_RE = /^(?:about:blank|#|javascript:|blob:|file:|chrome:|https?:\/\/(?:www\.)?example\.(?:com|org|net|invalid)\b)|(?:via\.placeholder\.com|placeholder\.com\/|placehold\.it|placehold\.co|dummyimage\.com|broken-?image|missing-?image|\/(?:undefined|null)$)|^(?:undefined|null)$|\{\{[\s\S]*?\}\}|\[\s*INSERT\b[^\]]*\]/i;
const FIXED_WIDTH_TRAP_RE = /(?<![a-z-])width\s*:\s*(?:9\d{2}|[1-9]\d{3})px\b/i;
const IFRAME_FIXED_WIDTH_STYLE_RE = /(?<![a-z-])width\s*:\s*(\d+(?:\.\d+)?)px\b/i;
const RESPONSIVE_WIDTH_STYLE_RE = /\bmax-width\s*:|(?<![a-z-])width\s*:\s*100%/i;
const VIDEO_IFRAME_HOST_RE = /(?:^|\.)(?:youtube\.com|youtube-nocookie\.com|youtu\.be|vimeo\.com|wistia\.com|wistia\.net|loom\.com)$/i;
const MAX_WIDTH_RE = /\bmax-width\s*:/i;
const VISIBILITY_HIDDEN_RE = /\bvisibility\s*:\s*hidden\b/i;
const OPACITY_ZERO_RE = /(?<![a-z-])opacity\s*:\s*0(?:\.0+)?(?:\s*!important)?(?:\s*;|\s*$)/i;
const DISPLAY_NONE_RE = /\bdisplay\s*:\s*none\b/i;
const HERO_TOKEN_RE = /^(?:hero|hero-section|hero-wrapper|main-hero)$/i;
const HERO_ANCESTOR_TOKEN_RE = /(?:^|[\s_-])hero(?:$|[\s_-])/i;
const NEGATIVE_VERTICAL_MARGIN_PROP_RE = /(?:^|[;\s])margin-(?:top|bottom|block-start|block-end)\s*:\s*(?:-(?:0*\.[1-9]|[1-9])|calc\(\s*-)/i;
const NEGATIVE_MARGIN_BLOCK_RE = /(?:^|[;\s])margin-block\s*:\s*([^;]+)/gi;
const MARGIN_SHORTHAND_RE = /(?:^|[;\s])margin\s*:\s*([^;]+)/gi;
const NEGATIVE_MARGIN_TOKEN_RE = /^-(?:0*\.[1-9]|[1-9])|^calc\(\s*-/i;
const POSITION_ABSOLUTE_RE = /\bposition\s*:\s*absolute\b/i;
const OVERFLOW_CLIPPED_RE = /\boverflow(?:-y)?\s*:\s*(?:hidden|clip)\b/i;
const FIXED_HEIGHT_DECL_RE = /(?<![a-z-])height\s*:\s*(\d+(?:\.\d+)?)(px|rem|em|vh)\b/i;
const DECORATIVE_OR_BG_CLASS_RE = /(?:^|[\s_-])(?:bg|background|backdrop|overlay|scrim|icon|badge|avatar|logo|visually-hidden|sr-only)(?:$|[\s_-])/i;
const MEDIA_TAG_OR_COLLAGE_SELECTOR_RE = /(?:^|[\s>+~])(?:img|figure|picture|video|[a-z0-9_-]*[.#][a-z0-9_-]*(?:hero__images|collage|overlap)[a-z0-9_-]*)$/i;
const MEDIA_CONTAINER_SELECTOR_RE = /(?:^|[\s>+~])(?:figure|picture|[a-z0-9_-]*[.#][a-z0-9_-]*(?:image|img|photo|media|thumb|thumbnail|card-img|card__img|hero__images|collage|overlap)[a-z0-9_-]*)$/i;
const MEDIA_CONTAINER_TAGS = new Set(['div', 'figure', 'picture', 'section', 'article', 'aside', 'span', 'li']);
const TEXT_BLOCK_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'p', 'ul', 'ol', 'blockquote']);
const PLACEHOLDER_TOKEN_CHECKS = [
    { label: 'Lorem ipsum', pattern: /\blorem\s+ipsum\b/i },
    { label: '{{...}} template token', pattern: /\{\{\s*[^{}]+\s*\}\}/ },
    { label: '[INSERT ...] placeholder', pattern: /\[\s*INSERT\b[^\]]*\]/i },
    { label: 'undefined token', pattern: /\bundefined\b/ },
];
const SUMMARY_LABELS = {
    links: 'broken or dead links',
    media: 'image integrity',
    mobile: 'mobile viewport/overflow',
    speed: 'page weight and load speed',
    render: 'render visibility',
    hygiene: 'launch hygiene',
};
const STOP_WORDS = new Set([
    'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'being', 'but', 'by', 'can', 'could',
    'did', 'do', 'does', 'for', 'from', 'get', 'got', 'had', 'has', 'have', 'he', 'her', 'here',
    'hers', 'him', 'his', 'how', 'i', 'if', 'in', 'into', 'is', 'it', 'its', 'just', 'like',
    'make', 'me', 'more', 'most', 'my', 'no', 'not', 'now', 'of', 'off', 'on', 'one', 'only',
    'or', 'our', 'out', 'over', 'really', 'said', 'she', 'should', 'so', 'some', 'still', 'than',
    'that', 'the', 'their', 'them', 'then', 'there', 'these', 'they', 'this', 'those', 'to', 'too',
    'try', 'up', 'us', 'very', 'was', 'we', 'were', 'what', 'when', 'where', 'which', 'who', 'why',
    'will', 'with', 'without', 'won', 'wont', 'would', 'you', 'your', 'yours',
]);
function sanitizeTerminal(value) {
    return value.replace(/\p{Cc}/gu, ' ');
}
function flagString(flags, key) {
    const value = flags[key];
    if (value === undefined)
        return undefined;
    if (typeof value !== 'string' || !value.trim()) {
        throw new Error(`--${key} needs a value.`);
    }
    return value.trim();
}
function getAttr(el, name) {
    const lower = name.toLowerCase();
    return el.attrs.find(a => a.name.toLowerCase() === lower)?.value;
}
function isHidden(el) {
    if (getAttr(el, 'hidden') !== undefined)
        return true;
    if (getAttr(el, 'aria-hidden')?.toLowerCase() === 'true')
        return true;
    const style = getAttr(el, 'style');
    if (style && (DISPLAY_NONE_RE.test(style) || VISIBILITY_HIDDEN_RE.test(style)))
        return true;
    return false;
}
function visibleTextOf(node) {
    let out = '';
    for (const child of node.childNodes) {
        if (tree.isTextNode(child)) {
            out += child.value;
        }
        else if (tree.isElementNode(child)) {
            if (NON_CONTENT_TAGS.has(child.tagName) || isHidden(child))
                continue;
            out += ` ${visibleTextOf(child)} `;
        }
    }
    return out.replace(/\s+/g, ' ').trim();
}
function rawTextOf(node) {
    let out = '';
    for (const child of node.childNodes) {
        if (tree.isTextNode(child)) {
            out += child.value;
        }
        else if (tree.isElementNode(child)) {
            out += rawTextOf(child);
        }
    }
    return out;
}
function stripCssComments(css) {
    return css.replace(/\/\*[\s\S]*?\*\//g, '');
}
function countCssOverflowTraps(css) {
    const stripped = stripCssComments(css);
    let traps = 0;
    const blockRe = /\{([^{}]*)\}/g;
    let match;
    while ((match = blockRe.exec(stripped)) !== null) {
        const decl = match[1] ?? '';
        if (FIXED_WIDTH_TRAP_RE.test(decl) && !MAX_WIDTH_RE.test(decl)) {
            traps++;
        }
    }
    return traps;
}
function hasInlineOverflowTrap(style) {
    return FIXED_WIDTH_TRAP_RE.test(style) && !MAX_WIDTH_RE.test(style);
}
function measureInlineBase64FontBytes(css) {
    const stripped = stripCssComments(css);
    let totalBytes = 0;
    const encoder = new TextEncoder();
    const fontFaceRe = /@font-face\s*\{([^}]*)\}/gi;
    let blockMatch;
    while ((blockMatch = fontFaceRe.exec(stripped)) !== null) {
        const body = blockMatch[1] ?? '';
        const dataUriRe = /data:[^)"'\s]*;base64,[A-Za-z0-9+/=\s]+/gi;
        let uriMatch;
        while ((uriMatch = dataUriRe.exec(body)) !== null) {
            totalBytes += encoder.encode(uriMatch[0]).byteLength;
        }
    }
    return totalBytes;
}
function hasVisibilityTrapDecl(decl) {
    return VISIBILITY_HIDDEN_RE.test(decl) || OPACITY_ZERO_RE.test(decl);
}
function isCriticalCssSelector(selectorList) {
    for (const raw of selectorList.split(',')) {
        const trimmed = raw.trim();
        if (!trimmed)
            continue;
        const parts = trimmed.split(/[\s>+~]+/).filter(Boolean);
        const subject = parts[parts.length - 1];
        if (!subject)
            continue;
        if (subject.includes(':'))
            continue;
        if (/^(?:body|main)$/i.test(subject))
            return true;
        if (/^(?:[a-z][a-z0-9]*)?[.#](?:hero|hero-section|hero-wrapper|main-hero)$/i.test(subject)) {
            return true;
        }
    }
    return false;
}
function countCssVisibilityTraps(css) {
    const stripped = stripCssComments(css);
    let traps = 0;
    function scan(source) {
        let i = 0;
        const len = source.length;
        while (i < len) {
            const openIdx = source.indexOf('{', i);
            if (openIdx === -1)
                break;
            const prelude = source.slice(i, openIdx).trim();
            let depth = 1;
            let j = openIdx + 1;
            while (j < len && depth > 0) {
                const ch = source[j];
                if (ch === '{')
                    depth++;
                else if (ch === '}')
                    depth--;
                j++;
            }
            const body = source.slice(openIdx + 1, Math.max(openIdx + 1, j - 1));
            i = j;
            if (prelude.startsWith('@')) {
                if (/^@(?:-[a-z]+-)?keyframes\b/i.test(prelude) || /^@font-face\b/i.test(prelude)) {
                    continue;
                }
                scan(body);
                continue;
            }
            if (isCriticalCssSelector(prelude) && hasVisibilityTrapDecl(body)) {
                traps++;
            }
        }
    }
    scan(stripped);
    return traps;
}
function isHeroElement(el) {
    const id = getAttr(el, 'id')?.trim() ?? '';
    if (HERO_TOKEN_RE.test(id))
        return true;
    const cls = getAttr(el, 'class') ?? '';
    for (const token of cls.split(/\s+/)) {
        if (HERO_TOKEN_RE.test(token))
            return true;
    }
    return false;
}
function isHeroAncestorElement(el) {
    if (el.tagName === 'header' || isHeroElement(el))
        return true;
    const id = getAttr(el, 'id')?.trim() ?? '';
    const cls = getAttr(el, 'class') ?? '';
    return HERO_ANCESTOR_TOKEN_RE.test(`${id} ${cls}`);
}
function hasNegativeVerticalMarginDecl(decl) {
    if (NEGATIVE_VERTICAL_MARGIN_PROP_RE.test(decl))
        return true;
    NEGATIVE_MARGIN_BLOCK_RE.lastIndex = 0;
    let blockMatch;
    while ((blockMatch = NEGATIVE_MARGIN_BLOCK_RE.exec(decl)) !== null) {
        const tokens = (blockMatch[1] ?? '').trim().split(/\s+/);
        if (tokens.some(token => NEGATIVE_MARGIN_TOKEN_RE.test(token)))
            return true;
    }
    MARGIN_SHORTHAND_RE.lastIndex = 0;
    let marginMatch;
    while ((marginMatch = MARGIN_SHORTHAND_RE.exec(decl)) !== null) {
        const tokens = (marginMatch[1] ?? '').trim().split(/\s+/);
        if (tokens.length >= 1 && tokens.length <= 4) {
            if (NEGATIVE_MARGIN_TOKEN_RE.test(tokens[0]))
                return true;
            if (tokens.length >= 3 && NEGATIVE_MARGIN_TOKEN_RE.test(tokens[2]))
                return true;
        }
    }
    return false;
}
function hasRiskyFixedHeightDecl(decl) {
    const match = FIXED_HEIGHT_DECL_RE.exec(decl);
    if (!match)
        return false;
    const value = Number.parseFloat(match[1]);
    const unit = match[2].toLowerCase();
    if (!Number.isFinite(value))
        return false;
    if (unit === 'px')
        return value > 48;
    if (unit === 'rem' || unit === 'em')
        return value >= 4;
    if (unit === 'vh')
        return value >= 10;
    return false;
}
function countCssMediaOverlapTraps(css) {
    const stripped = stripCssComments(css);
    let negativeMediaMargins = 0;
    let unclippedFixedHeightMedia = 0;
    function scan(source) {
        let i = 0;
        const len = source.length;
        while (i < len) {
            const openIdx = source.indexOf('{', i);
            if (openIdx === -1)
                break;
            const prelude = source.slice(i, openIdx).trim();
            let depth = 1;
            let j = openIdx + 1;
            while (j < len && depth > 0) {
                const ch = source[j];
                if (ch === '{')
                    depth++;
                else if (ch === '}')
                    depth--;
                j++;
            }
            const body = source.slice(openIdx + 1, Math.max(openIdx + 1, j - 1));
            i = j;
            if (prelude.startsWith('@')) {
                if (/^@(?:-[a-z]+-)?keyframes\b/i.test(prelude) || /^@font-face\b/i.test(prelude)) {
                    continue;
                }
                scan(body);
                continue;
            }
            const selectors = prelude
                .split(',')
                .map(s => s.trim())
                .filter(s => s && !/(?:visually-hidden|sr-only|::?(?:before|after))/i.test(s));
            if (!selectors.length)
                continue;
            if (hasNegativeVerticalMarginDecl(body) && selectors.some(sel => MEDIA_TAG_OR_COLLAGE_SELECTOR_RE.test(sel))) {
                negativeMediaMargins++;
            }
            if (hasRiskyFixedHeightDecl(body) &&
                !OVERFLOW_CLIPPED_RE.test(body) &&
                selectors.some(sel => MEDIA_CONTAINER_SELECTOR_RE.test(sel))) {
                unclippedFixedHeightMedia++;
            }
        }
    }
    scan(stripped);
    return { negativeMediaMargins, unclippedFixedHeightMedia };
}
function isDecorativeOrBackgroundMedia(el) {
    const role = getAttr(el, 'role')?.toLowerCase();
    if (role === 'presentation' || role === 'none')
        return true;
    if (getAttr(el, 'aria-hidden')?.toLowerCase() === 'true')
        return true;
    const dataRole = getAttr(el, 'data-role')?.toLowerCase();
    if (dataRole === 'background' || dataRole === 'chrome')
        return true;
    const idAndClass = `${getAttr(el, 'id') ?? ''} ${getAttr(el, 'class') ?? ''}`;
    return DECORATIVE_OR_BG_CLASS_RE.test(idAndClass);
}
function isTinyIconImg(el) {
    const heightAttr = Number.parseFloat((getAttr(el, 'height') ?? '').replace(/px$/i, ''));
    const widthAttr = Number.parseFloat((getAttr(el, 'width') ?? '').replace(/px$/i, ''));
    if (Number.isFinite(heightAttr) && heightAttr > 0 && heightAttr <= 48)
        return true;
    if (Number.isFinite(widthAttr) && widthAttr > 0 && widthAttr <= 48)
        return true;
    return false;
}
function hasDirectContentMediaChild(container) {
    for (const child of container.childNodes) {
        if (!tree.isElementNode(child) || isHidden(child))
            continue;
        if (child.tagName === 'img') {
            if (!isDecorativeOrBackgroundMedia(child) && !isTinyIconImg(child))
                return true;
        }
        else if (child.tagName === 'video') {
            return true;
        }
        else if (child.tagName === 'picture') {
            for (const grand of child.childNodes) {
                if (tree.isElementNode(grand) &&
                    grand.tagName === 'img' &&
                    !isHidden(grand) &&
                    !isDecorativeOrBackgroundMedia(grand) &&
                    !isTinyIconImg(grand)) {
                    return true;
                }
            }
        }
    }
    return false;
}
function containerHasTextContent(container) {
    for (const child of container.childNodes) {
        if (!tree.isElementNode(child) || isHidden(child))
            continue;
        if (TEXT_BLOCK_TAGS.has(child.tagName) && visibleTextOf(child).length > 0)
            return true;
    }
    return visibleTextOf(container).length >= 20;
}
function classifyLinkHref(href) {
    if (href === undefined)
        return 'empty';
    const trimmed = href.trim();
    if (!trimmed)
        return 'empty';
    if (/^#(?:!|0|#)?$/.test(trimmed))
        return 'dead';
    if (/^javascript:/i.test(trimmed))
        return 'dead';
    if (/^(?:undefined|null)$/i.test(trimmed))
        return 'malformed';
    if (/\{\{[\s\S]*?\}\}/.test(trimmed) || /^\[\s*INSERT\b[^\]]*\]$/i.test(trimmed))
        return 'malformed';
    if (/^(?:about:blank|blob:|file:|chrome:|data:)/i.test(trimmed))
        return 'malformed';
    if (/^(?:htp|htps|htttp|htttps):\/\//i.test(trimmed) || /^https?\/\/(?!\/)/i.test(trimmed)) {
        return 'malformed';
    }
    if (/^https?:/i.test(trimmed)) {
        if (!/^https?:\/\/[^/\s?#]+/i.test(trimmed))
            return 'malformed';
        try {
            const parsed = new URL(trimmed);
            if (!parsed.hostname || /\s/.test(parsed.hostname) || parsed.hostname.startsWith('.') || parsed.hostname.endsWith('.')) {
                return 'malformed';
            }
            return 'valid';
        }
        catch {
            return 'malformed';
        }
    }
    if (trimmed.startsWith('//')) {
        try {
            const parsed = new URL(`https:${trimmed}`);
            return parsed.hostname ? 'valid' : 'malformed';
        }
        catch {
            return 'malformed';
        }
    }
    if (/^mailto:/i.test(trimmed)) {
        const address = trimmed.slice(7).split('?')[0]?.trim() ?? '';
        return address.includes('@') && !/\s/.test(address) ? 'valid' : 'malformed';
    }
    if (/^(?:tel|sms):/i.test(trimmed)) {
        const number = trimmed.replace(/^(?:tel|sms):/i, '').trim();
        return /\d/.test(number) ? 'valid' : 'malformed';
    }
    if (trimmed.startsWith('#')) {
        return 'valid';
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
        try {
            new URL(trimmed);
            return 'valid';
        }
        catch {
            return 'malformed';
        }
    }
    return 'valid';
}
function isBrokenImgSrc(src) {
    if (src === undefined)
        return true;
    const trimmed = src.trim();
    if (!trimmed)
        return true;
    if (BROKEN_IMG_SRC_RE.test(trimmed))
        return true;
    if (/^https?:/i.test(trimmed)) {
        if (!/^https?:\/\/[^/\s?#]+/i.test(trimmed))
            return true;
        try {
            const parsed = new URL(trimmed);
            if (!parsed.hostname)
                return true;
        }
        catch {
            return true;
        }
    }
    return false;
}
function isBrokenVideoSrc(src) {
    if (src === undefined)
        return true;
    const trimmed = src.trim();
    if (!trimmed)
        return true;
    if (/^data:text\/html/i.test(trimmed))
        return true;
    return isBrokenImgSrc(trimmed);
}
function hasValidVideoSource(video) {
    const ownSrc = getAttr(video, 'src');
    if (ownSrc !== undefined) {
        return !isBrokenVideoSrc(ownSrc);
    }
    for (const child of video.childNodes) {
        if (tree.isElementNode(child) && child.tagName === 'source') {
            if (!isBrokenVideoSrc(getAttr(child, 'src')))
                return true;
        }
    }
    return false;
}
function isVideoIframe(iframe) {
    const src = getAttr(iframe, 'src')?.trim() ?? '';
    if (!src)
        return false;
    if (/^https?:\/\//i.test(src)) {
        try {
            const parsed = new URL(src);
            return VIDEO_IFRAME_HOST_RE.test(parsed.hostname.toLowerCase());
        }
        catch {
            return false;
        }
    }
    return false;
}
function isNonResponsiveVideoIframe(iframe) {
    const style = getAttr(iframe, 'style') ?? '';
    if (RESPONSIVE_WIDTH_STYLE_RE.test(style))
        return false;
    const styleWidthMatch = IFRAME_FIXED_WIDTH_STYLE_RE.exec(style);
    if (styleWidthMatch && Number(styleWidthMatch[1]) > 500) {
        return true;
    }
    const widthAttr = getAttr(iframe, 'width')?.trim() ?? '';
    if (widthAttr && !widthAttr.endsWith('%')) {
        const numericWidth = Number.parseFloat(widthAttr.replace(/px$/i, ''));
        if (Number.isFinite(numericWidth) && numericWidth > 500) {
            return true;
        }
    }
    return false;
}
function computeGrade(score) {
    if (score >= 85)
        return 'A';
    if (score >= 70)
        return 'B';
    if (score >= 50)
        return 'C';
    return 'D';
}
export function auditLocalHtml(html, preview) {
    const source = typeof html === 'string' ? html : '';
    const byteLength = new TextEncoder().encode(source).byteLength;
    const htmlKb = byteLength === 0 ? 0 : Math.round((byteLength / 1024) * 10) / 10;
    const doc = parse(source);
    let firstVisibleH1;
    let hasViewport = false;
    let hasMetaRefresh = false;
    let titleText = '';
    let overflowTrapCount = 0;
    let visibilityTrapCount = 0;
    let negativeMediaMarginCount = 0;
    let absoluteContentImgCount = 0;
    let unclippedFixedHeightMediaCount = 0;
    let blockingHeadScripts = 0;
    let inlineFontBytes = 0;
    const targets = new Set();
    const links = [];
    let pending = 0;
    let buttonCtaCount = 0;
    const images = [];
    const videos = [];
    const videoIframes = [];
    function walk(parent, inHead, inBody, hiddenAncestor, inHero, inHeaderOrNav, parentEl, nonPictureAncestorEl, depth) {
        if (depth > 256)
            return;
        for (const node of parent.childNodes) {
            if (!tree.isElementNode(node))
                continue;
            const tag = node.tagName;
            const nextInHead = inHead || tag === 'head';
            const nextInBody = inBody || tag === 'body';
            const inlineStyle = getAttr(node, 'style');
            registerTarget(targets, node);
            if (tag === 'meta') {
                const name = getAttr(node, 'name')?.trim().toLowerCase();
                if (name === 'viewport') {
                    const content = getAttr(node, 'content') ?? '';
                    if (/width\s*=\s*device-width/i.test(content)) {
                        hasViewport = true;
                    }
                }
                const httpEquiv = getAttr(node, 'http-equiv')?.trim().toLowerCase();
                if (httpEquiv === 'refresh') {
                    hasMetaRefresh = true;
                }
            }
            if (tag === 'title' && !titleText) {
                titleText = rawTextOf(node).replace(/\s+/g, ' ').trim();
            }
            if (tag === 'style') {
                const cssText = rawTextOf(node);
                overflowTrapCount += countCssOverflowTraps(cssText);
                visibilityTrapCount += countCssVisibilityTraps(cssText);
                inlineFontBytes += measureInlineBase64FontBytes(cssText);
                const cssMediaOverlaps = countCssMediaOverlapTraps(cssText);
                negativeMediaMarginCount += cssMediaOverlaps.negativeMediaMargins;
                unclippedFixedHeightMediaCount += cssMediaOverlaps.unclippedFixedHeightMedia;
                continue;
            }
            if (tag === 'script') {
                if (nextInHead && !nextInBody) {
                    const src = getAttr(node, 'src')?.trim();
                    const type = getAttr(node, 'type')?.trim().toLowerCase();
                    const nonExecutable = type === 'application/ld+json' || type === 'application/json' || type === 'importmap';
                    const isModule = type === 'module';
                    const hasDefer = getAttr(node, 'defer') !== undefined;
                    const hasAsync = getAttr(node, 'async') !== undefined;
                    if (src && !nonExecutable && !isModule && !hasDefer && !hasAsync) {
                        blockingHeadScripts++;
                    }
                }
                continue;
            }
            if (tag === 'template' || tag === 'noscript') {
                continue;
            }
            if (inlineStyle && hasInlineOverflowTrap(inlineStyle)) {
                overflowTrapCount++;
            }
            if (tag === 'body' || tag === 'main' || (nextInBody && isHeroElement(node))) {
                const bodyHardHidden = tag === 'body' && (getAttr(node, 'hidden') !== undefined || Boolean(inlineStyle && DISPLAY_NONE_RE.test(inlineStyle)));
                if (bodyHardHidden || (inlineStyle && hasVisibilityTrapDecl(inlineStyle))) {
                    visibilityTrapCount++;
                }
            }
            const nodeHidden = hiddenAncestor || isHidden(node);
            const nextInHero = inHero || (nextInBody && isHeroAncestorElement(node));
            const nextInHeaderOrNav = inHeaderOrNav || tag === 'header' || tag === 'nav';
            if (nextInBody && !nodeHidden) {
                if (tag === 'h1' && !firstVisibleH1) {
                    firstVisibleH1 = node;
                }
                if (tag === 'img') {
                    images.push(node);
                    if (inlineStyle && !isDecorativeOrBackgroundMedia(node)) {
                        if (hasNegativeVerticalMarginDecl(inlineStyle)) {
                            negativeMediaMarginCount++;
                        }
                        const hostContainer = parentEl?.tagName === 'picture' ? nonPictureAncestorEl : parentEl;
                        if (POSITION_ABSOLUTE_RE.test(inlineStyle) &&
                            !nextInHero &&
                            !nextInHeaderOrNav &&
                            hostContainer &&
                            containerHasTextContent(hostContainer)) {
                            absoluteContentImgCount++;
                        }
                    }
                }
                else if (tag === 'video') {
                    videos.push(node);
                    if (inlineStyle && hasNegativeVerticalMarginDecl(inlineStyle)) {
                        negativeMediaMarginCount++;
                    }
                }
                else if (tag === 'figure' || tag === 'picture') {
                    if (inlineStyle && !isDecorativeOrBackgroundMedia(node) && hasNegativeVerticalMarginDecl(inlineStyle)) {
                        negativeMediaMarginCount++;
                    }
                }
                else if (tag === 'iframe' && isVideoIframe(node)) {
                    videoIframes.push(node);
                }
                if (MEDIA_CONTAINER_TAGS.has(tag) &&
                    !nextInHeaderOrNav &&
                    inlineStyle &&
                    hasRiskyFixedHeightDecl(inlineStyle) &&
                    !OVERFLOW_CLIPPED_RE.test(inlineStyle) &&
                    hasDirectContentMediaChild(node)) {
                    unclippedFixedHeightMediaCount++;
                }
                if (tag === 'a') {
                    const href = getAttr(node, 'href');
                    const isCta = isOfferAction(node);
                    const isNamedAnchorTarget = href === undefined &&
                        (getAttr(node, 'name') !== undefined || getAttr(node, 'id') !== undefined) &&
                        !isCta &&
                        !visibleTextOf(node);
                    if (!isNamedAnchorTarget) {
                        const jump = href?.trim();
                        const planned = preview && jump === '#' && getAttr(node, 'onclick') === undefined &&
                            getAttr(node, 'disabled') === undefined && getAttr(node, 'aria-disabled') !== 'true' &&
                            (getAttr(node, 'data-route-target') === 'next' || getAttr(node, 'data-no-thanks') !== undefined ||
                                (preview.plannedButton && (getAttr(node, 'data-cta') ?? 'false').toLowerCase() !== 'false'));
                        if (planned) {
                            pending++;
                            links.push({ isCta, issue: 'valid' });
                        }
                        else if (!isDisclosureControl(node))
                            links.push({ isCta, issue: classifyLinkHref(href), jump: jump?.startsWith('#') ? jump : undefined });
                    }
                }
                else if (tag === 'button') {
                    const type = getAttr(node, 'type')?.toLowerCase();
                    const cls = getAttr(node, 'class') ?? '';
                    const hasDataCta = getAttr(node, 'data-lander-cta') !== undefined;
                    const label = visibleTextOf(node) || getAttr(node, 'aria-label')?.trim() || '';
                    const isUtility = type === 'reset' ||
                        (!hasDataCta && !CTA_CLASS_RE.test(cls) && (!label || UTILITY_BUTTON_RE.test(`${cls} ${label}`)));
                    if (!isUtility) {
                        buttonCtaCount++;
                    }
                }
                else if (tag === 'input') {
                    const type = getAttr(node, 'type')?.toLowerCase();
                    const cls = getAttr(node, 'class') ?? '';
                    const hasDataCta = getAttr(node, 'data-lander-cta') !== undefined;
                    if (type === 'submit' || (type === 'button' && (hasDataCta || CTA_CLASS_RE.test(cls)))) {
                        buttonCtaCount++;
                    }
                }
            }
            const nextNonPictureAncestor = tag === 'picture' ? nonPictureAncestorEl : node;
            walk(node, nextInHead, nextInBody, nodeHidden, nextInHero, nextInHeaderOrNav, node, nextNonPictureAncestor, depth + 1);
        }
    }
    walk(doc, false, false, false, false, false, undefined, undefined, 0);
    const htmlEl = doc.childNodes.find(n => tree.isElementNode(n) && n.tagName === 'html');
    const bodyEl = htmlEl?.childNodes.find(n => tree.isElementNode(n) && n.tagName === 'body');
    const bodyVisibleText = bodyEl ? visibleTextOf(bodyEl) : '';
    const visibleTextLength = bodyVisibleText.length;
    const inlineFontKb = inlineFontBytes === 0 ? 0 : Math.round((inlineFontBytes / 1024) * 10) / 10;
    const linkCount = links.length;
    let missing = 0;
    for (const link of links)
        if (link.jump && link.issue === 'valid' && !fragmentTargetExists(id => targets.has(id), link.jump)) {
            link.issue = 'missing';
            missing++;
        }
    const emptyLinkCount = links.filter(l => l.issue === 'empty').length;
    const deadLinkCount = links.filter(l => l.issue === 'dead').length;
    const malformedLinkCount = links.filter(l => l.issue === 'malformed').length;
    const brokenLinkCount = emptyLinkCount + deadLinkCount + malformedLinkCount + missing;
    const hasBrokenCtaLink = links.some(l => l.isCta && l.issue !== 'valid');
    const ctaCount = links.filter(l => l.isCta).length + buttonCtaCount;
    let linksScore = 20;
    let linksCheck;
    if (brokenLinkCount === 0) {
        linksScore = 20;
        linksCheck = {
            id: 'links-destinations',
            category: 'links',
            title: 'Links & Destinations',
            status: 'pass',
            impact: 'high',
            detail: pending ? `${pending} links still need their funnel destinations from upload-funnel.` : linkCount === 0
                ? 'No broken links detected (0 anchor links on page).'
                : `All ${linkCount} ${linkCount === 1 ? 'link has' : 'links have'} valid destinations.`,
        };
    }
    else {
        const reasons = [];
        if (deadLinkCount > 0)
            reasons.push(`${deadLinkCount} dead '#' or javascript:`);
        if (missing)
            reasons.push(`${missing} missing page ${missing === 1 ? 'target' : 'targets'}`);
        if (emptyLinkCount > 0)
            reasons.push(`${emptyLinkCount} empty href`);
        if (malformedLinkCount > 0)
            reasons.push(`${malformedLinkCount} malformed URL`);
        const allBroken = brokenLinkCount === linkCount;
        const isFail = pending > 0 || hasBrokenCtaLink || brokenLinkCount - missing >= 3 || (allBroken && !missing);
        linksScore = isFail ? (allBroken ? 0 : 6) : 12;
        let detail;
        if (reasons.length === 1 && deadLinkCount === brokenLinkCount) {
            detail = allBroken
                ? `${brokenLinkCount === 1 ? '1 link has a' : `All ${brokenLinkCount} links have`} dead '#' or javascript: ${brokenLinkCount === 1 ? 'destination' : 'destinations'}.`
                : `${brokenLinkCount} of ${linkCount} links have dead '#' or javascript: destinations.`;
        }
        else if (reasons.length === 1 && emptyLinkCount === brokenLinkCount) {
            detail = allBroken
                ? `${brokenLinkCount === 1 ? '1 link has' : `All ${brokenLinkCount} links have`} an empty href.`
                : `${brokenLinkCount} of ${linkCount} links have an empty href.`;
        }
        else if (reasons.length === 1 && malformedLinkCount === brokenLinkCount) {
            detail = allBroken
                ? `${brokenLinkCount === 1 ? '1 link has a' : `All ${brokenLinkCount} links have`} malformed ${brokenLinkCount === 1 ? 'URL' : 'URLs'}.`
                : `${brokenLinkCount} of ${linkCount} links have malformed URLs.`;
        }
        else {
            detail = `${brokenLinkCount} of ${linkCount} links have broken destinations (${reasons.join(', ')}).`;
        }
        linksCheck = {
            id: 'links-destinations',
            category: 'links',
            title: 'Links & Destinations',
            status: isFail ? 'fail' : 'warn',
            impact: 'high',
            detail,
        };
    }
    const imageCount = images.length;
    const videoCount = videos.length + videoIframes.length;
    let brokenImageCount = 0;
    let missingAltCount = 0;
    let lazyImageCount = 0;
    for (const img of images) {
        if (isBrokenImgSrc(getAttr(img, 'src')))
            brokenImageCount++;
        const alt = getAttr(img, 'alt');
        const role = getAttr(img, 'role')?.toLowerCase();
        const decorative = role === 'presentation' || role === 'none' || getAttr(img, 'aria-hidden')?.toLowerCase() === 'true';
        if (!decorative && (alt === undefined || alt.trim() === '')) {
            missingAltCount++;
        }
        if (getAttr(img, 'loading')?.toLowerCase() === 'lazy') {
            lazyImageCount++;
        }
    }
    const missingLazy = imageCount >= 4 && lazyImageCount === 0;
    let brokenVideoCount = 0;
    let unsafeAutoplayVideoCount = 0;
    for (const video of videos) {
        if (!hasValidVideoSource(video)) {
            brokenVideoCount++;
        }
        const hasAutoplay = getAttr(video, 'autoplay') !== undefined;
        if (hasAutoplay) {
            const hasMuted = getAttr(video, 'muted') !== undefined;
            const hasPlaysInline = getAttr(video, 'playsinline') !== undefined || getAttr(video, 'webkit-playsinline') !== undefined;
            if (!hasMuted || !hasPlaysInline) {
                unsafeAutoplayVideoCount++;
            }
        }
    }
    let nonResponsiveIframeCount = 0;
    for (const iframe of videoIframes) {
        if (isNonResponsiveVideoIframe(iframe)) {
            nonResponsiveIframeCount++;
        }
    }
    let mediaScore = 15;
    let mediaCheck;
    if (brokenImageCount > 0) {
        mediaScore = brokenImageCount === imageCount ? 0 : 3;
        mediaCheck = {
            id: 'images-media-integrity',
            category: 'media',
            title: 'Images & Media Integrity',
            status: 'fail',
            impact: 'high',
            detail: `${brokenImageCount} of ${imageCount} ${imageCount === 1 ? 'image has' : 'images have'} an empty, broken, or placeholder src.`,
        };
    }
    else if (missingAltCount > 0 ||
        brokenVideoCount > 0 ||
        unsafeAutoplayVideoCount > 0 ||
        nonResponsiveIframeCount > 0) {
        const notes = [];
        if (missingAltCount > 0) {
            notes.push(`${missingAltCount} of ${imageCount} ${imageCount === 1 ? 'image is' : 'images are'} missing an alt attribute`);
        }
        if (brokenVideoCount > 0) {
            notes.push(`${brokenVideoCount} <video> ${brokenVideoCount === 1 ? 'element has' : 'elements have'} an empty or invalid src`);
        }
        if (unsafeAutoplayVideoCount > 0) {
            notes.push(`${unsafeAutoplayVideoCount} autoplay <video> ${unsafeAutoplayVideoCount === 1 ? 'element is' : 'elements are'} missing muted or playsinline (breaks mobile Safari)`);
        }
        if (nonResponsiveIframeCount > 0) {
            notes.push(`${nonResponsiveIframeCount} video <iframe> ${nonResponsiveIframeCount === 1 ? 'embed has' : 'embeds have'} a fixed width > 500px without responsive styling`);
        }
        mediaScore = notes.length >= 2 ? 8 : 11;
        mediaCheck = {
            id: 'images-media-integrity',
            category: 'media',
            title: 'Images & Media Integrity',
            status: 'warn',
            impact: 'medium',
            detail: `${notes.join(' and ')}.`,
        };
    }
    else {
        const lazyNote = imageCount >= 4
            ? missingLazy
                ? ' (tip: add loading="lazy" to below-the-fold images)'
                : ' with loading="lazy"'
            : '';
        mediaScore = 15;
        mediaCheck = {
            id: 'images-media-integrity',
            category: 'media',
            title: 'Images & Media Integrity',
            status: 'pass',
            impact: 'medium',
            detail: imageCount === 0 && videoCount === 0
                ? 'No broken images detected (0 <img> elements on page).'
                : imageCount === 0
                    ? `All ${videoCount} video ${videoCount === 1 ? 'embed is' : 'embeds are'} valid and mobile-responsive.`
                    : videoCount > 0
                        ? `All ${imageCount} ${imageCount === 1 ? 'image' : 'images'} and ${videoCount} video ${videoCount === 1 ? 'embed' : 'embeds'} are valid and mobile-responsive${lazyNote}.`
                        : `All ${imageCount} ${imageCount === 1 ? 'image has' : 'images have'} valid src and alt attributes${lazyNote}.`,
        };
    }
    const mediaOverlapRiskCount = negativeMediaMarginCount + absoluteContentImgCount + unclippedFixedHeightMediaCount;
    const overlapRiskKinds = (negativeMediaMarginCount > 0 ? 1 : 0) +
        (absoluteContentImgCount > 0 ? 1 : 0) +
        (unclippedFixedHeightMediaCount > 0 ? 1 : 0);
    let mediaOverlapScore = 10;
    let mediaOverlapCheck;
    if (mediaOverlapRiskCount === 0) {
        mediaOverlapScore = 10;
        mediaOverlapCheck = {
            id: 'media-text-overlap',
            category: 'media',
            title: 'Media & Text Spacing',
            status: 'pass',
            impact: 'medium',
            detail: 'Zero image-over-text overlap traps detected (no negative media margins, uncontained absolute images, or unclipped fixed-height media frames).',
        };
    }
    else {
        const overlapNotes = [];
        if (negativeMediaMarginCount > 0) {
            overlapNotes.push(`${negativeMediaMarginCount} media ${negativeMediaMarginCount === 1 ? 'element or rule uses' : 'elements/rules use'} a negative vertical margin that can pull images onto nearby text`);
        }
        if (absoluteContentImgCount > 0) {
            overlapNotes.push(`${absoluteContentImgCount} content ${absoluteContentImgCount === 1 ? 'image uses' : 'images use'} position: absolute inside a non-hero text container`);
        }
        if (unclippedFixedHeightMediaCount > 0) {
            overlapNotes.push(`${unclippedFixedHeightMediaCount} fixed-height media ${unclippedFixedHeightMediaCount === 1 ? 'container lacks' : 'containers lack'} overflow: hidden and can bleed onto text below`);
        }
        const isFail = overlapRiskKinds >= 2 || mediaOverlapRiskCount >= 3;
        mediaOverlapScore = mediaOverlapRiskCount >= 4 ? 0 : isFail ? 2 : 5;
        mediaOverlapCheck = {
            id: 'media-text-overlap',
            category: 'media',
            title: 'Media & Text Spacing',
            status: isFail ? 'fail' : 'warn',
            impact: isFail ? 'high' : 'medium',
            detail: `${overlapNotes.join('; ')}.`,
        };
    }
    let mobileScore = 15;
    let mobileCheck;
    if (!hasViewport && overflowTrapCount > 0) {
        mobileScore = 0;
        mobileCheck = {
            id: 'mobile-viewport-overflow',
            category: 'mobile',
            title: 'Mobile Viewport & Overflow',
            status: 'fail',
            impact: 'high',
            detail: `Missing <meta name="viewport" content="width=device-width"> and found ${overflowTrapCount} fixed-width (≥ 900px) rule(s) without max-width.`,
        };
    }
    else if (!hasViewport) {
        mobileScore = 3;
        mobileCheck = {
            id: 'mobile-viewport-overflow',
            category: 'mobile',
            title: 'Mobile Viewport & Overflow',
            status: 'fail',
            impact: 'high',
            detail: 'Missing <meta name="viewport" content="width=device-width, initial-scale=1"> for mobile scaling.',
        };
    }
    else if (overflowTrapCount > 0) {
        mobileScore = 8;
        mobileCheck = {
            id: 'mobile-viewport-overflow',
            category: 'mobile',
            title: 'Mobile Viewport & Overflow',
            status: 'warn',
            impact: 'high',
            detail: `Viewport meta is set, but ${overflowTrapCount} fixed-width (≥ 900px) style rule(s) lack max-width and risk horizontal overflow.`,
        };
    }
    else {
        mobileScore = 15;
        mobileCheck = {
            id: 'mobile-viewport-overflow',
            category: 'mobile',
            title: 'Mobile Viewport & Overflow',
            status: 'pass',
            impact: 'high',
            detail: 'Mobile viewport meta is configured with zero fixed-width horizontal overflow traps.',
        };
    }
    const veryHeavyHtml = htmlKb > 1200;
    const mediumHeavyHtml = !veryHeavyHtml && htmlKb > 350;
    const hasBlockingScripts = blockingHeadScripts > 0;
    const hasOversizedInlineFonts = inlineFontKb > 250;
    let speedDeductions = 0;
    if (veryHeavyHtml)
        speedDeductions += 14;
    else if (mediumHeavyHtml)
        speedDeductions += 6;
    if (hasBlockingScripts)
        speedDeductions += 7;
    if (hasOversizedInlineFonts)
        speedDeductions += 7;
    const speedScore = Math.max(0, 20 - speedDeductions);
    let speedCheck;
    if (speedDeductions === 0) {
        speedCheck = {
            id: 'page-weight-speed',
            category: 'speed',
            title: 'Page Weight & Load Speed',
            status: 'pass',
            impact: 'medium',
            detail: `Clean ${htmlKb} KB HTML payload with zero render-blocking <head> scripts.`,
        };
    }
    else {
        const speedNotes = [];
        if (veryHeavyHtml) {
            speedNotes.push(`HTML payload is ${htmlKb} KB (> 1,200 KB)`);
        }
        else if (mediumHeavyHtml) {
            speedNotes.push(`HTML payload is ${htmlKb} KB (> 350 KB)`);
        }
        if (hasBlockingScripts) {
            speedNotes.push(`${blockingHeadScripts} render-blocking external <script> ${blockingHeadScripts === 1 ? 'tag' : 'tags'} in <head> without defer/async`);
        }
        if (hasOversizedInlineFonts) {
            speedNotes.push(`${inlineFontKb} KB of inline base64 @font-face data (> 250 KB)`);
        }
        const isFail = veryHeavyHtml || speedScore <= 6;
        const htmlSuffix = !veryHeavyHtml && !mediumHeavyHtml ? ` (HTML: ${htmlKb} KB)` : '';
        speedCheck = {
            id: 'page-weight-speed',
            category: 'speed',
            title: 'Page Weight & Load Speed',
            status: isFail ? 'fail' : 'warn',
            impact: isFail ? 'high' : 'medium',
            detail: `${speedNotes.join('; ')}${htmlSuffix}.`,
        };
    }
    const h1Text = firstVisibleH1 ? visibleTextOf(firstVisibleH1) : '';
    const hasH1 = Boolean(firstVisibleH1 && h1Text.length > 0);
    const lowVisibleText = visibleTextLength < 80;
    const hasVisibilityTrap = visibilityTrapCount > 0;
    let renderDeductions = 0;
    if (hasVisibilityTrap)
        renderDeductions += 6;
    if (hasMetaRefresh)
        renderDeductions += 6;
    if (lowVisibleText)
        renderDeductions += 4;
    if (!hasH1)
        renderDeductions += 3;
    const renderScore = Math.max(0, 10 - renderDeductions);
    let renderCheck;
    if (renderDeductions === 0) {
        renderCheck = {
            id: 'render-visibility-safety',
            category: 'render',
            title: 'Render & Visibility Safety',
            status: 'pass',
            impact: 'medium',
            detail: `Page renders visibly with a structural <h1> and ${visibleTextLength} chars of readable text.`,
        };
    }
    else {
        const renderNotes = [];
        if (hasVisibilityTrap) {
            renderNotes.push(`${visibilityTrapCount} visibility trap ${visibilityTrapCount === 1 ? 'rule' : 'rules'} (visibility: hidden or opacity: 0 on body/main/hero)`);
        }
        if (hasMetaRefresh) {
            renderNotes.push('found <meta http-equiv="refresh"> redirect tag');
        }
        if (lowVisibleText) {
            renderNotes.push(`only ${visibleTextLength} chars of readable body text (minimum 80)`);
        }
        if (!hasH1) {
            renderNotes.push('missing structural <h1> element');
        }
        const isFail = hasVisibilityTrap || hasMetaRefresh || visibleTextLength === 0 || (lowVisibleText && !hasH1);
        renderCheck = {
            id: 'render-visibility-safety',
            category: 'render',
            title: 'Render & Visibility Safety',
            status: isFail ? 'fail' : 'warn',
            impact: isFail ? 'high' : 'medium',
            detail: `${renderNotes.join('; ')}.`,
        };
    }
    const hasTitle = titleText.length > 0;
    const hygieneText = `${titleText} ${bodyVisibleText}`;
    const foundTokens = PLACEHOLDER_TOKEN_CHECKS.filter(t => t.pattern.test(hygieneText)).map(t => t.label);
    let hygieneScore = 10;
    let hygieneCheck;
    if (foundTokens.length > 0 && !hasTitle) {
        hygieneScore = 0;
        hygieneCheck = {
            id: 'launch-hygiene',
            category: 'hygiene',
            title: 'Launch Hygiene',
            status: 'fail',
            impact: 'high',
            detail: `Missing <title> tag and found unfinished placeholder token(s): ${foundTokens.join(', ')}.`,
        };
    }
    else if (foundTokens.length > 0) {
        hygieneScore = 2;
        hygieneCheck = {
            id: 'launch-hygiene',
            category: 'hygiene',
            title: 'Launch Hygiene',
            status: 'fail',
            impact: 'high',
            detail: `Found unfinished placeholder token(s): ${foundTokens.join(', ')}.`,
        };
    }
    else if (!hasTitle) {
        hygieneScore = 6;
        hygieneCheck = {
            id: 'launch-hygiene',
            category: 'hygiene',
            title: 'Launch Hygiene',
            status: 'warn',
            impact: 'low',
            detail: 'Missing <title> tag in <head>.',
        };
    }
    else {
        hygieneScore = 10;
        hygieneCheck = {
            id: 'launch-hygiene',
            category: 'hygiene',
            title: 'Launch Hygiene',
            status: 'pass',
            impact: 'low',
            detail: '<title> is set with zero unfinished placeholder tokens.',
        };
    }
    const checks = [
        linksCheck,
        mediaCheck,
        mediaOverlapCheck,
        mobileCheck,
        speedCheck,
        renderCheck,
        hygieneCheck,
    ];
    const score = Math.max(0, Math.min(100, Math.round(linksScore + mediaScore + mediaOverlapScore + mobileScore + speedScore + renderScore + hygieneScore)));
    const grade = computeGrade(score);
    const issues = checks.filter(c => c.status !== 'pass');
    const prioritized = [...issues].sort((a, b) => (a.status === 'fail' ? 0 : 1) - (b.status === 'fail' ? 0 : 1));
    const summaryLabelFor = (check) => check.id === 'media-text-overlap' ? 'image/text overlap' : SUMMARY_LABELS[check.category];
    let summary;
    if (issues.length === 0) {
        summary = 'All technical, speed, and rendering checks passed.';
    }
    else if (issues.length === 1) {
        summary = `1 technical issue found — fix ${summaryLabelFor(prioritized[0])} before launch.`;
    }
    else if (issues.length === 2) {
        summary = `2 technical issues found — fix ${summaryLabelFor(prioritized[0])} and ${summaryLabelFor(prioritized[1])} before launch.`;
    }
    else {
        const rest = issues.length - 2;
        summary = `${issues.length} technical issues found — fix ${summaryLabelFor(prioritized[0])}, ${summaryLabelFor(prioritized[1])}, and ${rest} more before launch.`;
    }
    return {
        score,
        grade,
        summary,
        metrics: {
            htmlKb,
            imageCount,
            brokenImageCount,
            videoCount,
            mediaOverlapRiskCount,
            linkCount,
            brokenLinkCount,
            ctaCount,
            hasViewport,
            blockingHeadScripts,
            inlineFontKb,
        },
        checks,
    };
}
function stemToken(token) {
    if (token.length <= 3)
        return token;
    if (token.endsWith('ies') && token.length > 4)
        return `${token.slice(0, -3)}y`;
    if (token.endsWith('ing') && token.length > 5)
        return token.slice(0, -3);
    if (token.endsWith('ed') && token.length > 4)
        return token.slice(0, -2);
    if (token.endsWith('es') && token.length > 4 && /(?:ch|sh|x|z|s)es$/.test(token))
        return token.slice(0, -2);
    if (token.endsWith('s') && !token.endsWith('ss') && token.length > 3)
        return token.slice(0, -1);
    return token;
}
function extractMeaningfulTerms(text) {
    const cleaned = text
        .toLowerCase()
        .replace(/['’]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    if (!cleaned)
        return { terms: [], bigrams: [] };
    const words = cleaned.split(/\s+/).filter(Boolean);
    const terms = [];
    const seenStems = new Set();
    const keptForBigrams = [];
    for (let i = 0; i < words.length; i++) {
        const w = words[i];
        const next = words[i + 1];
        if (/^\d{1,2}$/.test(w) && next && /^(?:am|pm|hr|hrs|min|mins|sec|secs|day|days|oz|mg)$/i.test(next)) {
            const phrase = `${w} ${next}`;
            if (!seenStems.has(phrase)) {
                seenStems.add(phrase);
                terms.push({ raw: phrase, stem: phrase });
            }
            keptForBigrams.push(phrase);
            i++;
            continue;
        }
        if (w.length < 3 && !/^\d+$/.test(w))
            continue;
        if (STOP_WORDS.has(w))
            continue;
        const stem = stemToken(w);
        keptForBigrams.push(stem);
        if (!seenStems.has(stem)) {
            seenStems.add(stem);
            terms.push({ raw: w, stem });
        }
    }
    const bigrams = [];
    const seenBigrams = new Set();
    for (let i = 0; i < keptForBigrams.length - 1; i++) {
        const bg = `${keptForBigrams[i]} ${keptForBigrams[i + 1]}`;
        if (!seenBigrams.has(bg)) {
            seenBigrams.add(bg);
            bigrams.push(bg);
        }
    }
    return { terms, bigrams };
}
function buildStemCorpus(text) {
    const normalized = text
        .toLowerCase()
        .replace(/['’]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    const stems = new Set();
    const seq = [];
    if (normalized) {
        const words = normalized.split(/\s+/).filter(Boolean);
        for (let i = 0; i < words.length; i++) {
            const w = words[i];
            const next = words[i + 1];
            stems.add(w);
            const s = stemToken(w);
            stems.add(s);
            if (/^\d{1,2}$/.test(w) && next && /^(?:am|pm|hr|hrs|min|mins|sec|secs|day|days|oz|mg)$/i.test(next)) {
                const phrase = `${w} ${next}`;
                stems.add(phrase);
                seq.push(phrase);
            }
            else if (!STOP_WORDS.has(w) && (w.length >= 3 || /^\d+$/.test(w))) {
                seq.push(s);
            }
        }
    }
    return { normalized, stems, stemmedSequence: ` ${seq.join(' ')} ` };
}
function scoreZoneMatch(extracted, corpusText, maxPoints, denominatorCap) {
    const matchedRaws = new Set();
    if (!extracted.terms.length || !corpusText.trim()) {
        return { points: 0, matched: false, matchedRaws };
    }
    const corpus = buildStemCorpus(corpusText);
    let termHits = 0;
    for (const term of extracted.terms) {
        const hit = corpus.stems.has(term.stem) ||
            corpus.stems.has(term.raw) ||
            (term.raw.includes(' ') && corpus.normalized.includes(term.raw));
        if (hit) {
            termHits++;
            matchedRaws.add(term.raw);
        }
    }
    let bigramHits = 0;
    for (const bg of extracted.bigrams) {
        if (corpus.stemmedSequence.includes(` ${bg} `) || corpus.normalized.includes(bg)) {
            bigramHits++;
        }
    }
    if (termHits === 0) {
        return { points: 0, matched: false, matchedRaws };
    }
    const denom = Math.max(1, Math.min(extracted.terms.length, denominatorCap));
    const coverage = Math.min(1, (termHits + bigramHits * 0.5) / denom);
    const points = Math.min(maxPoints, Math.round(maxPoints * coverage));
    return { points, matched: true, matchedRaws };
}
export function scoreCliAdCongruence(ad, html) {
    const hook = ad?.hook?.trim() ?? '';
    const angle = ad?.angle?.trim() ?? '';
    if (!ad || (!hook && !angle)) {
        return {
            applicable: false,
            score: 0,
            grade: 'D',
            headlineMatch: false,
            openingMatch: false,
            visualMatch: false,
            matchedTerms: [],
            missedTerms: [],
            summary: 'Standalone page (no ad in front provided).',
        };
    }
    const doc = parse(typeof html === 'string' ? html : '');
    const headings = [];
    const paragraphs = [];
    const visualSnippets = [];
    function walk(parent, inBody, hiddenAncestor, depth) {
        if (depth > 256)
            return;
        for (const node of parent.childNodes) {
            if (!tree.isElementNode(node))
                continue;
            const tag = node.tagName;
            if (NON_CONTENT_TAGS.has(tag))
                continue;
            const nextInBody = inBody || tag === 'body';
            const nodeHidden = hiddenAncestor || isHidden(node);
            if (nodeHidden)
                continue;
            if (nextInBody) {
                if ((tag === 'h1' || tag === 'h2') && headings.length < 3) {
                    const text = visibleTextOf(node);
                    if (text)
                        headings.push(text);
                }
                else if (tag === 'p' && paragraphs.length < 4) {
                    const text = visibleTextOf(node);
                    if (text.length >= 12)
                        paragraphs.push(text);
                }
                else if (tag === 'img' && visualSnippets.length < 8) {
                    const alt = getAttr(node, 'alt')?.trim();
                    const brief = getAttr(node, 'data-image-brief')?.trim();
                    const title = getAttr(node, 'title')?.trim();
                    const label = getAttr(node, 'aria-label')?.trim();
                    const combined = [alt, brief, title, label].filter(Boolean).join(' ');
                    if (combined)
                        visualSnippets.push(combined);
                }
                else if (tag === 'figcaption' && visualSnippets.length < 8) {
                    const text = visibleTextOf(node);
                    if (text)
                        visualSnippets.push(text);
                }
                else {
                    const brief = getAttr(node, 'data-image-brief')?.trim();
                    if (brief && visualSnippets.length < 8) {
                        visualSnippets.push(brief);
                    }
                }
            }
            walk(node, nextInBody, nodeHidden, depth + 1);
        }
    }
    walk(doc, false, false, 0);
    const headlineText = headings.slice(0, 2).join(' ');
    const openingText = paragraphs.slice(0, 3).join(' ');
    const visualText = visualSnippets.join(' ');
    const hookExtracted = extractMeaningfulTerms(hook || angle);
    const angleExtracted = extractMeaningfulTerms(angle || hook);
    const combinedExtracted = extractMeaningfulTerms([hook, angle].filter(Boolean).join(' '));
    const headlineZone = scoreZoneMatch(hookExtracted, headlineText, 40, 4);
    const openingZone = scoreZoneMatch(combinedExtracted, openingText, 35, 4);
    const visualZone = scoreZoneMatch(angleExtracted, visualText, 25, 3);
    const score = Math.max(0, Math.min(100, headlineZone.points + openingZone.points + visualZone.points));
    const grade = computeGrade(score);
    const matchedSet = new Set([
        ...headlineZone.matchedRaws,
        ...openingZone.matchedRaws,
        ...visualZone.matchedRaws,
    ]);
    const matchedTerms = combinedExtracted.terms.filter(t => matchedSet.has(t.raw)).map(t => t.raw);
    const missedTerms = combinedExtracted.terms.filter(t => !matchedSet.has(t.raw)).map(t => t.raw);
    const missingZones = [];
    if (!headlineZone.matched)
        missingZones.push('hero headline');
    if (!openingZone.matched)
        missingZones.push('opening lead');
    if (!visualZone.matched)
        missingZones.push('hero visual');
    let summary;
    if (score >= 85 && missingZones.length === 0) {
        summary = 'Strong ad-to-page congruence — hero headline, opening lead, and hero visual directly continue the ad.';
    }
    else if (missingZones.length === 0) {
        summary = `Solid ad-to-page congruence (${score}/100) across headline, opening lead, and hero visual.`;
    }
    else if (score >= 50) {
        summary = `Partial ad-to-page congruence — strengthen alignment in ${missingZones.join(' and ')}.`;
    }
    else {
        summary = `Weak ad-to-page congruence — missing alignment in ${missingZones.join(', ')}.`;
    }
    return {
        applicable: true,
        score,
        grade,
        headlineMatch: headlineZone.matched,
        openingMatch: openingZone.matched,
        visualMatch: visualZone.matched,
        matchedTerms,
        missedTerms,
        summary,
    };
}
export function formatCroAuditReport(pageId, versionId, report, adCongruence, adInFront) {
    const m = report.metrics;
    const imgWord = m.imageCount === 1 ? 'image' : 'images';
    const linkCount = m.linkCount ?? m.ctaCount ?? 0;
    const brokenLinkCount = m.brokenLinkCount ?? 0;
    const linkWord = linkCount === 1 ? 'link' : 'links';
    const metricParts = [
        `${m.htmlKb} KB`,
        `${m.imageCount} ${imgWord}`,
        ...(m.videoCount && m.videoCount > 0 ? [`${m.videoCount} ${m.videoCount === 1 ? 'video' : 'videos'}`] : []),
        `${linkCount} ${linkWord}`,
    ];
    if (m.brokenImageCount > 0) {
        metricParts.push(`${m.brokenImageCount} broken ${m.brokenImageCount === 1 ? 'image' : 'images'}`);
    }
    if (brokenLinkCount > 0) {
        metricParts.push(`${brokenLinkCount} broken ${brokenLinkCount === 1 ? 'link' : 'links'}`);
    }
    const lines = [
        `Page Check — ${sanitizeTerminal(pageId)} (${sanitizeTerminal(versionId)})`,
        `Score: ${report.score}/100 (Grade ${sanitizeTerminal(String(report.grade))})`,
        `Metrics: ${metricParts.join(' · ')}`,
    ];
    if (report.summary?.trim()) {
        lines.push(`Summary: ${sanitizeTerminal(report.summary.trim())}`);
    }
    lines.push('');
    lines.push('Checks:');
    let failCount = 0;
    let warnCount = 0;
    for (const check of report.checks) {
        const icon = STATUS_ICONS[check.status] ?? '•';
        lines.push(`  ${icon} [${sanitizeTerminal(check.category)}] ${sanitizeTerminal(check.title)} — ${sanitizeTerminal(check.detail)}`);
        if (check.status === 'fail')
            failCount++;
        else if (check.status === 'warn')
            warnCount++;
    }
    const issueCount = failCount + warnCount;
    if (issueCount > 0) {
        const breakdown = [];
        if (failCount > 0)
            breakdown.push(`${failCount} failed`);
        if (warnCount > 0)
            breakdown.push(`${warnCount} ${warnCount === 1 ? 'warning' : 'warnings'}`);
        const issueWord = issueCount === 1 ? 'issue' : 'issues';
        lines.push('');
        lines.push(`Issues found: ${issueCount} technical ${issueWord} (${breakdown.join(', ')}).`);
    }
    if (adCongruence?.applicable) {
        lines.push('');
        lines.push(`Ad-to-Page Congruence: ${adCongruence.score}/100 (Grade ${adCongruence.grade})`);
        if (adInFront) {
            lines.push(`  Ad: ${formatCliAdInFrontSummary(adInFront)}`);
        }
        lines.push(`  ${adCongruence.headlineMatch ? '✓' : '✗'} Headline match — ${adCongruence.headlineMatch
            ? 'Hero <h1>/<h2> directly echoes the ad hook.'
            : 'Hero <h1>/<h2> does not echo the ad hook terms.'}`);
        lines.push(`  ${adCongruence.openingMatch ? '✓' : '✗'} Opening match — ${adCongruence.openingMatch
            ? 'Opening lead paragraphs reinforce the ad promise.'
            : 'Opening lead paragraphs miss the ad hook/angle terms.'}`);
        lines.push(`  ${adCongruence.visualMatch ? '✓' : '✗'} Visual match — ${adCongruence.visualMatch
            ? 'Hero image alt/caption aligns with the ad visual cue.'
            : 'Hero image alt/caption does not match the ad visual cue.'}`);
        if (adCongruence.matchedTerms.length > 0) {
            lines.push(`  Matched terms: ${sanitizeTerminal(adCongruence.matchedTerms.join(', '))}`);
        }
        if (adCongruence.missedTerms.length > 0) {
            lines.push(`  Missed terms: ${sanitizeTerminal(adCongruence.missedTerms.join(', '))}`);
        }
        if (adCongruence.summary.trim()) {
            lines.push(`  Summary: ${sanitizeTerminal(adCongruence.summary.trim())}`);
        }
    }
    return lines.join('\n');
}
export async function auditCommand(pageId, flags) {
    const filePath = flagString(flags, 'file');
    if (!filePath || (pageId && !pageId.startsWith('-'))) {
        throw new Error(`Check a local HTML file with --file. To check a saved page, download it first: exodus landers download PAGE.\n\nUsage:\n${auditHelp}`);
    }
    const adInFront = parseCliAdInFrontFlags(flags);
    const html = await readLocalText(filePath, 10 * 1024 * 1024);
    const report = auditLocalHtml(html);
    const adCongruence = adInFront ? scoreCliAdCongruence(adInFront, html) : undefined;
    if (flags.json === true) {
        return JSON.stringify({
            source: 'file',
            file: filePath,
            ...report,
            ...(adInFront && adCongruence ? { adInFront, adCongruence } : {}),
        });
    }
    return formatCroAuditReport(filePath, 'local file', report, adCongruence, adInFront);
}
