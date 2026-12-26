import { LandersCliError } from './landers-api.js';
export function opt(flags, key) {
    const v = flags[key];
    if (v === undefined)
        return undefined;
    if (typeof v !== 'string' || !v.trim()) {
        throw new LandersCliError(`--${key} needs a value.`, { code: 'INVALID_FLAG' });
    }
    return v.trim();
}
export function unwrap(res, code, fallback, requestKey) {
    if (!res.ok || res.data?.error) {
        throw new LandersCliError(res.data?.error || `${fallback} (HTTP ${res.status}).`, {
            code,
            requestKey,
            httpStatus: res.status || undefined,
        });
    }
    return res.data;
}
