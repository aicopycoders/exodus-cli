// Shared by Convex and the CLI. Keep this module free of Node dependencies.
export const CONVEX_STORAGE_URL_RE = /https?:\/\/[a-z0-9.-]+\.convex\.(?:cloud|site)\/api\/storage\/[^\s'"<>)}\]]+/gi;
// Keep the crash pattern as broad as src/lib/error-scrub-patterns.ts. In replies,
// bare SK names are common, but named credentials must stay hidden at any length.
function keyPattern(sk: string) {
  const otherKeys =
    "vad_[A-Za-z0-9._-]+|tr_(?:prod|stg|dev)_[A-Za-z0-9._-]+|pk_(?:live|test)_[A-Za-z0-9._-]+|apify_api_[A-Za-z0-9._-]+|ph[cx]_[A-Za-z0-9._-]+|aiza[A-Za-z0-9_-]{16,}|(?:akia|asia)[A-Za-z0-9]{16}\\b|(?:ghp|gho|ghs|ghu)_[A-Za-z0-9_]{16,}|github_pat_[A-Za-z0-9_]{16,}|eyj[A-Za-z0-9_-]{6,}\\.[A-Za-z0-9_-]{6,}\\.[A-Za-z0-9_-]{6,}|(?:prod|dev|preview):[A-Za-z0-9-]+\\|[A-Za-z0-9+/=_-]{16,}";
  return new RegExp(`(^|[^A-Za-z0-9])(${sk}|${otherKeys})`, "gi");
}

export const KNOWN_KEY_RE = keyPattern("sk[-_][A-Za-z0-9._-]+");
export const MEMBER_KEY_RE = keyPattern(
  "sk(?:-(?:ant|or|proj|svcacct|admin)-|_(?:live|test)_)[A-Za-z0-9._-]+|" +
  "sk[-_](?=[A-Za-z0-9._-]*[0-9])[A-Za-z0-9._-]{24,}",
);

const LINK_RE = /https?:\/\/[^\s'"<>]+/gi;
const SAVED_LINK_RE = /(?:https?:)?\/\/[^\s'"<>]+/gi;
const LINK_USERINFO_RE = /^((?:https?:)?\/\/)[^/?#@]+@/i;
const CREDENTIAL_PARAM_RE = /[?&#](?:[\w-]*signature|sig|mac|[\w-]*token|api[_-]?key|key|auth|secret|password|policy|x-goog-credential|x-amz-credential)=/i;

/** Drops sign-in details and signed queries from links, keeping the rest of the member's text as written. */
function redactLink(link: string, saved = false): string {
  const url = link.replace(LINK_USERINFO_RE, "$1");
  if (saved && /\/api\/storage\//i.test(url)) return "[link removed]";
  // A signer can percent-encode a parameter name, and copied HTML can escape
  // its separator. Inspect the decoded names without rewriting ordinary prose.
  const check = saved ? url.replace(/&amp;/gi, "&").replace(/%([0-9a-f]{2})/gi,
    (_, hex) => String.fromCharCode(parseInt(hex, 16))) : url;
  if (!CREDENTIAL_PARAM_RE.test(check)) return url;
  // A link closing a bracket in prose ends in that bracket; keep it once the query goes.
  const closing = url.includes("#") ? "" : /[)}\]]*$/.exec(url)![0];
  const hash = check.indexOf("#");
  const signedFragment = hash >= 0 && CREDENTIAL_PARAM_RE.test(check.slice(hash));
  return url.replace(saved || signedFragment ? /[?#].*/ : /\?[^#]*/, "") + closing;
}

export function redactLinks(raw: string): string {
  return raw.replace(CONVEX_STORAGE_URL_RE, "[convex-storage-url]").replace(LINK_RE, link => redactLink(link));
}

/** Names and titles can contain ordinary phrases like "Basic training". Only editable prose needs ordinary links preserved. */
export function memberText(raw: string, keepLinks = false): string {
  const text = keepLinks ? raw.replace(SAVED_LINK_RE, link => redactLink(link, true)) : raw.replace(LINK_RE, "[link]");
  return text.replace(/\b(Bearer|Authorization:\s*Basic)\s+[^\s"',}]+/gi, "$1 [redacted]")
    .replace(MEMBER_KEY_RE, "$1[redacted]");
}

/** A confirmation must show the exact change. Check nested entries before offering it. */
export function hasPrivateText(value: unknown): boolean {
  if (typeof value === "string") return memberText(value, true) !== value;
  return !!value && typeof value === "object" && Object.values(value).some(hasPrivateText);
}

// Frozen workflow settings can also occur as JSON inside a transcript or draft.
const PRIVATE_FIELD = /storage_?ids?$|encrypted([_-]?keys?)?$|api[_-]?keys?$|token$|secrets?$|passwords?$|private[_-]?key$|cookies?$|^(recipeInputs|userKeys|authorization|_storage)$/i;
const INLINE_VALUE = /(?:\[[^\]]*\]|"(?:\\.|[^"\\])*"|'[^']*'|[^\s,}]+)/;
const INLINE_PRIVATE = new RegExp(
  /(\bAuthorization:\s*(?:[A-Za-z]+\s+)?|(\\?["'])(?:[\w-]{0,64}(?:storage_?ids?|api[_-]?keys?|token|secrets?|passwords?)|authorization)\2\s*:\s*|\b(?:storage_?ids?|api[_-]?keys?|token|secrets?|passwords?)=)/.source
    + INLINE_VALUE.source, "gi",
);
// Require a separator or camelCase join so "The secret:" stays ordinary copy.
const CODE_PRIVATE = new RegExp(
  /(\b((?=[\w-]{0,64}(?:[_-]|[a-z][A-Z]))[\w-]{1,128})[:=]\s*)/.source + INLINE_VALUE.source, "g",
);

export function workflowText(text: string) {
  return memberText(text, true)
    .replace(/\/api\/storage\/[^\s'"<>]+/gi, "[link removed]")
    .replace(INLINE_PRIVATE, "$1[redacted]")
    .replace(CODE_PRIVATE, (match, prefix, key) => PRIVATE_FIELD.test(key) ? prefix + "[redacted]" : match);
}

export function workflowField(key: string, value: unknown) {
  if (PRIVATE_FIELD.test(key) || workflowText(key) !== key) return undefined;
  return typeof value === "string" ? workflowText(value) : value;
}

/** Discovery links only to a public Meta ad. Names and other labels need no URLs. */
export function discoveryText(field: string, value: string): string {
  if (field === "url" && /^https:\/\/www\.facebook\.com\/ads\/library\/\?id=\d+$/.test(value)) return value;
  return memberText(value.replace(SAVED_LINK_RE, "[link removed]"));
}
