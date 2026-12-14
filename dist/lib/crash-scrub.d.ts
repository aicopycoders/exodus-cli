export { memberText, redactLinks } from "./redact-links.js";
export declare const MAX_CLI_FRAMES = 25;
export declare const ALLOWED_CLI_ERROR_TYPES: readonly ["AbortError", "AggregateError", "AssertionError", "DOMException", "Error", "EvalError", "RangeError", "ReferenceError", "SyntaxError", "SystemError", "TimeoutError", "TypeError", "URIError", "YAMLException"];
export declare const ALLOWED_CLI_ERROR_TYPE_SET: ReadonlySet<string>;
export declare const ALLOWED_CLI_ERROR_CODES: readonly ["ABORT_ERR", "EACCES", "EAI_AGAIN", "ECONNREFUSED", "ECONNRESET", "EEXIST", "EHOSTUNREACH", "EISDIR", "EMFILE", "ENETUNREACH", "ENFILE", "ENOENT", "ENOSPC", "ENOTDIR", "ENOTFOUND", "EPERM", "EPIPE", "ERR_INVALID_ARG_TYPE", "ERR_INVALID_URL", "ERR_MODULE_NOT_FOUND", "ERR_UNHANDLED_REJECTION", "ETIMEDOUT", "UND_ERR_BODY_TIMEOUT", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_HEADERS_TIMEOUT", "UND_ERR_SOCKET"];
export declare const ALLOWED_CLI_ERROR_CODE_SET: ReadonlySet<string>;
export declare const ALLOWED_NODE_FRAME_FILES: readonly ["node:async_hooks", "node:buffer", "node:child_process", "node:crypto", "node:dns", "node:dns/promises", "node:events", "node:fs", "node:fs/promises", "node:http", "node:https", "node:internal", "node:internal/child_process", "node:internal/deps/undici/undici", "node:internal/errors", "node:internal/fs/promises", "node:internal/fs/utils", "node:internal/http", "node:internal/https", "node:internal/modules/cjs/loader", "node:internal/modules/esm/loader", "node:internal/modules/esm/module_job", "node:internal/modules/run_main", "node:internal/net", "node:internal/process/execution", "node:internal/process/promises", "node:internal/process/task_queues", "node:internal/streams/pipeline", "node:internal/streams/readable", "node:internal/streams/writable", "node:internal/timers", "node:internal/url", "node:internal/webstreams/readablestream", "node:net", "node:os", "node:path", "node:path/posix", "node:path/win32", "node:readline", "node:readline/promises", "node:stream", "node:stream/promises", "node:stream/web", "node:timers", "node:timers/promises", "node:tls", "node:url", "node:util", "node:worker_threads", "node:zlib"];
export declare const ALLOWED_NODE_FRAME_FILE_SET: ReadonlySet<string>;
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
export declare function redactSecrets(raw: string): string;
export declare function memberError(value: string): string;
export declare function scrubCliText(raw: string, opts?: CliScrubOptions): string;
export declare function extractSafeCliFrames(stack: string | undefined, maxFrames?: number, opts?: CliScrubOptions): CliCrashFrame[];
export declare function extractSafeCliMessageHint(error: unknown, opts?: CliScrubOptions): string | undefined;
