// The older paid commands skip an option they don't know, so `--price` typed on one of them started a paid run.

/** `--price`, under each name the picture commands take it by, with or without a value behind it. */
export const asksPrice = (): boolean => process.argv.some((arg) => /^--(price|quote|cost|dry-run)(=|$)/.test(arg));

/** For a command nothing names a price for: says so, and the caller starts nothing. */
export function refusedPrice(what: string): boolean {
  if (!asksPrice()) return false;
  console.error(`${what} has no price beforehand, so nothing was started. To start it, run the same command without --price.`);
  process.exitCode = 1;
  return true;
}
