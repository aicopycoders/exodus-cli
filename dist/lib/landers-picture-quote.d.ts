import { type SavedCliImageModel } from './landers-model-flags.js';
import { buildSlotIdempotencyKey, buildSlotRequestBody, computePicturePlanHash, extractApiErrorMessage, LANDER_PICTURE_ASPECTS, LANDER_PICTURE_KIE_SLUGS, LANDER_PICTURE_KINDS, parsePictureSlotsSpec, resolveSafeOutFile } from './landers-picture-quote-io.js';
export { buildSlotIdempotencyKey, buildSlotRequestBody, computePicturePlanHash, extractApiErrorMessage, LANDER_PICTURE_ASPECTS, LANDER_PICTURE_KIE_SLUGS, LANDER_PICTURE_KINDS, parsePictureSlotsSpec, resolveSafeOutFile, };
export declare const pictureQuoteSwitches: {
    'picture-quote': string[];
};
export declare const pictureQuoteHelp = "  exodus landers picture-quote --spec SLOTS.json [--out DIR] [--brand ID] [--image-model auto|flare|nano-banana-pro|seedream] [--yes --max-spend USD --request-key KEY] [--timeout SECONDS] [--json]\n      Quote a batch of clean lander photography/editorial slots upfront with one clear dollar ceiling.\n      Generates nothing until --yes and a sufficient --max-spend are passed (zero ad-template chrome).\n      Downloads each finished picture directly to slot.outFile and saves picture-quote-progress.json after every slot.";
export type LanderPictureAspect = (typeof LANDER_PICTURE_ASPECTS)[number];
export type LanderPictureKind = (typeof LANDER_PICTURE_KINDS)[number];
export declare const LANDER_PICTURE_ROUTE_OVERHEAD_MICROS = 0;
export type LanderPictureSlotSpec = {
    id: string;
    kind: LanderPictureKind;
    prompt: string;
    aspect: LanderPictureAspect;
    outFile?: string;
    refs?: string[];
};
export type LanderPictureQuote = {
    imageModel: SavedCliImageModel;
    slotCount: number;
    perSlotMaxCostMicros: number;
    renderCapMicros: number;
    routeOverheadMicros: number;
    maxCostMicros: number;
    maxCostUsd: string;
    currency: 'USD';
    slots: Array<{
        id: string;
        kind: LanderPictureKind;
        aspect: LanderPictureAspect;
        maxCostMicros: number;
        outFile?: string;
    }>;
};
export type LanderPictureRunItem = {
    slotId: string;
    idempotencyKey: string;
    runId: string;
    dashboardUrl: string;
    aspect: LanderPictureAspect;
    model: string;
    imageModel: SavedCliImageModel;
    imageUrl?: string;
    outFile?: string;
    savedPath?: string;
    bytes?: number;
    sha256?: string;
    reused?: boolean;
};
export type PictureQuoteSlotProgress = {
    slotId: string;
    idempotencyKey: string;
    status: 'dispatched' | 'completed' | 'failed';
    runId?: string;
    dashboardUrl?: string;
    aspect: LanderPictureAspect;
    model: string;
    imageUrl?: string;
    outFile?: string;
    savedPath?: string;
    bytes?: number;
    sha256?: string;
    capMicros: number;
    updatedAt: string;
    error?: string;
};
export type PictureQuoteProgressLedger = {
    schemaVersion: 1;
    workspaceId?: string;
    requestKey: string;
    planHash: string;
    imageModel: SavedCliImageModel;
    maxSpendMicros: number;
    specPath: string;
    outRoot: string;
    updatedAt: string;
    slots: Record<string, PictureQuoteSlotProgress>;
};
export type LanderPictureQuoteResult = {
    started: false;
    quotedOnly: true;
    quote: LanderPictureQuote;
    confirmHint: string;
} | {
    started: true;
    quotedOnly: false;
    quote: LanderPictureQuote;
    requestKey: string;
    progressPath: string;
    runs: LanderPictureRunItem[];
};
export type SlotDispatchPayload = {
    workspaceId: string;
    engine: 'native' | 'ref-match';
    steering?: string;
    subject?: string;
    referenceImageIds?: string[];
    directPrompt: true;
    aspectRatio: LanderPictureAspect;
    variations: 1;
    name: string;
    model: string;
    imageModel: SavedCliImageModel;
    idempotencyKey: string;
    maxCostMicros: number;
    remainingMaxSpendMicros: number;
};
export type SlotPollStatus = {
    isTerminal?: boolean;
    status?: string;
    errorMessage?: string;
    images?: Array<{
        url: string;
    }>;
};
export declare function quoteLanderPictureSlots(slots: readonly LanderPictureSlotSpec[], imageModel?: SavedCliImageModel): LanderPictureQuote;
export type RunPictureQuoteOptions = {
    specPath: string;
    outDir?: string;
    brand?: string;
    imageModel?: string;
    yes?: boolean;
    maxSpendMicros?: number;
    requestKey?: string;
    timeoutMs?: number;
    dispatchSlot?: (payload: SlotDispatchPayload, slot: LanderPictureSlotSpec) => Promise<{
        runId: string;
        dashboardUrl?: string;
        imageUrl?: string;
    }>;
    pollRun?: (runId: string, timeoutMs: number) => Promise<SlotPollStatus>;
    downloadImage?: (url: string) => Promise<Uint8Array>;
    resolveWorkspaceId?: () => Promise<string>;
};
export declare function runPictureQuote(options: RunPictureQuoteOptions): Promise<LanderPictureQuoteResult>;
