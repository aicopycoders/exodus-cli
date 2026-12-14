import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Zero-dependency CLI-side crash scrubber and closed allowlists (COP-863).
 *
 * `exodus/tsconfig.json` compiles `bin/`, `lib/`, and `commands/` standalone for
 * `@aicopycoders/exodus`, so this mirrors the core redaction rules of
 * `src/lib/error-scrub.ts` and the closed allowlists of `convex/lib/cliCrashCatalog.ts`.
 * Both are locked together by `exodus/__tests__/crash-scrub-parity.test.ts`.
 */

export const MAX_CLI_FRAMES = 25;

export const ALLOWED_CLI_ERROR_TYPES = [
  "AbortError",
  "AggregateError",
  "AssertionError",
  "DOMException",
  "Error",
  "EvalError",
  "RangeError",
  "ReferenceError",
  "SyntaxError",
  "SystemError",
  "TimeoutError",
  "TypeError",
  "URIError",
  "YAMLException",
] as const;

export const ALLOWED_CLI_ERROR_TYPE_SET: ReadonlySet<string> = new Set(ALLOWED_CLI_ERROR_TYPES);

export const ALLOWED_CLI_ERROR_CODES = [
  "ABORT_ERR",
  "EACCES",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "ECONNRESET",
  "EEXIST",
  "EHOSTUNREACH",
  "EISDIR",
  "EMFILE",
  "ENETUNREACH",
  "ENFILE",
  "ENOENT",
  "ENOSPC",
  "ENOTDIR",
  "ENOTFOUND",
  "EPERM",
  "EPIPE",
  "ERR_INVALID_ARG_TYPE",
  "ERR_INVALID_URL",
  "ERR_MODULE_NOT_FOUND",
  "ERR_UNHANDLED_REJECTION",
  "ETIMEDOUT",
  "UND_ERR_BODY_TIMEOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_SOCKET",
] as const;

export const ALLOWED_CLI_ERROR_CODE_SET: ReadonlySet<string> = new Set(ALLOWED_CLI_ERROR_CODES);

/** Closed set of real Node.js built-in and internal runtime frame names (locked to server). */
export const ALLOWED_NODE_FRAME_FILES = [
  "node:async_hooks",
  "node:buffer",
  "node:child_process",
  "node:crypto",
  "node:dns",
  "node:dns/promises",
  "node:events",
  "node:fs",
  "node:fs/promises",
  "node:http",
  "node:https",
  "node:internal",
  "node:internal/child_process",
  "node:internal/deps/undici/undici",
  "node:internal/errors",
  "node:internal/fs/promises",
  "node:internal/fs/utils",
  "node:internal/http",
  "node:internal/https",
  "node:internal/modules/cjs/loader",
  "node:internal/modules/esm/loader",
  "node:internal/modules/esm/module_job",
  "node:internal/modules/run_main",
  "node:internal/net",
  "node:internal/process/execution",
  "node:internal/process/promises",
  "node:internal/process/task_queues",
  "node:internal/streams/pipeline",
  "node:internal/streams/readable",
  "node:internal/streams/writable",
  "node:internal/timers",
  "node:internal/url",
  "node:internal/webstreams/readablestream",
  "node:net",
  "node:os",
  "node:path",
  "node:path/posix",
  "node:path/win32",
  "node:readline",
  "node:readline/promises",
  "node:stream",
  "node:stream/promises",
  "node:stream/web",
  "node:timers",
  "node:timers/promises",
  "node:tls",
  "node:url",
  "node:util",
  "node:worker_threads",
  "node:zlib",
] as const;

export const ALLOWED_NODE_FRAME_FILE_SET: ReadonlySet<string> = new Set(ALLOWED_NODE_FRAME_FILES);

export interface CliCrashFrame {
  filename: string;
  lineno: number;
  colno: number;
}

export interface CliScrubOptions {
  env?: Record<string, string | undefined>;
  extraSecrets?: readonly string[];
  homeDir?: string;
  cwd?: string;
  pkgRoot?: string;
}

