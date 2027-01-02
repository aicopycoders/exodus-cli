export function swipeAdvice(source) {
    return `In Claude Code, use exodus video guide when Video Swipe is on, otherwise exodus video mega-swipe start ${source} --product <productId>.`;
}
export const SWIPE_START = swipeAdvice('(--ad-link "<url>" | --file <video>)');
export const SWIPE_MOVED_LINE = SWIPE_START;
const has = (p, names) => names.some((name) => p.flags.has(name));
export function swipeMoved(p) {
    if (has(p, ["top-ad", "competitor-ad", "video-file"]))
        return SWIPE_MOVED_LINE;
    if (!has(p, ["ad-link", "ad-library", "upload"]))
        return null;
    return p.flags.has("quote") && p.flags.has("request") ? null : SWIPE_MOVED_LINE;
}
