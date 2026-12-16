export interface CliNoteWords {
    readonly title: string;
    readonly text: string;
}
export declare const CLI_NOTE_WORDS: Readonly<Record<string, CliNoteWords>>;
export declare const CLI_CHECK_FAULT_WORDS: Readonly<Record<string, CliNoteWords>>;
export type NoteJob = {
    state: string;
    wait: {
        reason: string;
    } | null;
};
export declare function jobNoteLine(note: {
    code: string;
    item: string;
    reason?: string;
    faults?: readonly string[];
}, canRetryWrite?: boolean, job?: NoteJob): string;
