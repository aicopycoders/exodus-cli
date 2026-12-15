export const captureFlags = ['capture-action', 'capture-email', 'capture-name', 'capture-consent', 'capture-hidden'];
export function captureFields(flags) {
    const entries = captureFlags.flatMap(key => {
        if (flags[key] === undefined)
            return [];
        const value = flags[key];
        if (typeof value !== 'string' || !value.trim())
            throw Error(`--${key} needs a value.`);
        return [[key, value]];
    });
    return entries.length ? Object.fromEntries(entries) : undefined;
}
