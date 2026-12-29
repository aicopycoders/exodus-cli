export function micros(input) {
    if (!/^\d+(\.\d{1,6})?$/.test(input))
        throw new Error('--max-spend must be nonnegative USD with at most six decimal places.');
    const [whole, fraction = ''] = input.split('.');
    const n = Number(whole + fraction.padEnd(6, '0'));
    if (!Number.isSafeInteger(n))
        throw new Error('--max-spend exceeds supported precision.');
    return n;
}
export function usd(n) {
    return `$${Math.floor(n / 1_000_000)}.${String(n % 1_000_000).padStart(6, '0').replace(/(\d{2}\d*?)0+$/, '$1')}`;
}
export function receiptLimit(flags) {
    const raw = flags['max-micros'], dollars = flags['max-spend'];
    if (raw !== undefined && dollars !== undefined)
        throw Error('Choose --max-spend or --max-micros, not both.');
    if (typeof dollars === 'string')
        return micros(dollars);
    if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw)))
        throw Error('Provide the quoted --max-spend in USD.');
    return Number(raw);
}
