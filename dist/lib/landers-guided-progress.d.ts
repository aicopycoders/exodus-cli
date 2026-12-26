export declare const guidedProgressSwitches: {
    'guided-follow': string[];
    'guided-accept': string[];
    'guided-step-quote': string[];
    'guided-step-confirm': string[];
};
export declare const guidedProgressHelp = "  exodus landers guided-follow SESSION --brand ID [--request-key UUID] [--out VIEW] [--json]\n  exodus landers guided-accept --view VIEW --yes [--json]\n  exodus landers guided-step-quote --view VIEW --step write|rewrite|finish --request-key NEW_UUID --out QUOTE [--image-model auto|flare|nano-banana-pro|seedream] [--json]\n      For rewrite, also supply --slice ID --instruction TEXT (up to 2,000 characters).\n  exodus landers guided-step-confirm --quote QUOTE --yes --max-spend USD [--json]\nFollow opens your current saved draft; pass a request key to read that exact receipt instead. Approve saves just this candidate, without starting work.\nAfter approval, follow the same request again for the accepted revision. Only finish funds the template\u2019s optional pictures.\nIf confirmation is interrupted, guided-follow reads the original request without sending it. To resume that exact attempt,\nrepeat guided-step-confirm with its saved quote and spending limit. Never choose a new request key to retry it.";
export type GuidedProgressPin = {
    revision: number;
    manifestHash: string;
    candidateHash: string | null;
    fileHash: string;
    partId: string | null;
};
type Source = {
    workspaceId: string;
    sessionId: string;
    requestKey: string;
};
type Label = {
    id: string;
    name: string;
};
export type GuidedStepReceipt = Source & {
    status: string;
    attempt: number;
    actualCostMicros: number;
    maxCostMicros?: number;
    jobId: string;
    error?: string;
    notice?: string;
    page: {
        pageId: string;
        versionId: string;
    } | null;
    draft: {
        pin: GuidedProgressPin;
        parts: (Label & {
            state: 'accepted' | 'skipped' | 'current' | 'waiting';
        })[];
        candidate: {
            text: string;
            slices: Label[];
        } | null;
        legacyPictureSlots: number;
        imageModel?: 'auto' | import('./landers-model-flags.js').CliImageModel;
        standInOnly: boolean;
    } | null;
};
type Flags = Record<string, string | boolean>;
export declare function guidedProgressCommand(command: keyof typeof guidedProgressSwitches, sessionId: string | undefined, flags: Flags): Promise<string>;
export {};
