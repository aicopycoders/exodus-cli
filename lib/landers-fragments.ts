import type { DefaultTreeAdapterTypes } from 'parse5';

type Element = DefaultTreeAdapterTypes.Element;
const attr = (el: Element, name: string) => el.attrs.find(a => a.name === name)?.value;

/** HTML's order: raw ID or anchor name, decoded ID or name, then the
 * special top of the page. A bare # is still not a purchase destination. */
export function fragmentTargetExists(matches: (id: string) => boolean, href: string): boolean {
  const fragment = href.slice(1);
  if (!fragment || matches(fragment)) return true;
  let decoded: string;
  try { decoded = decodeURIComponent(fragment); } catch { return false; }
  return decoded.toLowerCase() === 'top' || decoded !== fragment && matches(decoded);
}

export function registerTarget(targets: Set<string>, el: Element) {
  const id = attr(el, 'id');
  if (id) targets.add(id);
  const name = el.tagName === 'a' && attr(el, 'name');
  if (name) targets.add(name);
}

function linkText(el: Element): string {
  let text = '';
  for (const child of el.childNodes) {
    if ('value' in child) text += child.value;
    else if ('tagName' in child) text += linkText(child);
  }
  return text;
}

/** A disclosure opens a panel rather than navigating, even when styled like a button. */
export function isDisclosureControl(el: Element) {
  const classes = attr(el, 'class') ?? '';
  const label = (attr(el, 'aria-label') || linkText(el)).trim();
  return /(?:^|\s)(?:back-to-top|prev(?:ious)?|next|(?:swiper|slider|carousel)-(?:button-|arrow-)?(?:prev(?:ious)?|next|arrow|left|right))(?=\s|$)/i.test(classes) ||
    /^(?:back\s+to\s+top|prev(?:ious)?|next)(?:\s+slide)?$/i.test(label) ||
    /\b(?:close|dismiss)\b/i.test(classes) || /^#(?:close|!)$/i.test(attr(el, 'href') ?? '') ||
    attr(el, 'role') === 'tab' || el.attrs.some(a =>
      /^(?:aria-controls|aria-expanded|data-(?:bs-)?(?:toggle|dismiss)|data-quiz-option|data-quiz-action)$/.test(a.name)) ||
    !!attr(el, 'onclick') && (attr(el, 'role') === 'button' || attr(el, 'aria-haspopup') !== undefined);
}

/** Navigation is advisory, never a reason to refuse a download. */
export function isOfferAction(el: Element) {
  if (isDisclosureControl(el)) return false;
  for (let node: Element | null = el; node; ) {
    if (/^(?:header|nav|menu|footer)$/.test(node.tagName) ||
        /^(?:navigation|menu|menubar|menuitem)$/.test(attr(node, 'role') ?? '') ||
        /\bmenu\b/i.test(attr(node, 'class') ?? '')) return false;
    const parent: Element['parentNode'] = node.parentNode;
    node = parent && 'tagName' in parent ? parent : null;
  }
  if ((attr(el, 'data-lander-cta') ?? 'false') !== 'false' || (attr(el, 'data-cta') ?? 'false') !== 'false' ||
      attr(el, 'data-v2-role') === 'cta' || attr(el, 'data-endpoint-role') === 'purchase') return true;
  if (/(?:^|\s)(?:(?:btn|button|cta)(?:-[\w-]+)?|[\w-]+-(?:btn|button|cta))(?=\s|$)/i.test(attr(el, 'class') ?? '')) return true;
  const style = attr(el, 'style') ?? '';
  if (/\bbackground(?:-color)?\s*:\s*(?!none\b|transparent\b)[^\s;]/i.test(style) &&
      /\b(?:padding|border-radius)\s*:/i.test(style)) return true;
  const label = (linkText(el).trim() || attr(el, 'aria-label') || '').replace(/\s+/g, ' ').trim();
  return /^(?:(?:buy|shop|order) now|add to cart|checkout)[!.]?$/i.test(label);
}
