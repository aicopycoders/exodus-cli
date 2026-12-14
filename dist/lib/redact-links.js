export const CONVEX_STORAGE_URL_RE = /https?:\/\/[a-z0-9.-]+\.convex\.(?:cloud|site)\/api\/storage\/[^\s'"<>)}\]]+/gi;
function keyPattern(sk) {
    const otherKeys = "vad_[A-Za-z0-9._-]+|tr_(?:prod|stg|dev)_[A-Za-z0-9._-]+|pk_(?:live|test)_[A-Za-z0-9._-]+|apify_api_[A-Za-z0-9._-]+|ph[cx]_[A-Za-z0-9._-]+|aiza[A-Za-z0-9_-]{16,}|(?:akia|asia)[A-Za-z0-9]{16}\\b|(?:ghp|gho|ghs|ghu)_[A-Za-z0-9_]{16,}|github_pat_[A-Za-z0-9_]{16,}|eyj[A-Za-z0-9_-]{6,}\\.[A-Za-z0-9_-]{6,}\\.[A-Za-z0-9_-]{6,}|(?:prod|dev|preview):[A-Za-z0-9-]+\\|[A-Za-z0-9+/=_-]{16,}";
    return new RegExp(`(^|[^A-Za-z0-9])(${sk}|${otherKeys})`, "gi");
}
export const KNOWN_KEY_RE = keyPattern("sk[-_][A-Za-z0-9._-]+");
export const MEMBER_KEY_RE = keyPattern("sk(?:-(?:ant|or|proj|svcacct|admin)-|_(?:live|test)_)[A-Za-z0-9._-]+|" +
    "sk[-_](?=[A-Za-z0-9._-]*[0-9])[A-Za-z0-9._-]{24,}");
const LINK_RE = /https?:\/\/[^\s'"<>]+/gi;
const SAVED_LINK_RE = /(?:https?:)?\/\/[^\s'"<>]+/gi;
const LINK_USERINFO_RE = /^((?:https?:)?\/\/)[^/?#@]+@/i;
const CREDENTIAL_PARAM_RE = /[?&#](?:[\w-]*signature|sig|mac|[\w-]*token|api[_-]?key|key|auth|secret|password|policy|x-goog-credential|x-amz-credential)=/i;
function redactLink(link, saved = false) {
    const url = link.replace(LINK_USERINFO_RE, "$1");
    if (saved && /\/api\/storage\//i.test(url))
        return "[link removed]";
    const check = saved ? url.replace(/&amp;/gi, "&").replace(/%([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))) : url;
    if (!CREDENTIAL_PARAM_RE.test(check))
        return url;
    const closing = url.includes("#") ? "" : /[)}\]]*$/.exec(url)[0];
    const hash = check.indexOf("#");
    const signedFragment = hash >= 0 && CREDENTIAL_PARAM_RE.test(check.slice(hash));
    return url.replace(saved || signedFragment ? /[?#].*/ : /\?[^#]*/, "") + closing;
}
export function redactLinks(raw) {
    return raw.replace(CONVEX_STORAGE_URL_RE, "[convex-storage-url]").replace(LINK_RE, link => redactLink(link));
}
export function memberText(raw, keepLinks = false) {
    const text = keepLinks ? raw.replace(SAVED_LINK_RE, link => redactLink(link, true)) : raw.replace(LINK_RE, "[link]");
    return text.replace(/\b(Bearer|Authorization:\s*Basic)\s+[^\s"',}]+/gi, "$1 [redacted]")
        .replace(MEMBER_KEY_RE, "$1[redacted]");
}
