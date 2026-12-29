// This runs in Chromium, not Node. Return plain descriptions, never page markup.
export const MEASURE_OVERLAP = String.raw`(() => {
  const boxes = [];
  const bars = [];
  const range = document.createRange();
  const style = document.createElement('style');
  // A painted overlay may pass pointer events through to the covered text.
  style.textContent = '* { pointer-events: auto !important }';
  document.head.append(style);
  const start = scrollY;
  const clear = color => /^(transparent|rgba\(.*?, 0\))$/.test(color);
  const media = 'img, video, canvas, input, textarea, select';

  function collect(el, target, edge, parentBlock) {
    const css = getComputedStyle(el);
    if (css.display === 'none' || css.opacity === '0') return;
    if (!edge && ['fixed', 'sticky'].includes(css.position)) {
      bars.push(el);
      return;
    }
    // Tall glyph boxes can cross the next line of the same paragraph. Inline
    // highlights belong to those lines; replaced media has its own paint.
    const inline = css.display === 'inline' || css.display === 'contents';
    const replaced = el.matches(media);
    const block = inline && !replaced ? parentBlock : el;
    const visible = el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    if (visible && (replaced || !clear(css.backgroundColor) || css.backgroundImage !== 'none')) {
      for (const rect of el.getClientRects()) target.push({ el, rect, block });
    }
    for (const child of el.childNodes) {
      if (child.nodeType === Node.ELEMENT_NODE) collect(child, target, edge, block);
      if (!visible || child.nodeType !== Node.TEXT_NODE || clear(css.color) || !child.data.trim()) continue;
      range.selectNodeContents(child);
      for (const rect of range.getClientRects()) {
        if (rect.width > 1 && rect.height > 1) target.push({ el, rect, block, text: true });
      }
    }
  }

  function describe(el) {
    const label = (el.innerText || el.getAttribute('alt') || el.getAttribute('aria-label') || '')
      .replace(/\s+/g, ' ').trim().slice(0, 80);
    const parts = [];
    for (let node = el; node && node !== document.body; node = node.parentElement) {
      const slice = node.getAttribute('data-slice-id');
      const cls = node.classList[0];
      let part = node.localName + (cls ? '.' + CSS.escape(cls) : '');
      if (slice) part += '[data-slice-id="' + CSS.escape(slice) + '"]';
      else if (node.id) part += '#' + CSS.escape(node.id);
      else if (node.parentElement.childElementCount > 1) {
        part += ':nth-child(' + (Array.prototype.indexOf.call(node.parentElement.children, node) + 1) + ')';
      }
      parts.unshift(part);
      if (slice || node.id) break;
    }
    return (label ? '“' + label + '” ' : '') + '(' + (parts.join(' > ') || 'body') + ')';
  }

  const hits = new Map();
  function report(under, over) {
    if (!hits.has(under)) hits.set(under, new Set());
    hits.get(under).add(over);
  }

  // Overflowing words can paint outside their parent's hit area. Only count
  // them if the text can reach a hit-tested ancestor without being clipped.
  function rank(box, stack, x, y) {
    const index = stack.indexOf(box.el);
    if (index >= 0 || !box.text) return index;
    for (let el = box.el; el; el = el.parentElement) {
      const css = getComputedStyle(el), r = el.getBoundingClientRect();
      if ((css.overflowX !== 'visible' && (x < r.left || x > r.right)) ||
          (css.overflowY !== 'visible' && (y < r.top || y > r.bottom)) ||
          css.clipPath !== 'none' || css.clip !== 'auto') return -1;
      const ancestor = stack.indexOf(el);
      if (ancestor >= 0) return ancestor;
    }
    return -1;
  }

  function compare(a, b, offset = 0) {
    if (!a.text || a.block === b.block || (!b.text && b.el.contains(a.el))) return;
    const left = Math.max(0, a.rect.left, b.rect.left);
    const right = Math.min(innerWidth, a.rect.right, b.rect.right);
    const top = Math.max(a.rect.top, b.rect.top + offset);
    const bottom = Math.min(a.rect.bottom, b.rect.bottom + offset);
    // Ignore glyph bearings and the leading between tightly spaced lines.
    if (right - left < 3 || bottom - top < Math.max(3, .2 * Math.min(a.rect.height, b.rect.height))) return;
    const x = (left + right) / 2, y = (top + bottom) / 2;
    if (y < scrollY || y >= scrollY + innerHeight) scrollTo({ top: y - innerHeight / 2, behavior: 'instant' });
    const stack = document.elementsFromPoint(x, y - scrollY);
    const i = rank(a, stack, x, y - scrollY), j = rank(b, stack, x, y - scrollY);
    if (i < 0 || j < 0) return;
    if (i > j) report(a.el, b.el);
    else if (b.text && i < j) report(b.el, a.el);
  }

  // A transient overlap while scrolling is fine. At the very top and bottom,
  // though, a reader cannot scroll any farther to uncover the first/last line.
  function checkEdge(atBottom) {
    scrollTo({ top: atBottom ? document.documentElement.scrollHeight : 0, behavior: 'instant' });
    const layers = [];
    for (const bar of bars) {
      const rect = bar.getBoundingClientRect();
      if ((rect.top > innerHeight - rect.bottom) !== atBottom) continue;
      collect(bar, layers, true);
    }
    for (const box of boxes) {
      if (!box.text || box.rect.bottom < scrollY || box.rect.top > scrollY + innerHeight) continue;
      for (const layer of layers) compare(box, layer, scrollY);
    }
  }

  try {
    scrollTo({ top: 0, behavior: 'instant' });
    collect(document.body, boxes, false);
    // Sweep in reading order. Only compare boxes sharing the same vertical band.
    boxes.sort((a, b) => a.rect.top - b.rect.top);
    const active = new Set();
    for (const box of boxes) {
      for (const prev of active) {
        if (prev.rect.bottom <= box.rect.top) active.delete(prev);
        else if (box.text) compare(box, prev);
        else if (prev.text) compare(prev, box);
      }
      active.add(box);
    }
    if (bars.length) {
      checkEdge(false);
      checkEdge(true);
    }
    const issues = [];
    for (const [under, blockers] of hits) {
      for (const over of blockers) {
        // The words inside a painted strip and the strip are one obstruction.
        if (Array.from(blockers).some(parent => parent !== over && parent.contains(over))) continue;
        issues.push(describe(under) + ' is covered by ' + describe(over) + '.');
      }
    }
    return issues;
  } finally {
    scrollTo({ top: start, behavior: 'instant' });
    style.remove();
  }
})()`;
