import { CLOSENESS_FAULT, CLOSENESS_LEVELS, closenessFault } from "./video-job-ad.js";
import { type Parsed } from "./video-job-edit.js";
export { CLOSENESS_FAULT, CLOSENESS_LEVELS, closenessFault };
export declare const AUTHORITY_LEVELS: readonly ["says-it", "wears-it", "is-there"];
export declare function hasSwipeFlags(p: Parsed): boolean;
export declare function swipeOf(p: Parsed, readFile: (path: string) => string): Record<string, unknown> | string;