const SECRET_ENV_KEY_RE = /SECRET|TOKEN|API_KEY|PRIVATE_KEY|PASSWORD|AUTH|COOKIE/i;
const CONVEX_STORAGE_URL_RE = /https?:\/\/[a-z0-9.-]+\.convex\.(?:cloud|site)\/api\/storage\/[^\s'"<>)}\]]+/gi;
const URL_WITH_QUERY_RE = /https?:\/\/[^\s'"<>)}\]]+\?[^\s'"<>)}\]]+/gi;
const AUTH_HEADER_RE = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi;

// Mirrors PR 1 `KEY_PREFIX_BODY` (`src/lib/error-scrub-patterns.ts`), zero lookbehinds.
const KEY_PREFIX_BODY =
  "(?:sk-(?:ant|or|proj)-[A-Za-z0-9._-]+|sk[-_][A-Za-z0-9._-]+|vad_[A-Za-z0-9._-]+|tr_(?:prod|stg|dev)_[A-Za-z0-9._-]+|pk_(?:live|test)_[A-Za-z0-9._-]+|apify_api_[A-Za-z0-9._-]+|ph[cx]_[A-Za-z0-9._-]+|aiza[A-Za-z0-9_-]{16,}|(?:akia|asia)[A-Za-z0-9]{16}\\b|(?:ghp|gho|ghs|ghu)_[A-Za-z0-9_]{16,}|github_pat_[A-Za-z0-9_]{16,}|eyj[A-Za-z0-9_-]{6,}\\.[A-Za-z0-9_-]{6,}\\.[A-Za-z0-9_-]{6,}|(?:prod|dev|preview):[A-Za-z0-9-]+\\|[A-Za-z0-9+/=_-]{16,})";
const KNOWN_KEY_RE = new RegExp(`(^|[^A-Za-z0-9])(${KEY_PREFIX_BODY})`, "gi");

const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const IPV4_RE = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
const POSIX_HOME_RE = /(?:\/Users|\/home)\/[^/\s:)\]'"]+/g;
const WIN_HOME_RE = /[A-Za-z]:(?:\\\\|\\|\/)Users(?:\\\\|\\|\/)[^\\/\s:)\]'"]+/gi;

const V8_PARENS_RE = /^\s*at\s+(?:async\s+)?(.+?)\s+\((.+)\)\s*$/;
const V8_BARE_RE = /^\s*at\s+(?:async\s+)?(.+?)\s*$/;
const LOC_LINE_COL_RE = /:(\d+):(\d+)$/;
const SAFE_PKG_SUBPATH_RE =
  /^(?:dist\/(?:bin|lib|commands)\/[A-Za-z0-9._/-]{1,120}\.(?:js|mjs|cjs)|exodus\/(?:bin|lib|commands)\/[A-Za-z0-9._/-]{1,120}\.(?:ts|js|mjs|cjs))$/;

/** Static fixed Node/V8 runtime messages with zero captured caller text. */
const CLOSED_RUNTIME_PATTERNS: ReadonlyArray<{ re: RegExp; text: string }> = [
  { re: /^Cannot read properties of undefined\b/, text: "Cannot read properties of undefined" },
  { re: /^Cannot read properties of null\b/, text: "Cannot read properties of null" },
  { re: /^Cannot set properties of undefined\b/, text: "Cannot set properties of undefined" },
  { re: /^Cannot set properties of null\b/, text: "Cannot set properties of null" },
  { re: /^Cannot destructure property\b/, text: "Cannot destructure property" },
  { re: /^[A-Za-z_$][A-Za-z0-9_$.]{0,40} is not a function$/, text: "Value is not a function" },
  { re: /^[A-Za-z_$][A-Za-z0-9_$]{0,40} is not defined$/, text: "Identifier is not defined" },
  { re: /^Unexpected end of JSON input$/, text: "Unexpected end of JSON input" },
  { re: /^Unexpected token .* in JSON/, text: "Unexpected token in JSON" },
  { re: /^Maximum call stack size exceeded$/, text: "Maximum call stack size exceeded" },
  { re: /^fetch failed$/, text: "fetch failed" },
  { re: /^Invalid URL$/, text: "Invalid URL" },
  { re: /\bENOENT\b/, text: "ENOENT: file or directory not found" },
  { re: /\b(?:EACCES|EPERM)\b/, text: "EACCES: permission denied" },
  { re: /\bECONNREFUSED\b/, text: "ECONNREFUSED: connection refused" },
  { re: /\bECONNRESET\b/, text: "ECONNRESET: connection reset" },
  { re: /\bETIMEDOUT\b/, text: "ETIMEDOUT: operation timed out" },
  { re: /\bENOTFOUND\b/, text: "ENOTFOUND: host not found" },
  { re: /\bENOSPC\b/, text: "ENOSPC: no space left on device" },
];

