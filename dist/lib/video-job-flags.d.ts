export declare const VIDEO_JOB_VALUE_FLAGS: Set<string>;
export declare const MAX_JOB_NAME_CHARS = 120;
export declare const MAX_JOB_NOTES_CHARS = 2000;
export declare const INVALID_QUOTE_MESSAGE = "That quote id is not valid. Run the command without --quote to get a fresh quote.";
export declare const UPLOAD_REF_HELP_MESSAGE = "--upload takes the breakdown id of an uploaded video, not a file path or URL. Upload the video in the dashboard at Video \u2192 Breakdowns (/video/breakdowns/new), wait for the breakdown to finish, then pass its breakdown id to --upload.";
export declare function nameFault(name: string): string | null;
export declare function notesFault(notes: string | undefined): string | null;
export declare function quoteFlagFault(raw: string | undefined): string | null;
export declare function uploadRefFault(ref: string | undefined): string | null;
