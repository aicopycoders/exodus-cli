const FONT_ASSET_EXT_RE = /\.(?:woff2?|ttf|otf|eot)$/i;
const FONT_ASSET_MIME_RE = /^(?:font\/|application\/(?:font-woff|vnd\.ms-fontobject))/i;
const IMAGE_ASSET_EXT_RE = /\.(?:webp|png|jpe?g|gif|avif|svg|ico|bmp)$/i;
const IMAGE_ASSET_MIME_RE = /^image\//i;
const AD_POLICY_RED_FLAGS = [
    ['Hard medical / disease cure claim', /\b(?:cures?|heals?|reverses?|eradicates?|treats?|prevents?)\s+(?:your\s+|the\s+|all\s+)?(?:cancer|diabetes|depression|anxiety|arthritis|eczema|psoriasis|asthma|hypertension|alzheimer'?s|disease|infection|inflammation|acne|insomnia)\b|\bfda[- ]approved\b/i],
    ['Meta personal-attribute callout', /\b(?:are you|do you suffer from|tired of being|struggling with your)\s+(?:overweight|obese|depressed|anxious|diabetic|bald|broke|in debt|suffering from)\b/i],
    ['Unrealistic overnight / miracle / guaranteed outcome claim', /\b(?:miracle\s+(?:cure|formula|pill|results?)|100%\s+guaranteed\s+(?:results?|weight\s+loss|income|cure)|lose\s+\d+\s*(?:lbs?|pounds?|kg)\s+(?:in\s+\d+\s+days?|overnight|instantly)|guaranteed\s+(?:income|profit|rich)|get\s+rich\s+quick)\b/i],
];
function stripNonVisibleHtml(html) {
    return html
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
        .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
        .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ');
}
function visibleTextFromHtml(html) {
    return stripNonVisibleHtml(html)
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/\s+/g, ' ')
        .trim();
}
function extractAttr(tagHtml, attr) {
    const re = new RegExp(`\\b${attr}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
    const match = re.exec(tagHtml);
    return match ? (match[1] ?? match[2] ?? match[3] ?? '').trim() : undefined;
}
function extractMetaContent(html, keyAttr, keyValue) {
    for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
        const k = extractAttr(tag, keyAttr);
        if (k && k.toLowerCase() === keyValue.toLowerCase())
            return extractAttr(tag, 'content');
    }
    return undefined;
}
function isPublicHttpsAddressLocal(raw) {
    let url;
    try {
        url = new URL(raw.trim());
    }
    catch {
        return false;
    }
    if (url.protocol !== 'https:' || url.username || url.password)
        return false;
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (!host || !host.includes('.') || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.invalid'))
        return false;
    if (/^(?:127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(host) || host === '::1')
        return false;
    return true;
}
function normalizeCssFontFamily(raw) {
    return raw.trim().replace(/^["']+|["']+$/g, '').replace(/\s+/g, ' ').toLowerCase();
}
function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function extractSrcsetUrls(srcset) {
    const urls = [];
    for (const [, ref] of srcset.matchAll(/(?:^|,)\s*(data:[^,\s]+,\S*[^,\s]|[^,\s]+)(?:\s+[^,]*)?/gi)) {
        if (ref?.trim())
            urls.push(ref.trim());
    }
    return urls;
}
function resolveRelativeAssetPath(baseFilePath, ref) {
    const cleaned = ref.trim().replace(/^["']|["']$/g, '').split(/[?#]/, 1)[0]?.trim() ?? '';
    if (!cleaned || /^(?:https?:|data:|blob:|mailto:|tel:|\/\/)/i.test(cleaned))
        return null;
    const isRootRel = cleaned.startsWith('/');
    const baseParts = isRootRel ? [] : baseFilePath.replace(/^\/+/, '').split('/').slice(0, -1);
    const out = [...baseParts];
    for (const rawSeg of cleaned.replace(/^\/+/, '').split('/')) {
        let seg = rawSeg;
        try {
            seg = decodeURIComponent(rawSeg);
        }
        catch { }
        if (!seg || seg === '.')
            continue;
        if (seg === '..') {
            if (out.length > 0)
                out.pop();
        }
        else
            out.push(seg.normalize('NFC'));
    }
    return out.join('/') || null;
}
export function computeEffectivePageBytesLocal({ html, entryPath = 'index.html', htmlSize, assets, cssByPath, }) {
    const baseHtmlBytes = typeof htmlSize === 'number' && Number.isFinite(htmlSize)
        ? Math.max(0, Math.round(htmlSize))
        : new TextEncoder().encode(html || '').byteLength;
    if (!assets.length)
        return baseHtmlBytes;
    const fontFileToFamilies = new Map();
    const nonFontFaceCssChunks = [];
    const eagerImagePaths = new Set();
    const lazyImagePaths = new Set();
    const recordEagerUrl = (basePath, rawRef) => {
        if (!rawRef)
            return;
        const resolved = resolveRelativeAssetPath(basePath, rawRef);
        if (resolved)
            eagerImagePaths.add(resolved);
    };
    const ingestCss = (basePath, rawCss) => {
        const noComments = rawCss.replace(/\/\*[\s\S]*?\*\//g, ' ');
        const stripped = noComments.replace(/@font-face\s*\{([^}]*)\}/gi, (_whole, block) => {
            const famMatch = /font-family\s*:\s*([^;]+)/i.exec(block);
            const family = famMatch ? normalizeCssFontFamily(famMatch[1]) : '';
            if (family) {
                for (const urlMatch of block.matchAll(/url\(\s*([^)]+)\s*\)/gi)) {
                    const resolved = resolveRelativeAssetPath(basePath, urlMatch[1]);
                    if (!resolved)
                        continue;
                    let set = fontFileToFamilies.get(resolved);
                    if (!set) {
                        set = new Set();
                        fontFileToFamilies.set(resolved, set);
                    }
                    set.add(family);
                }
            }
            return ' ';
        });
        for (const urlMatch of stripped.matchAll(/url\(\s*([^)]+)\s*\)/gi))
            recordEagerUrl(basePath, urlMatch[1]);
        nonFontFaceCssChunks.push(stripped);
    };
    for (const m of (html || '').matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi))
        ingestCss(entryPath, m[1] ?? '');
    if (cssByPath)
        for (const [cssPath, cssText] of cssByPath)
            ingestCss(cssPath.replace(/^\/+/, ''), cssText);
    for (const m of (html || '').matchAll(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
        const decl = m[1] ?? m[2] ?? '';
        for (const u of decl.matchAll(/url\(\s*([^)]+)\s*\)/gi))
            recordEagerUrl(entryPath, u[1]);
        nonFontFaceCssChunks.push(decl);
    }
    const preloadedFontPaths = new Set();
    for (const linkTag of (html || '').match(/<link\b[^>]*>/gi) ?? []) {
        const rel = (extractAttr(linkTag, 'rel') ?? '').toLowerCase();
        const asAttr = (extractAttr(linkTag, 'as') ?? '').toLowerCase();
        if (!/\bpreload\b/.test(rel))
            continue;
        const href = extractAttr(linkTag, 'href');
        if (asAttr === 'font') {
            const resolved = href ? resolveRelativeAssetPath(entryPath, href) : null;
            if (resolved)
                preloadedFontPaths.add(resolved);
        }
        else if (asAttr === 'image') {
            recordEagerUrl(entryPath, href);
            const imageSrcset = extractAttr(linkTag, 'imagesrcset');
            if (imageSrcset)
                for (const ref of extractSrcsetUrls(imageSrcset))
                    recordEagerUrl(entryPath, ref);
        }
    }
    const visibleHtml = stripNonVisibleHtml(html || '');
    for (const v of visibleHtml.match(/<video\b[^>]*>/gi) ?? [])
        recordEagerUrl(entryPath, extractAttr(v, 'poster'));
    for (const pm of visibleHtml.matchAll(/<picture\b[^>]*>([\s\S]*?)<\/picture>/gi)) {
        const inner = pm[1] ?? '';
        const innerImg = /<img\b[^>]*>/i.exec(inner)?.[0] ?? '';
        const targetSet = (extractAttr(innerImg, 'loading') ?? '').toLowerCase() === 'lazy' ? lazyImagePaths : eagerImagePaths;
        for (const st of inner.match(/<source\b[^>]*>/gi) ?? []) {
            const src = extractAttr(st, 'src');
            if (src) {
                const r = resolveRelativeAssetPath(entryPath, src);
                if (r)
                    targetSet.add(r);
            }
            const srcset = extractAttr(st, 'srcset');
            if (srcset)
                for (const ref of extractSrcsetUrls(srcset)) {
                    const r = resolveRelativeAssetPath(entryPath, ref);
                    if (r)
                        targetSet.add(r);
                }
        }
    }
    for (const imgTag of visibleHtml.match(/<img\b[^>]*>/gi) ?? []) {
        const targetSet = (extractAttr(imgTag, 'loading') ?? '').toLowerCase() === 'lazy' ? lazyImagePaths : eagerImagePaths;
        const src = extractAttr(imgTag, 'src');
        if (src) {
            const r = resolveRelativeAssetPath(entryPath, src);
            if (r)
                targetSet.add(r);
        }
        const srcset = extractAttr(imgTag, 'srcset');
        if (srcset)
            for (const ref of extractSrcsetUrls(srcset)) {
                const r = resolveRelativeAssetPath(entryPath, ref);
                if (r)
                    targetSet.add(r);
            }
    }
    const declaredFamilies = new Set();
    for (const families of fontFileToFamilies.values())
        for (const f of families)
            declaredFamilies.add(f);
    const nonFontFaceCss = nonFontFaceCssChunks.join('\n');
    const usedFamilies = new Set();
    if (declaredFamilies.size > 0 && nonFontFaceCss.trim().length > 0) {
        const customProps = new Map();
        for (const pm of nonFontFaceCss.matchAll(/(--[a-z0-9_-]+)\s*:\s*([^;{}]+)/gi)) {
            const name = pm[1].toLowerCase(), val = pm[2].trim();
            const existing = customProps.get(name);
            if (existing)
                existing.push(val);
            else
                customProps.set(name, [val]);
        }
        const familyPatterns = [...declaredFamilies].map(family => ({
            family, re: new RegExp(`(?:^|[\\s,'"/])${escapeRegExp(family)}(?:$|[\\s,'";/])`),
        }));
        const parseVarCalls = (input) => {
            const calls = [];
            let literal = '', i = 0;
            const lower = input.toLowerCase();
            while (i < input.length) {
                const idx = lower.indexOf('var(', i);
                if (idx === -1) {
                    literal += input.slice(i);
                    break;
                }
                literal += input.slice(i, idx);
                let depth = 1, j = idx + 4, commaAt = -1;
                while (j < input.length && depth > 0) {
                    const ch = input[j];
                    if (ch === '(')
                        depth++;
                    else if (ch === ')')
                        depth--;
                    else if (ch === ',' && depth === 1 && commaAt === -1)
                        commaAt = j;
                    j++;
                }
                if (depth !== 0) {
                    literal += input.slice(idx);
                    break;
                }
                const innerEnd = j - 1;
                const namePart = (commaAt === -1 ? input.slice(idx + 4, innerEnd) : input.slice(idx + 4, commaAt)).trim();
                const fallbackPart = commaAt === -1 ? undefined : input.slice(commaAt + 1, innerEnd).trim();
                if (/^--[a-z0-9_-]+$/i.test(namePart))
                    calls.push({ name: namePart.toLowerCase(), ...(fallbackPart ? { fallback: fallbackPart } : {}) });
                literal += ' ';
                i = j;
            }
            return { literalText: literal, calls };
        };
        const collectFamilies = (rawValue, visited) => {
            if (usedFamilies.size >= declaredFamilies.size || !rawValue.trim())
                return;
            const { literalText, calls } = parseVarCalls(rawValue);
            const norm = literalText.toLowerCase().replace(/\s+/g, ' ');
            if (norm.trim())
                for (const { family, re } of familyPatterns)
                    if (!usedFamilies.has(family) && re.test(norm))
                        usedFamilies.add(family);
            for (const call of calls) {
                if (usedFamilies.size >= declaredFamilies.size)
                    return;
                const defs = customProps.get(call.name);
                if (defs?.length) {
                    if (visited.has(call.name))
                        continue;
                    visited.add(call.name);
                    for (const v of defs)
                        collectFamilies(v, visited);
                }
                else if (call.fallback)
                    collectFamilies(call.fallback, visited);
            }
        };
        for (const decl of nonFontFaceCss.matchAll(/(?:font-family|(?<![a-z-])font)\s*:\s*([^;{}]+)/gi)) {
            if (decl[1]?.trim())
                collectFamilies(decl[1], new Set());
        }
    }
    let total = baseHtmlBytes;
    for (const asset of assets) {
        const size = Math.max(0, Math.round(asset.size));
        const normalizedPath = asset.path.replace(/^\/+/, '');
        const isFont = FONT_ASSET_EXT_RE.test(normalizedPath) || FONT_ASSET_MIME_RE.test(asset.contentType ?? '');
        if (!isFont) {
            const isImage = IMAGE_ASSET_EXT_RE.test(normalizedPath) || IMAGE_ASSET_MIME_RE.test(asset.contentType ?? '');
            if (isImage && lazyImagePaths.has(normalizedPath) && !eagerImagePaths.has(normalizedPath))
                continue;
            total += size;
            continue;
        }
        if (preloadedFontPaths.has(normalizedPath)) {
            total += size;
            continue;
        }
        const declaredForAsset = fontFileToFamilies.get(normalizedPath);
        if (declaredForAsset) {
            if ([...declaredForAsset].some(f => usedFamilies.has(f)))
                total += size;
            continue;
        }
        const basename = normalizedPath.split('/').pop() ?? '';
        if (basename && ((html || '').includes(basename) || nonFontFaceCss.includes(basename)))
            total += size;
    }
    return total;
}
export function evaluateLocalPreflightScorecard(html, options = {}) {
    const checks = [];
    const rawHtml = html || '';
    const totalBytes = typeof options.totalBytes === 'number' && Number.isFinite(options.totalBytes)
        ? Math.max(0, Math.round(options.totalBytes)) : new TextEncoder().encode(rawHtml).byteLength;
    const visibleHtml = stripNonVisibleHtml(rawHtml);
    const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(visibleHtml);
    const bodyHtml = bodyMatch ? bodyMatch[1] : visibleHtml;
    const plainText = visibleTextFromHtml(rawHtml);
    const policyHits = AD_POLICY_RED_FLAGS.flatMap(([label, pattern]) => {
        const hit = pattern.exec(plainText);
        return hit ? [`${label}: "${hit[0].slice(0, 90)}"`] : [];
    });
    checks.push(policyHits.length > 0
        ? { id: 'policy-ad-claims', category: 'policy', title: `Ad-policy red flag detected (${policyHits.length})`, detail: policyHits.join('; '), severity: 'fail' }
        : { id: 'policy-ad-claims', category: 'policy', title: 'Ad-policy copy screen clean', detail: 'No hard medical cure, personal-attribute, or miracle-claim red flags detected.', severity: 'pass' });
    const hasLegalLinks = /\b(?:privacy(?:\s+policy)?|terms(?:\s+of\s+(?:use|service))?|disclaimer|advertisement|sponsored)\b/i.test(plainText);
    checks.push({ id: 'policy-compliance-footer', category: 'policy', title: hasLegalLinks ? 'Compliance & legal disclosures present' : 'Missing compliance footer links', detail: hasLegalLinks ? 'Found privacy, terms, or advertising disclosure copy.' : 'Paid ad networks expect Privacy Policy, Terms, and an advertising/results disclaimer in the footer.', severity: hasLegalLinks ? 'pass' : 'warn' });
    const h1Match = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(bodyHtml);
    const h1Text = h1Match ? h1Match[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '';
    checks.push(!h1Text
        ? { id: 'conversion-hero-headline', category: 'conversion', title: 'Missing primary H1 headline', detail: 'No <h1> headline found.', severity: 'warn' }
        : h1Text.length > 165
            ? { id: 'conversion-hero-headline', category: 'conversion', title: 'Hero headline is long for mobile fold', detail: `Headline is ${h1Text.length} characters.`, severity: 'warn' }
            : { id: 'conversion-hero-headline', category: 'conversion', title: 'Hero headline ready for mobile fold', detail: `Clear H1 detected (${h1Text.length} chars).`, severity: 'pass' });
    const ctaPattern = /<a\b[^>]*(?:data-cta|data-route-target\s*=\s*["'](?:endpoint|next)["']|class\s*=\s*["'][^"']*(?:\bcta\b|btn|button|option-action)[^"']*["'])[^>]*>|<button\b[^>]*type\s*=\s*["']?submit["']?[^>]*>|<a\b[^>]*href\s*=\s*["']https:\/\/[^"']+["'][^>]*>/gi;
    const ctaMatches = [...bodyHtml.matchAll(ctaPattern)];
    if (ctaMatches.length === 0) {
        checks.push({ id: 'conversion-fold-cta', category: 'conversion', title: 'No clickable primary CTA detected', detail: 'Could not find a primary CTA button, checkout link, or form submit button on the page.', severity: 'fail' });
    }
    else {
        const firstPos = ctaMatches[0].index ?? 0;
        const early = (bodyHtml.length > 0 ? firstPos / bodyHtml.length : 0) <= 0.45 || firstPos < 3500;
        checks.push({ id: 'conversion-fold-cta', category: 'conversion', title: early ? 'Primary CTA positioned for mobile fold' : 'First CTA sits far down the page', detail: `Found ${ctaMatches.length} CTA element(s).`, severity: early ? 'pass' : 'warn' });
    }
    const viewport = extractMetaContent(rawHtml, 'name', 'viewport') ?? '';
    const hasViewport = /width\s*=\s*device-width/i.test(viewport);
    checks.push({ id: 'mobile-viewport', category: 'mobile', title: hasViewport ? 'Mobile viewport configured' : 'Missing responsive viewport meta tag', detail: hasViewport ? `Viewport set (${viewport}).` : 'Add responsive viewport meta tag.', severity: hasViewport ? 'pass' : 'warn' });
    const imgTags = visibleHtml.match(/<img\b[^>]*>/gi) ?? [];
    const brokenImages = [];
    for (const tag of imgTags) {
        const src = extractAttr(tag, 'src') ?? '';
        if (/\bdata-(?:placeholder|image-pending|image-fallback)\s*=\s*["']?true["']?/i.test(tag) || !src || /(?:placeholder|stand-?in|via\.placeholder\.com|placehold\.co|dummyimage\.com)/i.test(src) || /^\/api\/landers\/assets\//i.test(src)) {
            brokenImages.push(extractAttr(tag, 'alt') || extractAttr(tag, 'data-slot') || src || 'unnamed image');
        }
    }
    checks.push(brokenImages.length > 0
        ? { id: 'mobile-images-ready', category: 'mobile', title: `${brokenImages.length} broken or placeholder image(s)`, detail: brokenImages.slice(0, 3).join(', '), severity: 'fail' }
        : { id: 'mobile-images-ready', category: 'mobile', title: imgTags.length > 0 ? `All ${imgTags.length} image(s) populated` : 'No broken images detected', detail: 'Every image slot references a populated asset.', severity: 'pass' });
    const base64Bytes = (rawHtml.match(/data:image\/[^;]+;base64,[A-Za-z0-9+/=]+/g) ?? []).reduce((s, item) => s + item.length, 0);
    const externalBlockingScripts = (rawHtml.match(/<script\b[^>]*\bsrc\s*=\s*["']https?:\/\/[^"']+["'][^>]*>/gi) ?? []).filter(t => !/\b(?:async|defer)\b/i.test(t)).length;
    const estimatedMobileLcpMs = Math.max(450, 520 + Math.round((totalBytes / 200_000) * 1000) + Math.round((base64Bytes / 450_000) * 500) + externalBlockingScripts * 280);
    const lcpSeverity = estimatedMobileLcpMs <= 2500 ? 'pass' : estimatedMobileLcpMs <= 4000 ? 'warn' : 'fail';
    checks.push({ id: 'mobile-lcp-weight', category: 'mobile', title: lcpSeverity === 'pass' ? `Fast mobile LCP estimate (~${(estimatedMobileLcpMs / 1000).toFixed(1)}s)` : `Heavy page weight (~${(estimatedMobileLcpMs / 1000).toFixed(1)}s est. mobile LCP)`, detail: `First-screen size ${(totalBytes / 1024).toFixed(1)} KB.`, severity: lcpSeverity });
    const ogImage = extractMetaContent(rawHtml, 'property', 'og:image');
    const hasAbsoluteOg = Boolean(ogImage && isPublicHttpsAddressLocal(ogImage));
    checks.push({ id: 'attribution-og-image', category: 'attribution', title: hasAbsoluteOg ? 'Absolute https:// og:image configured' : 'Missing absolute https:// og:image', detail: hasAbsoluteOg ? ogImage.slice(0, 90) : 'Add a public https:// og:image meta tag.', severity: hasAbsoluteOg ? 'pass' : 'warn' });
    const hasHostileNoRef = /<meta\b[^>]*name\s*=\s*["']referrer["'][^>]*content\s*=\s*["']no-referrer["'][^>]*>/i.test(rawHtml);
    const hasAttrRuntime = /data-lander-runtime\s*=\s*["'](?:attribution|quiz-funnel|universal-attribution)["']/i.test(rawHtml) || /fbq\(|ttq\.|gtag\(|googletagmanager\.com/i.test(rawHtml) || Boolean(options.hasTracking);
    checks.push({ id: 'attribution-tracking', category: 'attribution', title: hasHostileNoRef ? 'Referrer header stripped (no-referrer)' : hasAttrRuntime ? 'Brand tracking & UTM attribution active' : 'Connect brand pixels before scaling ads', detail: hasHostileNoRef ? 'no-referrer strips checkout attribution.' : hasAttrRuntime ? 'Tracking or Universal Attribution Runtime detected.' : 'Configure Brand Tracking before scaling.', severity: hasHostileNoRef || !hasAttrRuntime ? 'warn' : 'pass' });
    const invalidLinks = [];
    let validOutbound = 0;
    for (const tag of visibleHtml.match(/<a\b[^>]*>/gi) ?? []) {
        const href = extractAttr(tag, 'href');
        if (href === undefined)
            continue;
        const isCta = /\bdata-cta\b/i.test(tag) || /\bdata-route-target\s*=\s*["']endpoint["']/i.test(tag) || /\bclass\s*=\s*["'][^"']*(?:\bcta\b|option-action)[^"']*["']/i.test(tag);
        if (!href || href === '#') {
            if (isCta)
                invalidLinks.push("(empty or '#' CTA href)");
            continue;
        }
        if (/^(?:#|mailto:|tel:)/i.test(href))
            continue;
        if (/^https?:\/\//i.test(href)) {
            if (isPublicHttpsAddressLocal(href))
                validOutbound++;
            else
                invalidLinks.push(href.slice(0, 80));
        }
        else if (isCta && !/^\.\/[a-z0-9._-]+(?:#[a-z0-9_-]+)?$/i.test(href) && !/^\/[a-z0-9/_-]+$/i.test(href))
            invalidLinks.push(href.slice(0, 80));
    }
    if (options.offerUrl && !isPublicHttpsAddressLocal(options.offerUrl))
        invalidLinks.push(`offerUrl:${options.offerUrl.slice(0, 60)}`);
    checks.push(invalidLinks.length > 0
        ? { id: 'links-outbound-syntax', category: 'links', title: `${invalidLinks.length} invalid or non-HTTPS outbound link(s)`, detail: invalidLinks.slice(0, 3).join(', '), severity: 'fail' }
        : validOutbound === 0 && !options.offerUrl
            ? { id: 'links-outbound-syntax', category: 'links', title: 'No external checkout/offer URL linked', detail: 'Add a public https:// checkout or offer URL on your primary CTAs.', severity: 'warn' }
            : { id: 'links-outbound-syntax', category: 'links', title: `All ${Math.max(validOutbound, 1)} outbound destination link(s) valid HTTPS`, detail: 'Outbound CTA destinations pass public HTTPS validation.', severity: 'pass' });
    let score = 100;
    for (const check of checks) {
        if (check.severity === 'fail')
            score -= check.category === 'policy' || check.category === 'links' ? 20 : 16;
        else if (check.severity === 'warn')
            score -= 6;
    }
    score = Math.max(0, Math.min(100, score));
    const hasFail = checks.some(c => c.severity === 'fail');
    return { score, readyForPaidTraffic: score >= 70 && !hasFail, checks, estimatedMobileLcpMs, totalBytes };
}
