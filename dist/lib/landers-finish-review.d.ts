export declare const finishReviewSwitches: {
    tidy: string[];
    'visual-review': string[];
};
export declare const finishReviewHelp = "  exodus landers tidy PAGE --version ID [--request-key UUID | --result UUID] [--json]\n      Tidy the current version for free. --result reads that request without starting work.\n  exodus landers visual-review PAGE --version ID [--screenshot NEW.png | --capture --yes --max-spend USD [--request-key UUID]] [--json]\n      Read the latest saved visual review or save the available phone screenshot. Only --capture buys a new review.";
export type VisualReport = {
    mode: 'stand-in' | 'live';
    decision: 'ship' | 'fix' | null;
    message: string;
    findings: {
        change: string;
        impact: 'high' | 'medium' | 'low';
        viewport: string;
    }[];
};
export declare function runFinishReviewCommand(command: keyof typeof finishReviewSwitches, workspaceId: string, pageId: string, flags: Record<string, string | boolean>, parseUsdMicros: (usd: string) => number): Promise<string>;
