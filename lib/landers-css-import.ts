const isCssName = (c: number) =>
  (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || (c >= 48 && c <= 57) || c === 95 || c === 45 || c >= 128 || c === 0;

const SPACE = String.raw`[ \t\r\n\f]`;
const letter = (plain: string, hex: string) => String.raw`(?:\\?${plain}|\\0{0,4}(?:${hex})(?:\r\n|${SPACE})?)`;
/** An unquoted `url(…)`, well formed or not: it ends at the first `)` that isn't escaped, and nothing in it is a comment or a string. */
const URL_TOKEN = String.raw`${letter("u", "55|75")}${letter("r", "52|72")}${letter("l", "4c|6c")}\(${SPACE}*(?!["' \t\r\n\f])[^\\)]*(?:\\[\s\S][^\\)]*)*\)?`;
/** A whole name, or a `#name` or `@name`: a `url(` inside or right after one starts no URL. `<!--` ends in no name. */
const NAME_TOKEN = String.raw`<!--|[#@]?(?:[\w\x00\x80-\uffff-]|\\(?:[\da-f]{1,6}(?:\r\n|${SPACE})?|[^\r\n\f\da-f]))+`;
const nameOrUrl = new RegExp(`${URL_TOKEN}|${NAME_TOKEN}`, "iy");

/** Ignore comments for parsing while preserving source offsets and quoted strings (O(N), no line-crossing strings). */
export function maskCssComments(source: string): string {
  if (!source.includes("/*")) return source;
  const out: string[] = [];
  const len = source.length;
  let last = 0;
  let i = 0;
  while (i < len) {
    const ch = source.charCodeAt(i);
    if (ch === 92 || ch === 35 || ch === 64 || ch === 60 || isCssName(ch)) {
      nameOrUrl.lastIndex = i;
      i = nameOrUrl.test(source) ? nameOrUrl.lastIndex : i + 1;
      continue;
    }
    if (ch === 34 || ch === 39) {
      // Quoted string: stops at matching quote or unescaped line break per CSS Syntax Level 3.
      i += 1;
      while (i < len) {
        const c = source.charCodeAt(i);
        if (c === 92) {
          i += i + 1 < len && source.charCodeAt(i + 1) === 13 && i + 2 < len && source.charCodeAt(i + 2) === 10 ? 3 : 2;
          continue;
        }
        if (c === ch) { i += 1; break; }
        if (c === 10 || c === 13 || c === 12) break;
        i += 1;
      }
      continue;
    }
    if (ch === 47 && i + 1 < len && source.charCodeAt(i + 1) === 42) {
      const start = i;
      const close = source.indexOf("*/", i + 2);
      const end = close === -1 ? len : close + 2;
      if (start > last) out.push(source.slice(last, start));
      out.push(" ".repeat(end - start));
      last = i = end;
      continue;
    }
    i += 1;
  }
  if (!out.length) return source;
  if (last < len) out.push(source.slice(last));
  return out.join("");
}

/** Strings (one that never closes ends with its line), `@import` rules (including CSS escapes like `@\69mport`), then URLs and names. */
const IDENT_END = String.raw`(?![\w\x00\x80-\uffff-]|\\)`;
const IMPORT_AT = String.raw`@${letter("i", "49|69")}${letter("m", "4d|6d")}${letter("p", "50|70")}${letter("o", "4f|6f")}${letter("r", "52|72")}${letter("t", "54|74")}${IDENT_END}`;
const URL_FUNC = String.raw`${letter("u", "55|75")}${letter("r", "52|72")}${letter("l", "4c|6c")}\(`;
const LAYER_AT = String.raw`@${letter("l", "4c|6c")}${letter("a", "41|61")}${letter("y", "59|79")}${letter("e", "45|65")}${letter("r", "52|72")}${IDENT_END}`;
const CHARSET_AT = String.raw`@${letter("c", "43|63")}${letter("h", "48|68")}${letter("a", "41|61")}${letter("r", "52|72")}${letter("s", "53|73")}${letter("e", "45|65")}${letter("t", "54|74")}${IDENT_END}`;
const LEADING_AT = new RegExp(String.raw`^(?:\s|(?:${LAYER_AT}|${CHARSET_AT})\s+[^;{}]+;)*$`, "i");
const MAY_HAVE_IMPORT = new RegExp(IMPORT_AT, "i");
/** Fast pre-check that matches both plain `@import` and CSS-escaped spellings like `@\69mport`. */
export const mayHaveCssImport = (css: string): boolean => css.includes("@") && MAY_HAVE_IMPORT.test(css);
const CSS_TOKENS = [
  String.raw`"(?:\\(?:\r\n|[\s\S])|[^"\\\r\n\f])*"?|'(?:\\(?:\r\n|[\s\S])|[^'\\\r\n\f])*'?`,
  String.raw`(${IMPORT_AT}\s*)(?:(${URL_FUNC}\s*)(?:"([^"\r\n\f]*)"|'([^'\r\n\f]*)'|([^\s"'()]+))\s*\)|"([^"\r\n\f]*)"|'([^'\r\n\f]*)')?\s*([^;{}]*)(?:;|(?=[{}]|$))`,
  URL_TOKEN, NAME_TOKEN,
].join("|");

/** Imports in comment-masked CSS. Ranges point into the original CSS, not a normalized copy. */
export function* scanCssImports(css: string) {
  if (!mayHaveCssImport(css)) return;
  const pattern = new RegExp(CSS_TOKENS, "gi");
  let cursor = 0, active = true;
  for (const match of css.matchAll(pattern)) {
    const [, prefix, urlPrefix, doubleUrl, singleUrl, bareUrl, double, single, conditions] = match;
    if (prefix === undefined) continue;
    const start = match.index;
    active &&= LEADING_AT.test(css.slice(cursor, start));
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
