// Shared by Convex and the CLI. Keep this module free of Node dependencies.
export const CONVEX_STORAGE_URL_RE = /https?:\/\/[a-z0-9.-]+\.convex\.(?:cloud|site)\/api\/storage\/[^\s"<>\\)}\]]+(?<!')(?<!'[.,!])/gi;
// JSON strings can start a new word after an escaped newline or tab.
const KEY_START = /(^|[^a-z0-9]|(?<=\\[nrt])|(?=vad_))/.source;
// Keep the crash pattern as broad as src/lib/error-scrub-patterns.ts. In replies,
// bare SK names are common, but named credentials must stay hidden at any length.
function keyPattern(sk: string) {
  const otherKeys =
    "vad_[A-Za-z0-9._-]+|tr_(?:prod|stg|dev)_[A-Za-z0-9._-]+|pk_(?:live|test)_[A-Za-z0-9._-]+|apify_api_[A-Za-z0-9._-]+|ph[cx]_[A-Za-z0-9._-]+|aiza[A-Za-z0-9_-]{16,}|(?:akia|asia)[A-Za-z0-9]{16}\\b|(?:ghp|gho|ghs|ghu)_[A-Za-z0-9_]{16,}|github_pat_[A-Za-z0-9_]{16,}|eyj[A-Za-z0-9_-]{6,}\\.[A-Za-z0-9_-]{6,}\\.[A-Za-z0-9_-]{6,}|(?:prod|dev|preview):[A-Za-z0-9-]+\\|[A-Za-z0-9+/=_-]{16,}";
  // A personal key can be pasted directly after a name. Keep the boundary for other keys.
  return new RegExp(`${KEY_START}(${sk}|${otherKeys})`, "gi");
}

export const KNOWN_KEY_RE = keyPattern("sk[-_][A-Za-z0-9._-]+");
const NAMED_KEY_RE = keyPattern("sk(?:-(?:ant|or|proj|svcacct|admin)-|_(?:live|test)_)[A-Za-z0-9._-]+");
const BARE_SK_RE = new RegExp(KEY_START + /(sk[-_][a-z0-9._-]{24,})/.source, "gi");

export function redactMemberKeys(text: string) {
  // Scan each long word once. Looking ahead for a digit at every sk- is quadratic on dashed names.
  return text.replace(BARE_SK_RE, (whole, prefix, word) => {
    if (!/\d/.test(word) || /^sk-ii-(?:[a-z]+-){2,}\d+[a-z]*\.?$/i.test(word)) return whole;
    return prefix + "[redacted]";
  }).replace(NAMED_KEY_RE, "$1[redacted]");
}

// Keep internal apostrophes, leave closing quotes outside, and stop at JSON escape sequences.
const LINK_TAIL = /[^\s"<>\\]+(?<!')(?<!'[.,!])/.source;
const LINK_RE = new RegExp(/(?:https?:)?\/\//.source + LINK_TAIL, "gi");
// Storage IDs and Cloudinary delivery signatures are private even without a query.
// A dash inside a name cannot start a second delivery signature in the same segment.
const PRIVATE_PATH = /(?:\/|\b|(?<=\\[nrt]))(?:api\/storage|_storage|(?<!-)s--[\w-]+--)\//i;
const PRIVATE_PATH_RE = new RegExp(PRIVATE_PATH.source + LINK_TAIL, "gi");
// Leave the question mark in "Why?/file?sig=..." with the prose.
const QUERY_RE = new RegExp(/(?:\?(?!\/[^?#&\s"<>\\]*\?)|#|%3f|%23)/.source + LINK_TAIL, "gi");
const LINK_USERINFO_RE = /^((?:https?:)?\/\/)[^/?#@]+@/i;
const CREDENTIAL_PARAM_RE = /[?&#;](?:[\w-]*signature|sig|signed|h?mac|__cld_token__|[\w-]*token|jwt|(?:api|access|private|secret|client)[_-]?key|auth|[\w-]*secret|[\w-]*password|policy|x-goog-credential|x-amz-credential)=/i;
// Short values can be a musical key or a word in "Bearer of good news".
// Use the CLI's six-character token threshold, except for explicit authorization headers.
const TOKEN = /[a-z0-9._~+/=-]{6,}/.source;
const KEY_PARAM_RE = new RegExp(/[?&#]key=/.source + TOKEN, "i");
const AUTH_RE = new RegExp(
  /(?:\b|(?<=\\[nrt]))/.source + `(Authorization:\\s*(?:Basic|Bearer)|Bearer(?=\\s+${TOKEN}))\\s+`
    + /[^\s"',}\\]+/.source, "gi",
);

function signed(query: string) {
  // Meta media links carry a signature and expiry. An expiry alone is ordinary metadata.
  return CREDENTIAL_PARAM_RE.test(query) || KEY_PARAM_RE.test(query) || redactMemberKeys(query) !== query
    || (/[?&#]oh=/i.test(query) && /[?&#]oe=/i.test(query));
}

// Inspect encoded parameter names and HTML separators without rewriting ordinary prose.
function decoded(url: string) {
  return url.replace(/&amp;/gi, "&").replace(/%([0-9a-f]{2})/gi,
    (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/** Drops sign-in details and signed queries from links, keeping the rest of the member's text as written. */
function redactLink(link: string, saved = false): string {
  const url = link.replace(LINK_USERINFO_RE, "$1");
  const check = decoded(url);
  if (PRIVATE_PATH.test(check)) return "[link removed]";
  const start = check.search(/[?#]/);
  if (start < 0 || !signed(check.slice(start))) return url;
  // A link closing a bracket or sentence in prose ends in that punctuation; keep it once the query goes.
  const closing = url.includes("#") ? "" : /(?<![)}\].,!?;:])[)}\]]*[.,!?;:]*$/.exec(url)?.[0] ?? "";
  // An encoded delimiter can also be part of a filename before a real query.
  const path = url.split(/[?#]/, 1)[0];
  const encoded = path.search(/%3f|%23/i);
  if (encoded >= 0 && signed(decoded(path.slice(encoded)))) return path.slice(0, encoded) + closing;
  const hash = check.indexOf("#");
  const signedFragment = hash >= 0 && signed(check.slice(hash));
  return url.replace(saved || signedFragment ? /[?#].*/ : /\?[^#]*/, "") + closing;
}

function filterLinks(raw: string, mode: "label" | "saved" | "link") {
  const saved = mode === "saved";
  const text = raw.replace(LINK_RE, link =>
    mode === "label" && !link.startsWith("//") ? "[link]" : redactLink(link, saved));
  // Relative paths have no fixed prefix. Inspect the query without guessing where the path starts.
  return text.replace(PRIVATE_PATH_RE, "[link removed]").replace(QUERY_RE, query => redactLink(query, saved));
}

export function redactLinks(raw: string): string {
  return filterLinks(raw.replace(CONVEX_STORAGE_URL_RE, "[convex-storage-url]"), "link");
}

/** Names and titles can contain ordinary phrases like "Basic training". Only editable prose needs ordinary links preserved. */
export function memberText(raw: string, keepLinks = false): string {
  return memberLinks(maskSpaced(raw), keepLinks);
}

// Only the draft itself round-trips through Copy Editor. Keep its original link and key checks.
export function copyDraftText(raw: string) {
  return memberLinks(raw, true);
}

function memberLinks(raw: string, keepLinks: boolean) {
  return redactMemberKeys(filterLinks(raw, keepLinks ? "saved" : "label").replace(AUTH_RE, "$1 [redacted]"));
}

// Checked raw and decoded, so an encoded "?" or "/api/storage/" cannot slip through.
export function publicImageLink(url: string): string | undefined {
  let decoded: string;
  try {
    decoded = decodeURIComponent(url);
  } catch {
    return undefined;
  }
  const plain = (text: string) =>
    /^https:\/\/[^\s?#@]+$/i.test(text) && redactLinks(text) === text && memberText(text, true) === text;
  return plain(url) && plain(decoded) ? url : undefined;
}

/** A confirmation must show the exact change. Check nested entries before offering it. */
export function hasPrivateText(value: unknown): boolean {
  if (typeof value === "string") return memberText(value, true) !== value;
  return !!value && typeof value === "object" && Object.values(value).some(hasPrivateText);
}

// Frozen workflow settings can also occur as JSON inside a transcript or draft.
const PRIVATE_FIELD = /storage_?ids?$|encrypted([_-]?keys?)?$|api[_-]?keys?$|token$|secrets?$|passwords?$|private[_-]?key$|cookies?$|^(recipeInputs|userKeys|authorization|_storage)$/i;
const INLINE_VALUE = /(?:\[[^\]]*\]|"(?:\\.|[^"\\])*"|'[^']*'|[^\s,}]+)/;
// Inspect the name before consuming a value. An ordinary field can introduce another
// assignment, and removing a link first would leave the value of "?token= x" behind.
const ASSIGN_EQUALS = /=(?![=>])/.source;
const SPACED_NAME = new RegExp(String.raw`\b([\w-]{1,128})(?:\s+${ASSIGN_EQUALS}\s*|=\s+)`, "g");
const FIELD_NAME = /\b(?:storage_?ids?|api[_-]?keys?|token|secrets?|passwords?)/.source;
const PLAIN_NAME = new RegExp(FIELD_NAME + "$", "i");
const CODE_KEY = /\b(?=[\w-]{0,64}(?:[_-]|[a-z][A-Z]))[\w-]{1,128}/.source;
const CODE_NAME = new RegExp(CODE_KEY + "$");
const SPACED_VALUE = new RegExp(/(?:Bearer\s+)?/.source + INLINE_VALUE.source, "iy");

function maskSpaced(raw: string) {
  let result = "", end = 0;
  for (const match of raw.matchAll(SPACED_NAME)) {
    const key = match[1];
    if (match.index < end) continue;
    if (!PLAIN_NAME.test(key) && !(CODE_NAME.test(key) && PRIVATE_FIELD.test(key))) continue;
    const start = match.index + match[0].length;
    SPACED_VALUE.lastIndex = start;
    if (!SPACED_VALUE.test(raw)) continue;
    result += raw.slice(end, start) + "[redacted]";
    end = SPACED_VALUE.lastIndex;
    // Keep the closing quote when the assignment ends a JSON string.
    if (raw[start] !== '"' && raw[end - 1] === '"') end--;
  }
  return result + raw.slice(end);
}

const INLINE_PRIVATE = new RegExp(
  String.raw`(\bAuthorization:\s*(?:[A-Za-z]+\s+)?|(\\?["'])(?:[\w-]{0,64}(?:storage_?ids?|api[_-]?keys?|token|secrets?|passwords?)|authorization)\2\s*:\s*|${FIELD_NAME}${ASSIGN_EQUALS})`
    + INLINE_VALUE.source, "gi",
);
// Require a separator or camelCase join so "The secret:" stays ordinary copy.
const CODE_PRIVATE = new RegExp(
  `((${CODE_KEY})(?::|${ASSIGN_EQUALS})\\s*)` + INLINE_VALUE.source, "g",
);

export function workflowText(text: string) {
  return memberText(text, true)
    .replace(INLINE_PRIVATE, "$1[redacted]")
    .replace(CODE_PRIVATE, (match, prefix, key) => PRIVATE_FIELD.test(key) ? prefix + "[redacted]" : match);
}

/**
 * Labels may contain pasted local filenames. Keep slashes within names such as A/B, and a lone "/month" or "(/promo)":
 * a path from the root needs a second folder separator.
 */
const LOCAL_ROOT = /(?:file:\/\/|[a-z]:[\\/]|\\\\|(?:~|\.{1,2})[\\/]|[\\/][^\s"'<>()\\/]+[\\/])/.source;
const QUOTED_PATH = new RegExp(String.raw`(["'])${LOCAL_ROOT}[^\r\n]*?\1`, "gi");
const LABEL_START = /(^|[\s"'(=,:[<{])/.source;
const LOCAL_PATH = new RegExp(LABEL_START + LOCAL_ROOT + /[^\s"'<>)\]}]*/.source, "gi");
const SCHEMELESS_LINK = new RegExp(LABEL_START + /\/\/[^\s"'<>)\]}]+/.source, "g");

export function privateLabel(raw: string, keepLinks = false): string {
  const text = workflowText(keepLinks ? raw : memberText(raw)).replace(QUOTED_PATH, "$1[path removed]$1");
  return (keepLinks ? text : text.replace(SCHEMELESS_LINK, "$1[link]"))
    .replace(LOCAL_PATH, "$1[path removed]");
}

export function workflowField(key: string, value: unknown) {
  if (PRIVATE_FIELD.test(key) || workflowText(key) !== key) return undefined;
  return typeof value === "string" ? workflowText(value) : value;
}

/** Discovery links only to a public Meta ad. Names and other labels need no URLs. */
export function discoveryText(field: string, value: string): string {
  if (field === "url" && /^https:\/\/www\.facebook\.com\/ads\/library\/\?id=\d+$/.test(value)) return value;
  return memberLinks(maskSpaced(value).replace(LINK_RE, "[link removed]"), false);
}

/** Board labels and ad copy can include pasted links, including apostrophes in a signed path. */
export function boardText(value: string): string {
  const clean = maskSpaced(value).replace(/(?:https?:\/\/|\/\/|\/api\/storage\/)\S+/gi, link => {
    const decoded = link.replace(/%([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    return /\/api\/storage\//i.test(decoded) || /[?&#](?:amp;)?(?:hmac|expires|x-amz-security-token)=/i.test(decoded)
      || CREDENTIAL_PARAM_RE.test(decoded.replace(/&amp;/gi, "&")) || LINK_USERINFO_RE.test(decoded) ? "[link removed]" : link;
  });
  return memberLinks(clean, true);
}

/** Preview text can include pasted storage paths and links with apostrophes in their filenames. */
export function previewText(raw: string): string {
  const links = maskSpaced(raw).replace(/(?:https?:)?\/\/[^\s"<>]+|\/(?:api\/storage|_storage)\/[^\s"<>]+/gi, link => {
    // Twice, so an encoded "&amp;" (%26amp;) still becomes a separator.
    const check = decoded(decoded(link));
    if (PRIVATE_PATH.test(check)) return "[link removed]";
    // Expiry and session-token names stay hidden as boardText hides them.
    return signed(check) || /[?&#;](?:expires|x-amz-security-token)=/i.test(check) || LINK_USERINFO_RE.test(check)
      ? "[link removed]" : link;
  });
  return memberLinks(links, true);
}

/** B-roll reads and labels show no web links at all; `//` links count too, since a Drive file id can sit in the path. */
export function brollText(raw: string): string {
  return memberText(memberText(raw).replace(/(?:https?:)?\/\/[^\s"<>]+/gi, "[link]"), true);
}
