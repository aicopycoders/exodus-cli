import type { Parsed } from "./video-job-edit.js";
export declare const MEGA_SWIPE_START = "exodus video mega-swipe start --ad-link \"<url>\" --product <productId>";
export declare const SWIPE_MOVED_LINE = "This way to swipe a video is closed. The new way runs in Claude Code: exodus video mega-swipe start --ad-link \"<url>\" --product <productId> (for a video file: --file <video>).";
export declare function swipeMoved(p: Parsed): string | null;
