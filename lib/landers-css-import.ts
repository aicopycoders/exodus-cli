/** Ignore comments for parsing while preserving source offsets and quoted strings. */
export function maskCssComments(source: string): string {
  return source.replace(/"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\/\*[\s\S]*?\*\//g,
    token => token.startsWith("/*") ? " ".repeat(token.length) : token);
}

/** Imports in comment-masked CSS. Ranges point into the original CSS, not a normalized copy. */
export function* scanCssImports(css: string) {
  const pattern = /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|(@import\b\s*)(?:(url\(\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'()]+))\s*\)|"([^"]*)"|'([^']*)')?\s*([^;{}]*)(?:;|(?=[{}]|$))/gi;
  let cursor = 0, active = true;
  for (const match of css.matchAll(pattern)) {
    const [, prefix, urlPrefix, doubleUrl, singleUrl, bareUrl, double, single, conditions] = match;
    if (prefix === undefined) continue;
    const start = match.index;
    active &&= /^(?:\s|@(?:layer|charset)\s+[^;{}]+;)*$/i.test(css.slice(cursor, start));
    cursor = start + match[0].length;
    const reference = doubleUrl ?? singleUrl ?? bareUrl ?? double ?? single;
    const referenceStart = start + prefix.length + (urlPrefix?.length ?? 0) + (bareUrl === undefined ? 1 : 0);
    yield { start, end: cursor, active, reference, referenceStart, conditions: conditions?.trim() ?? "" };
  }
}

/** Inline a CSS import without changing its layer, feature query or media query. */
export function wrapCssImportRules(imported: string, conditions: string): string | undefined {
  const wrappers: string[] = [];
  for (const kind of ['layer', 'supports'] as const) {
    if (!conditions.startsWith(kind)) continue;
    const offset = kind.length;
    if (conditions[offset] !== '(') {
      if (kind === 'layer' && /^layer(?:\s|$)/.test(conditions)) {
        wrappers.push('@layer');
        conditions = conditions.slice(offset).trim();
      }
      continue;
    }
    let depth = 1, end = offset + 1;
    for (; end < conditions.length && depth; end++) {
      if (conditions[end] === '(') depth++;
      if (conditions[end] === ')') depth--;
    }
    if (depth) return;
    const condition = conditions.slice(offset + 1, end - 1);
    wrappers.push(kind === 'layer' ? `@layer ${condition}` : `@supports (${condition})`);
    conditions = conditions.slice(end).trim();
  }
  if (conditions) wrappers.push(`@media ${conditions}`);
  for (const wrapper of wrappers.reverse()) imported = `${wrapper}{${imported}}`;
  return imported;
}

/** Style element text ends at the first `</style`. A CSS escape keeps the same meaning inside strings and comments. */
export function styleElementText(css: string): string {
  return css.replace(/<\/style/gi, match => `\\3c ${match.slice(1)}`);
}
