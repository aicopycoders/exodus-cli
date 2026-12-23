export const MEGA_SWIPE_START = 'exodus video mega-swipe start --ad-link "<url>" --product <productId>';
export const SWIPE_MOVED_LINE = `This way to swipe a video is closed. The new way runs in Claude Code: ${MEGA_SWIPE_START} (for a video file: --file <video>).`;
const has = (p, names) => names.some((name) => p.flags.has(name));
export function swipeMoved(p) {
    if (has(p, ["top-ad", "competitor-ad", "video-file"]))
        return SWIPE_MOVED_LINE;
    if (!has(p, ["ad-link", "ad-library", "upload"]))
        return null;
    return p.flags.has("quote") && p.flags.has("request") ? null : SWIPE_MOVED_LINE;
}
