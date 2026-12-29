import { type BrandPicks } from './landers-brand-choices.js';
import { type SavedSwipe } from './landers-swipe-source.js';
import { type FollowOptions, type Job } from './landers-api.js';
export declare const swipeCaptureSwitches: {
    'swipe-capture': string[];
    'swipe-choices': string[];
};
export declare const swipeCaptureHelp = "  exodus landers swipe-capture LINK --brand ID --request-key KEY [--brand-photos|--no-brand-photos] [--no-wait] [--timeout SECONDS] [--json]\n      [--product ID_OR_NAME] [--persona ID_OR_NAME|none] [--mechanism ID_OR_NAME|none]\n      Use an ID or an exact name (case-insensitive). List choices with exodus landers brand-options.\n      Choose with flags or JSON, not both. Omit flags for the usual defaults.\n      [--source HTML-OR-ZIP-OR-FOLDER-OR-PDF] [--entry EXACT/PAGE.html]\nFor a blocked link, keep the link and supply its saved page. HTML, ZIP or folder: 8 MB with its images. PDFs: 25 MB, up to 60 pages, selectable text.\nCapture a public page as a private reference. No remake is started. --no-brand-photos excludes photos but keeps an explicit --product. Without either flag, the dashboard default applies.\nUse 8\u2013100 letters, digits, underscores or hyphens for KEY. If interrupted, repeat the same command and key.";
export declare const swipeChoicesHelp = "  exodus landers swipe-choices CAPTURE_JOB [--json]\nList the possible choices for your saved reference in the active brand. This does not check the preview or start a remake.";
export type SwipeCaptureReceipt = Pick<Job, 'jobId' | 'status' | 'pageId' | 'versionId' | 'error' | 'errorCode'> & {
    sessionId: string;
    requestKey?: string;
};
export declare function runSwipeCapture(input: BrandPicks & {
    workspaceId: string;
    sourceUrl: string;
    requestKey: string;
    omitBrandImages?: boolean;
    saved?: SavedSwipe;
    wait?: boolean;
}, pollOpts?: FollowOptions): Promise<SwipeCaptureReceipt>;
export declare function swipeCaptureCommand(sourceUrl: string | undefined, flags: Record<string, string | boolean>, pollOpts?: FollowOptions): Promise<string>;
export declare function swipeChoicesCommand(args: string[]): Promise<string>;
