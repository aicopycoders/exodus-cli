export declare const FEEDBACK_PATH = "/api/v2/feedback";
export interface FeedbackCredentials {
    apiUrl: string;
    apiKey: string;
}
export type FeedbackPostResult = {
    ok: true;
    status: number;
    id?: string;
} | {
    ok: false;
    reason: "no_route" | "rate_limited" | "rejected" | "timeout" | "network";
    status?: number;
    message?: string;
};
export interface PostFeedbackOptions {
    fetchFn?: typeof fetch;
    timeoutMs: number;
    version?: string;
    activeBrand?: string | null;
    signal?: AbortSignal;
    unrefTimer?: boolean;
    root?: string;
    env?: Record<string, string | undefined>;
}
export declare function postFeedback(creds: FeedbackCredentials, body: Record<string, unknown>, opts: PostFeedbackOptions): Promise<FeedbackPostResult>;
