export const asksPrice = () => process.argv.some((arg) => /^--(price|quote|cost|dry-run)(=|$)/.test(arg));
export function refusedPrice(what) {
    if (!asksPrice())
        return false;
    console.error(`${what} has no price beforehand, so nothing was started. To start it, run the same command without --price.`);
    process.exitCode = 1;
    return true;
}
