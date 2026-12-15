import { type CliCapturedQuizFlow, type CliSwipeDetectedProfile, type CliSwipeDynamicInputFlags, type CliSwipePageKind, type CliSwipeRecommendedInput } from "./swipe-profile.js";
export declare function resolveCliSwipeRecommendedInputs(profile?: CliSwipeDetectedProfile | null, pageKind?: CliSwipePageKind | string, quizFlow?: CliCapturedQuizFlow | null): CliSwipeRecommendedInput[];
export declare function formatCliSwipeDetectedProfileLines(detected?: CliSwipeDetectedProfile | null, recommendedInputs?: CliSwipeRecommendedInput[] | null, pageKind?: CliSwipePageKind | string, quizFlow?: CliCapturedQuizFlow | null): string[];
export declare function parseCliSwipeDynamicInputFlags(flags: Record<string, string | boolean>): CliSwipeDynamicInputFlags;
export declare function buildCliSwipeDynamicNotes(input: CliSwipeDynamicInputFlags, freeformNotes?: string): string;
