import type { FlagOccurrence } from "./args.js";
import { type FlowResult } from "./swipe-ask.js";
import { type SwipeAdDeps } from "./swipe-door.js";
export { planSource, planSwipe, VALUE_FLAGS } from "./swipe-ask.js";
export { ADS_PATH, defaultSwipeAdDeps, resolveAd, type SwipeAdDeps } from "./swipe-door.js";
export declare const swipeAdHelp: string;
export declare function runSwipeAd(sub: "text" | "image" | "whole" | "add" | "result", ids: string[], typed: Record<string, string | boolean>, occurrences?: FlagOccurrence[], deps?: SwipeAdDeps): Promise<FlowResult>;
