export declare const imagePlanSwitches: {
    'image-plan-read': string[];
    'image-plan-open': string[];
    'image-plan-prepare': string[];
    'image-plan-resume': string[];
    'image-plan-choose': string[];
    'image-plan-steer': string[];
    'image-plan-confirm': string[];
};
export declare const imagePlanHelp = "  exodus landers build \u2026 --review-image-plan --request-key UUID [--max-spend USD --yes]\n      Plan First: one limit covers writing now and images after you approve the scenes.\n      Confirm with the exact quoted USD and the SAME key and setup. Practice builds cost $0.\n  exodus landers image-plan-steer PAGE --version VERSION --plan PLAN --picture 2 --scene \"A hiker drinks tea under a cedar.\"\n      Change one image's sentence. Use the returned version, plan and price to confirm.\n  exodus landers image-plan-steer PAGE --version VERSION --plan PLAN --selections 0,1,0\n      One option index per frame, in order. Read the returned version and plan before confirming.\n  exodus landers image-plan-confirm PAGE --version VERSION --plan PLAN --max-spend USD --request-key KEY --yes\n      Fill exactly this version. Reuse the same confirmation after a lost reply. After a failed fill, read the plan for a new missing-frame key and ceiling.\n  exodus landers image-plan-read PAGE --version BUILD_VERSION\n  exodus landers image-plan-open PAGE --version BUILD_VERSION --out NEW.html\n      Open the returned local file link to see the current saved frame. Private snapshot, not an export for publishing.\n      Checkout: inspect the measured mechanism diagram in its original private frame. A placement-only review cannot order an image.\n  exodus landers image-plan-prepare PAGE --version BUILD_VERSION --generate\n      Review Generate for the first warning sign or an eligible checkout diagram. Read both frame sizes and the freeze hash. Nothing is drawn yet.\n  exodus landers image-plan-confirm PAGE --version BUILD_VERSION --generate --freeze SHA256 --yes\n      Retry only with the same displayed hash. The result stays on the original page.\n  exodus landers image-plan-resume PAGE --version BUILD_VERSION\n      Resume only a previously authorized step whose delivery is unconfirmed. After checkout confirmation, open reports status, not the old blank frame.\n  exodus landers image-plan-prepare PAGE --version BUILD_VERSION\n      Instead, choose this path to supply your own PNG. The two paths cannot be mixed.\n  exodus landers image-plan-choose PAGE --version BUILD_VERSION --file MY.png --out NEW_CHOICE.json\n  exodus landers image-plan-confirm PAGE --version BUILD_VERSION --choice NEW_CHOICE.json --yes\n      Reuse this choice and unchanged PNG after a lost reply. Read/open with the original Build version to see the saved revision.";
type Flags = Record<string, string | boolean>;
type BuildReceipt = {
    jobId: string;
    requestKey: string;
    status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
    pageId?: string;
    versionId?: string;
    requiredMicros: number;
};
export declare function reviewedBuildQuote(choices: Record<string, unknown>, requestKey: string): Promise<{
    requestKey: string;
    standInOnly: boolean;
    requiredMicros: number;
} & {
    error?: string;
}>;
export declare function requestReviewedBuild(choices: Record<string, unknown>, flags: Flags): Promise<BuildReceipt & {
    error?: string;
}>;
export declare function imagePlanCommand(command: keyof typeof imagePlanSwitches, pageId: string | undefined, flags: Flags): Promise<string>;
export {};