function defaultCliPkgRoot(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const parent = path.resolve(here, "..");
  if (path.basename(parent) === "dist") return path.resolve(parent, "..");
  return parent;
}

function normalizePathForCompare(p: string): string {
  const slashes = p.replace(/\\/g, "/").replace(/\/+$/, "");
  if (/^[A-Za-z]:\//.test(slashes)) {
    return slashes[0].toLowerCase() + slashes.slice(1);
  }
  return slashes;
}

function resolvePackageRelativeFile(filePart: string, pkgRoot: string): string | null {
  if (ALLOWED_NODE_FRAME_FILE_SET.has(filePart)) return filePart;
  if (filePart.startsWith("node:")) return null;

  const normRoot = normalizePathForCompare(pkgRoot);
  const normFile = normalizePathForCompare(filePart);
  if (!normRoot || !normFile.startsWith(`${normRoot}/`)) return null;

  const rel = filePart.replace(/\\/g, "/").slice(normRoot.length + 1);
  if (!rel || rel.includes("..")) return null;

  const candidate = rel.startsWith("dist/")
    ? rel
    : /^(?:bin|lib|commands)\//.test(rel)
      ? `exodus/${rel}`
      : null;
  if (!candidate || !SAFE_PKG_SUBPATH_RE.test(candidate)) return null;
  return candidate;
}

/** Keep member text and file paths intact while masking credentials. */
function maskValues(out: string, opts: CliScrubOptions): string {
  const env = opts.env ?? process.env;
  const secrets: string[] = [...(opts.extraSecrets ?? [])];
  for (const [key, val] of Object.entries(env)) {
    if (typeof val === "string" && val.length >= 6 && SECRET_ENV_KEY_RE.test(key)) {
      secrets.push(val);
    }
  }
  secrets.sort((a, b) => b.length - a.length);
  for (const secret of secrets) {
    if (secret.length >= 6) out = out.replaceAll(secret, "[redacted]");
  }

  return out;
}

