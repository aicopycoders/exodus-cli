/**
 * Video swipes moved to `exodus video mega-swipe`: `exodus video job prep` starts films from a format only. The flags of
 * the old swipe stay, and each one says where the swipe is now, before anything is sent. The server refuses them too
 * (`convex/lib/videoJobs/swipeMoved.ts`), for the CLIs from before the move.
 */
import type { Parsed } from "./video-job-edit.js";

export const MEGA_SWIPE_START = 'exodus video mega-swipe start --ad-link "<url>" --product <productId>';

/** The server's sentence without its advice to update: this CLI has the command (held equal by video-job-moved.test.ts). */
export const SWIPE_MOVED_LINE = `This way to swipe a video is closed. The new way runs in Claude Code: ${MEGA_SWIPE_START} (for a video file: --file <video>).`;

const has = (p: Parsed, names: readonly string[]) => names.some((name) => p.flags.has(name));

/**
 * The sentence for a `prep` that names an ad, or null. A press sent again (--quote with --request) goes to the server,
 * which finds the job that the same press made before the move. A printed press names their ad by its link or its read.
 */
export function swipeMoved(p: Parsed): string | null {
  if (has(p, ["top-ad", "competitor-ad", "video-file"])) return SWIPE_MOVED_LINE;
  if (!has(p, ["ad-link", "ad-library", "upload"])) return null;
  return p.flags.has("quote") && p.flags.has("request") ? null : SWIPE_MOVED_LINE;
}
