import * as api from './landers-api.js';
export type RequestKeyJob = {
    jobId: string;
    kind: string;
    status: api.Job['status'];
    dispatched: boolean;
    pageId?: string;
    basePageId?: string;
    versionId?: string;
    sourceVersionId?: string;
    error?: string;
    errorCode?: string;
    notReady?: string;
    pageIds?: string[];
    routeId?: string;
    writerModel?: string | null;
    modelOverrides?: {
        writerModel?: string;
        imageModel?: string;
    } | null;
    command?: {
        kind?: string;
        templateId?: string;
        sourceUrl?: string;
        mode?: string;
        scope?: string;
    };
};
export type ExpectedRetryOrder = {
    kind: 'remake';
    pageId: string;
    versionId?: string;
    writerModel?: string;
    imageModel?: string;
    mode?: string;
} | {
    kind: 'iterate';
    pageId: string;
    versionId?: string;
    writerModel?: string;
    imageModel?: string;
    scope?: 'page' | 'slices';
} | {
    kind: 'build';
    templateId?: string;
    writerModel?: string;
    imageModel?: string;
};
export declare function isAlreadyAdmittedMessage(status: number | undefined, message: string | undefined): boolean;
export declare function isAlreadyAdmittedError(err: unknown): boolean;
export declare function isSwipeOpenAlreadyAdmitted(status: number | undefined, message: string | undefined): boolean;
export type ApproveRetryOrder = {
    workspaceId: string;
    requestKey: string;
    kind?: string;
    pageId?: string;
    versionId?: string;
    templateId?: string;
    sections?: string[];
    writerModel?: string;
    imageModel?: string;
};
export declare function expectedRetryOrder(order: ApproveRetryOrder): ExpectedRetryOrder | null;
export declare function lookupJobByRequestKey(lookupKey: string, displayKey: string, expected: ExpectedRetryOrder): Promise<RequestKeyJob | null>;
export declare function resumeAdmittedOrder(order: ApproveRetryOrder, err: unknown, opts: {
    explicitKey: boolean;
    wait: boolean;
    followOpts: api.FollowOptions;
    maxCostMicros?: number;
}): Promise<(api.Job & {
    resumed?: true;
}) | null>;
