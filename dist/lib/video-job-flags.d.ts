export declare const VIDEO_JOB_VALUE_FLAGS: Set<string>;
export declare const MAX_JOB_NAME_CHARS = 120;
export declare const MAX_JOB_NOTES_CHARS = 2000;
export declare const INVALID_QUOTE_MESSAGE = "That quote id is not valid. Run the command without --quote to get a fresh quote.";
export declare const UPLOAD_REF_HELP_MESSAGE = "--upload takes the id of an uploaded video's ad read, not a file path or URL. Upload the video in the dashboard at Video \u2192 Ad breakdowns \u2192 New breakdown (/video/breakdowns/new), wait until it is read, then pass the id at the end of its page link to --upload.";
export declare function nameFault(name: string): string | null;
export declare function notesFault(notes: string | undefined): string | null;
export declare function quoteFlagFault(raw: string | undefined): string | null;
export declare function uploadRefFault(ref: string | undefined): string | null;
export declare const VIDEO_TIER_CLI: readonly ["light", "ultra"];
export declare function videoModelFlagFault(videoModel: string | undefined, tier: string | undefined, modelIds: readonly string[]): string | null;
export declare function videoModelBody(videoModel: string | undefined, tier: string | undefined): {
    videoModel?: string;
    videoTier?: string;
};
