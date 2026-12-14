import type { FlowResult, VideoDeps } from "./video-job-deps.js";
export declare const SWIPE_LIBRARY_PATH = "/api/v2/swipe-library?limit=200";
export declare const FIND_DEFAULT_LIMIT = 20;
export declare const FIND_MAX_LIMIT = 200;
export declare const FIND_USAGE = "  exodus video find [--brand \"<name>\"] [--limit <n>] [--json]\n    Your brand's mined competitor video ads (free). Pass any ad's id to video job prep --competitor-ad <id>.";
export interface CompetitorSwipeRow {
    _id: string;
    brandName?: string | null;
    format?: string | null;
    transcript?: string | null;
    bodyText?: string | null;
    headline?: string | null;
    ctaText?: string | null;
    imageUrl?: string | null;
    videoUrl?: string | null;
}
export declare function findCommand(args: readonly string[], deps: Pick<VideoDeps, "get">): Promise<FlowResult>;
export declare function runFindCommand(args: readonly string[], deps: Pick<VideoDeps, "get">): Promise<void>;
