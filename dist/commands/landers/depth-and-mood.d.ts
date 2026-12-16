import { type CliAdInFrontSpec } from "../../lib/landers-ad-in-front.js";
import type { LanderVisualMood } from "../../lib/landers-publish.js";
import { type CliSwipeDepthLevel, type CliSwipeDepthSpec, type CliSwipeDetectedProfile } from "./swipe-profile.js";
export declare const CLI_SWIPE_DEPTH_SPECS: Readonly<Record<CliSwipeDepthLevel, CliSwipeDepthSpec>>;
export declare function formatCliSwipeDepthHolds(spec: CliSwipeDepthSpec, profile?: CliSwipeDetectedProfile | null): string;
export declare const CLI_VARIATION_CHANGE_PRESETS: {
    readonly angle: "Angle: rewrite the hero hook, lead story, and core direct-response argument from a fresh, distinct angle for this audience.";
    readonly 'new-angle': "New Angle: rewrite the hero hook, lead story, and core direct-response argument from a fresh, distinct angle for this audience.";
    readonly headlines: "Write new headlines and subheadings. Keep the rest of the page as it is.";
    readonly images: "Generate fresh, scroll-stopping images. Keep the copy as it is.";
    readonly pictures: "Use different pictures. Keep the words as they are.";
    readonly 'headlines-images': "Write new headlines and subheadings, and generate fresh images. Keep the rest of the page as it is.";
    readonly both: "Write new headlines and subheadings, and use different pictures. Keep the rest of the page as it is.";
    readonly 'visual-refresh': "Visual Refresh: refresh the visual aesthetic, section pacing, and imagery for a stronger scroll-stopping look while preserving our offer and links.";
    readonly 'match-ads': "Match My Ads: align the hero headline, opening hook, and lead promise tightly with our winning ad angle while keeping the rest of the page structure intact.";
    readonly 'fix-weak-spot': "Fix Weak Spot: audit and strengthen the weakest persuasion section — sharpen the mechanism proof, objection handling, and CTA urgency.";
};
export type CliVariationChangePreset = keyof typeof CLI_VARIATION_CHANGE_PRESETS;
export type CliVisualMood = LanderVisualMood | 'warm-lifestyle';
export declare const CLI_QUIZ_DEFAULT_QUESTIONS: Readonly<Record<string, number>>;
export declare function normalizeCliSwipeDepth(raw: string): CliSwipeDepthLevel | undefined;
export declare function parseCliSwipeLevelFlags(flags: Record<string, string | boolean>): {
    swipeLevel?: CliSwipeDepthLevel;
    level?: 'rhythm' | 'new-angle';
};
export declare function parseCliVisualMood(raw: string | undefined): CliVisualMood | undefined;
export declare function parseIntFlag(raw: string | undefined, flagName: string, min: number, max: number): number | undefined;
export declare function parseCliVariationChange(raw: string | undefined): CliVariationChangePreset | undefined;
export declare function buildCliVariationInstruction(input: {
    changePreset?: CliVariationChangePreset;
    direction?: string;
    notes?: string;
}): string;
export declare function formatCliAdInFrontBridgeNote(ad: CliAdInFrontSpec | null | undefined): string;
export declare function appendCliAdInFrontBridgeNote(existing: string | undefined, ad: CliAdInFrontSpec | null | undefined, maxLength?: number): string | undefined;
