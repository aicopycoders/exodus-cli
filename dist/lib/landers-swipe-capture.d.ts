import { type SavedSwipe } from './landers-swipe-source.js';
import { type FollowOptions, type Job } from './landers-api.js';
export declare const swipeCaptureSwitches: {
    'swipe-capture': string[];
    'swipe-choices': string[];
};
export declare const swipeCaptureHelp = "  exodus landers swipe-capture URL --brand ID --request-key KEY [--product ID] [--brand-photos|--no-brand-photos] [--no-wait] [--timeout SECONDS] [--json]\n      [--source HTML-OR-ZIP-OR-FOLDER-OR-PDF] [--entry EXACT/PAGE.html]\nFor a blocked link, keep the URL and supply its saved page. HTML, ZIP or folder: 8 MB with its pictures. PDFs: 25 MB, up to 60 pages, selectable text.\nCapture a public page as a private reference. No remake is started. Omit --product to use the dashboard default. --no-brand-photos freezes the capture with no workspace product photos and no default product photo.\nUse 8\u2013100 letters, digits, underscores or hyphens for KEY. If interrupted, repeat the same command and key.";
export declare const swipeChoicesHelp = "  exodus landers swipe-choices CAPTURE_JOB [--json]\nList the possible choices for your saved reference in the active brand. This does not check the preview or start a remake.";
export type SwipeCaptureReceipt = Pick<Job, 'jobId' | 'status' | 'pageId' | 'versionId' | 'error' | 'errorCode'> & {
    sessionId: string;
    requestKey?: string;
};
export declare function runSwipeCapture(input: {
    workspaceId: string;
    sourceUrl: string;
    requestKey: string;
    productId?: string;
    omitBrandImages?: boolean;
    saved?: SavedSwipe;
    wait?: boolean;
}, pollOpts?: FollowOptions): Promise<SwipeCaptureReceipt>;
export declare function swipeCaptureCommand(sourceUrl: string | undefined, flags: Record<string, string | boolean>, pollOpts?: FollowOptions): Promise<string>;
export declare function swipeChoicesCommand(args: string[]): Promise<string>;
