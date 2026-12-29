import type { SavedCliImageModel } from './landers-model-flags.js';
import type { LanderPictureAspect, LanderPictureSlotSpec, PictureQuoteProgressLedger, SlotDispatchPayload, SlotPollStatus } from './landers-picture-quote.js';
export declare const LANDER_PICTURE_ASPECTS: readonly ["1:1", "16:9", "9:16", "4:3", "3:4", "4:5", "3:2", "2:3"];
export declare const LANDER_PICTURE_KINDS: readonly ["packshot", "editorial", "lifestyle", "diagram", "portrait", "texture"];
export declare const LANDER_PICTURE_KIE_SLUGS: Readonly<Record<Exclude<SavedCliImageModel, 'auto'>, {
    t2i: string;
    i2i: string;
}>>;
export declare function pricedPictureModel(model: SavedCliImageModel): Exclude<SavedCliImageModel, 'auto'>;
export declare function cliPicturePriceMicros(model: SavedCliImageModel, references: number): number;
export declare function pictureOrderModel(model: SavedCliImageModel, references: number): string;
export declare function isPlainObject(v: unknown): v is Record<string, unknown>;
export declare function extractApiErrorMessage(data: unknown, fallback: string): string;
export declare function computePicturePlanHash(slots: readonly LanderPictureSlotSpec[], imageModel: SavedCliImageModel): string;
export declare function buildSlotIdempotencyKey(requestKey: string, slotId: string): string;
export declare function resolveSafeOutFile(outRoot: string, rawOutFile: string): string;
export declare function parsePictureSlotsSpec(raw: unknown): LanderPictureSlotSpec[];
export declare function directPictureAspect(aspect: LanderPictureAspect, model: SavedCliImageModel): LanderPictureAspect;
export declare function buildSlotRequestBody(slot: LanderPictureSlotSpec, meta: {
    workspaceId: string;
    imageModel: SavedCliImageModel;
    requestKey: string;
    perSlotCapMicros: number;
    remainingCapMicros: number;
}): SlotDispatchPayload;
export declare function defaultDownloadImage(rawUrl: string): Promise<Uint8Array>;
export declare function defaultPollRun(runId: string, timeoutMs: number): Promise<SlotPollStatus>;
export declare function persistLedger(progressPath: string, ledger: PictureQuoteProgressLedger): Promise<void>;
export declare function loadExistingLedger(progressPath: string, requestKey: string): Promise<PictureQuoteProgressLedger | null>;
