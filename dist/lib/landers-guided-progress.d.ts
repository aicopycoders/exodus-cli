export declare const guidedProgressSwitches: {
    'guided-follow': string[];
    'guided-accept': string[];
    'guided-step-quote': string[];
    'guided-step-confirm': string[];
    'guided-finish': string[];
};
export declare const guidedProgressHelp: string;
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
