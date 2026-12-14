export declare const ERROR_CODE_RE: RegExp;
export declare const JOB_ID_RE: RegExp;
export declare const NO_ANSWER_CODE = "NETWORK";
export interface ApiOutcome {
    status?: number;
    code?: string;
}
export interface LastApiOutcome {
    last: ApiOutcome | null;
    lastFailure: ApiOutcome | null;
    jobId: string | null;
}
export declare function recordApiAnswer(path: string, body: unknown, status: number, data: unknown): void;
export declare function recordApiNoAnswer(path: string, body: unknown): void;
export declare function getLastApiOutcome(): LastApiOutcome;
export declare function lastRequestFailedHard(outcome?: LastApiOutcome): boolean;
export declare function resetApiOutcomeForTest(): void;
