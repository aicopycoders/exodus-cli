export const SWAPPABLE = ["dog", "text", "product", "person"];
export const SWAP_MAX = 500;
export const MAX_SWAPS = 10;
export const OLD_AND_NEW = `"old words => new words"`;
export function swapProblem(swaps) {
    if (!swaps.length)
        return `What has to change on it? Say dog, text, product or person, and the new one.`;
    if (swaps.length > MAX_SWAPS)
        return `At most ${MAX_SWAPS} changes at a time.`;
    for (const { what, to, pictured } of swaps) {
        if (!to?.trim() && !pictured)
            return what === "text" ? "What are the new words?" : `What does the new ${what} look like? Say it, or give a picture.`;
        if (to && to.length > SWAP_MAX)
            return `Say the new ${what} in at most ${SWAP_MAX} characters.`;
        if (what === "text" && pictured)
            return "New text is typed, not shown in a picture.";
        if (what === "text" && /[=-]>/.test(to) && !/\S\s*[=-]>\s*\S/.test(to))
            return `Give both the old and the new words: ${OLD_AND_NEW}.`;
    }
    const twice = SWAPPABLE.find((what) => what !== "text" && swaps.filter((swap) => swap.what === what).length > 1);
    if (twice)
        return `One new ${twice} at a time.`;
    const headlines = swaps.filter(({ what, to }) => what === "text" && !/[=-]>/.test(to)).length;
    return headlines > 1 ? `Only one of them can be the new headline. For the other words say which they replace: ${OLD_AND_NEW}.` : null;
}