const LINK_RE = /https?:\/\/[^\s'"<>]+/gi;
const LINK_USERINFO_RE = /^(https?:\/\/)[^/?#@]+@/i;
const CREDENTIAL_PARAM_RE = /[?&](?:[\w-]*signature|sig|mac|[\w-]*token|api[_-]?key|key|auth|secret|password)=/i;

/** Drops sign-in details and signed queries from links, keeping the rest of the member's text as written. */
function redactLink(link: string): string {
  const url = link.replace(LINK_USERINFO_RE, "$1");
  if (!CREDENTIAL_PARAM_RE.test(url)) return url;
  // A link closing a bracket in prose ends in that bracket; keep it once the query goes.
  const closing = url.includes("#") ? "" : /[)}\]]*$/.exec(url)![0];
  return url.replace(/\?[^#]*/, "") + closing;
}

export function redactLinks(raw: string): string {
  return raw.replace(CONVEX_STORAGE_URL_RE, "[convex-storage-url]").replace(LINK_RE, redactLink);
}

export function redactSecrets(raw: string): string {
  return maskValues(redactLinks(raw), {}).replace(AUTH_HEADER_RE, "$1 [redacted]").replace(KNOWN_KEY_RE, "$1[redacted]");
}

/** Names and titles can contain ordinary phrases like "Basic training". These replies need no links. */
export function memberText(raw: string): string {
  return raw.replace(LINK_RE, "[link]").replace(/\bBearer\s+\S+/gi, "Bearer [redacted]")
    .replace(KNOWN_KEY_RE, "$1[redacted]");
}

/** Scrubs keys, tokens, signed URLs, emails, IPs, and user/home paths from CLI text. */
export function scrubCliText(raw: string, opts: CliScrubOptions = {}): string {
  let out = raw.slice(0, 16_384);
  out = maskValues(out, opts);

  const homeDir = opts.homeDir ?? os.homedir();
  const cwd = opts.cwd ?? process.cwd();
  for (const [dir, token] of [[cwd, "<cwd>"], [homeDir, "~"]] as const) {
    if (!dir || dir.length <= 1) continue;
    const norm = dir.replace(/\\/g, "/").replace(/\/+$/, "");
    out = out.replaceAll(dir, token).replaceAll(norm, token);
  }

  out = out
    .replace(CONVEX_STORAGE_URL_RE, "[convex-storage-url]")
    .replace(URL_WITH_QUERY_RE, "[redacted-url]")
    .replace(AUTH_HEADER_RE, "$1 [redacted]")
    .replace(KNOWN_KEY_RE, "$1[redacted]")
    .replace(EMAIL_RE, "[redacted-email]")
    .replace(IPV4_RE, "[redacted-ip]")
    .replace(POSIX_HOME_RE, "~")
    .replace(WIN_HOME_RE, "~");
  return out;
}

/**
 * Extracts only frames inside the installed `@aicopycoders/exodus` package root
 * (`dist/...` or `exodus/...`) and real Node built-in modules (`filename`, `lineno`, `colno` only).
 * Function names, unrelated user files, home paths, and source lines never leave the machine.
 */
export function extractSafeCliFrames(
  stack: string | undefined,
  maxFrames = MAX_CLI_FRAMES,
  opts: CliScrubOptions = {},
): CliCrashFrame[] {
  if (!stack || typeof stack !== "string") return [];
  const pkgRoot = opts.pkgRoot ?? defaultCliPkgRoot();
  const frames: CliCrashFrame[] = [];
  for (const line of stack.split(/\r?\n/)) {
    if (frames.length >= maxFrames) break;
    if (!line.trim().startsWith("at ")) continue;
    const m = V8_PARENS_RE.exec(line) ?? V8_BARE_RE.exec(line);
    if (!m) continue;
    const rawLoc = (m.length === 3 ? m[2] : m[1]).trim();
    const loc = LOC_LINE_COL_RE.exec(rawLoc);
    if (!loc) continue;
    const lineno = Number(loc[1]);
    const colno = Number(loc[2]);
    if (!Number.isInteger(lineno) || lineno < 1 || lineno > 999_999) continue;
    if (!Number.isInteger(colno) || colno < 1 || colno > 999_999) continue;

    let filePart = rawLoc.slice(0, loc.index).trim()
      .replace(/^file:\/\/\/?(?=[A-Za-z]:[/\\]|\/)/i, "")
      .replace(/^file:\/\//i, "")
      .replace(/\\/g, "/");
    const q = filePart.search(/[?#]/);
    if (q !== -1) filePart = filePart.slice(0, q);
    if (filePart.includes("..")) continue;

    const filename = resolvePackageRelativeFile(filePart, pkgRoot);
    if (!filename) continue;
    frames.push({ filename, lineno, colno });
  }
  return frames;
}

/**
 * Returns a static fixed Node/V8 runtime message (zero captured text) when the error
 * matches a known runtime shape; otherwise undefined so arbitrary prose never leaves.
 */
export function extractSafeCliMessageHint(error: unknown, opts: CliScrubOptions = {}): string | undefined {
  if (!(error instanceof Error) || !error.message) return undefined;
  const cleaned = scrubCliText(error.message, opts).trim();
  for (const rule of CLOSED_RUNTIME_PATTERNS) {
    if (rule.re.test(cleaned)) return rule.text;
  }
  return undefined;
}
