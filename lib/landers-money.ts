export function micros(input: string): number {
  if (!/^\d+(\.\d{1,6})?$/.test(input)) throw new Error('--max-spend must be nonnegative USD with at most six decimal places.');
  const [whole, fraction = ''] = input.split('.');
  const n = Number(whole + fraction.padEnd(6, '0'));
  if (!Number.isSafeInteger(n)) throw new Error('--max-spend exceeds supported precision.');
  return n;
}
export function usd(n: number): string {
  return `$${Math.floor(n / 1_000_000)}.${String(n % 1_000_000).padStart(6, '0').replace(/(\d{2}\d*?)0+$/, '$1')}`;
}
