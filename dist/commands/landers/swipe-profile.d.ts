export type CliSwipeDepthLevel = 'L1' | 'L2' | 'L3' | 'L4' | 'L5';
export type CliSwipeDepthSpec = {
    level: CliSwipeDepthLevel;
    number: 1 | 2 | 3 | 4 | 5;
    label: string;
    shortTag: string;
    holds: string;
    frees: string;
    copySummary: string;
    layoutSummary: string;
    imageSummary: string;
    keeps: string;
    changes: string;
};
export declare const CLI_SWIPE_DEPTH_LEVELS: readonly CliSwipeDepthLevel[];
export declare const CLI_DEFAULT_SWIPE_DEPTH_LEVEL: CliSwipeDepthLevel;
export type CliSwipePageKind = 'quiz' | 'advertorial' | 'vsl' | 'pdp' | 'checkout' | 'opt-in' | 'sales-page' | 'unknown';
export type CliCapturedQuizStep = {
    stepNumber: number;
    question: string;
    subtitle?: string;
    choices: string[];
    inputKind: 'choice' | 'multi-choice' | 'number' | 'text' | 'result';
    progressText?: string;
};
export type CliCapturedQuizFlow = {
    detected: true;
    stepCount: number;
    hasResultScreen: boolean;
    steps: CliCapturedQuizStep[];
    resultHeadline?: string;
    resultSummary?: string;
    capped?: boolean;
};
export type CliSwipeDetectedInputKind = 'top-n' | 'listicle' | 'quiz' | 'vsl' | 'pdp' | 'opt-in' | 'checkout' | 'editorial' | 'sales-page' | 'generic';
export type CliSwipeDetectedProfile = {
    inputKind: CliSwipeDetectedInputKind;
    detectedItemCount?: number;
    hasVideoPlayer?: boolean;
    hasCalendarLink?: boolean;
    hasOfferStack?: boolean;
    quizStepCount?: number;
    summaryLine: string;
};
export type CliSwipeRecommendedInput = {
    flag: string;
    placeholder: string;
    label: string;
    defaultValue?: number;
};
export type CliSwipeDynamicInputFlags = {
    picks?: string[];
    items?: number;
    questions?: number;
    outcomes?: number;
    videoUrl?: string;
    offerNote?: string;
    angle?: string;
};
export declare const CLI_SWIPE_PAGE_TYPE_LABELS: Readonly<Record<CliSwipePageKind, string>>;
export declare const CLI_SWIPE_LOCALHOST_ERROR = "Localhost or private network links can't be swiped directly. Pass a live public link \u2014 or use 'exodus landers iterate <pageId>' to remix a page already in Exodus.";
export declare const CLI_SWIPE_DIRECT_VIDEO_ERROR = "Paste a web page link, not a direct video or media file (like YouTube, TikTok, Vimeo, or .mp4).";
export declare function isCliDirectVideoOrMediaUrl(url: URL): boolean;
export declare function isCliPrivateOrLocalHost(hostname: string): boolean;
export declare function assertCliPublicSwipeUrl(rawUrl: string): void;
export declare function printableCliSwipeProfile(profile?: CliSwipeDetectedProfile | null): CliSwipeDetectedProfile | null;
export declare function formatCliSwipePageType(pageKind: CliSwipePageKind | string | undefined, quizFlow?: CliCapturedQuizFlow | null): string;
export declare function formatCliCapturedQuizFlowLines(quizFlow: CliCapturedQuizFlow | null | undefined): string[];
export declare function inferCliInputKind(profile?: CliSwipeDetectedProfile | null, pageKind?: CliSwipePageKind | string, quizFlow?: CliCapturedQuizFlow | null): CliSwipeDetectedInputKind;
