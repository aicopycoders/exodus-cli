export declare function looksLikeVideoFile(bytes: Uint8Array): boolean;
export declare const WORKFLOW_FILE_HEAD_BYTES: number;
export declare const workflowFileNeedsWholeFile: (mime: string) => boolean;
export declare function workflowFileMatches(bytes: Uint8Array, mime: string, whole: boolean): boolean;
