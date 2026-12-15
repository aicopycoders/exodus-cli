export declare const swipeCaptureSwitches: {
    'swipe-capture': string[];
    'swipe-choices': string[];
};
export declare const swipeCaptureHelp = "  exodus landers swipe-capture URL --brand ID --request-key KEY [--product ID] [--json]\nCapture a public page as a private reference. No remake is started. Omit --product to use the dashboard default.\nUse 8\u2013100 letters, digits, underscores or hyphens for KEY. If interrupted, repeat the same command and key.";
export declare const swipeChoicesHelp = "  exodus landers swipe-choices CAPTURE_JOB [--json]\nList the possible choices for your saved reference in the active brand. This does not check the preview or start a remake.";
export declare function swipeCaptureCommand(sourceUrl: string | undefined, flags: Record<string, string | boolean>): Promise<string>;
export declare function swipeChoicesCommand(args: string[]): Promise<string>;
