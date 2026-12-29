export type Item = {
    id: string;
    name: string;
    slug?: string;
};
export type Brand = Item & {
    products: Item[];
    personas?: Item[];
    mechanisms?: Item[];
};
export type Ask = {
    label: string;
    field: string;
    secondary?: boolean;
} & ({
    kind: 'quiz-count';
    range: {
        min: number;
        max: number;
        default: number;
    };
    presets?: readonly number[];
} | {
    kind: 'quiz-outcomes';
    range: {
        min: number;
        max: number;
        default: number;
    };
    presets?: readonly number[];
} | {
    kind: 'calc-metric';
    maxLength: number;
    placeholder?: string;
    hint?: string;
} | {
    kind: 'choice';
    choices: {
        value: string;
        label: string;
    }[];
} | {
    kind: 'count';
    range: {
        min: number;
        max: number;
        default: number;
    };
    presets?: readonly number[];
} | {
    kind: 'five-picks';
    lines: number;
    maxLength: number;
} | {
    kind: 'picture';
    upload: {
        ask: string;
    };
} | {
    kind: 'real-input';
    input: string;
    hint?: string;
    maxLength: number;
} | {
    kind: 'video';
    maxLength: number;
});
export type Template = Item & {
    ask: Ask | null;
    imageCapacity?: {
        pictureCount: number;
        drawsByCount?: Record<number, number>;
    };
    asks?: Ask[];
    hasDecline?: boolean;
    options?: {
        min: number;
        max: number;
        slots: {
            id: string;
            label: string;
        }[];
    };
    capture?: {
        fields: string[];
        consent: boolean;
    };
    media?: {
        delayedReveal: boolean;
        textTwin: boolean;
    };
    realInputs?: {
        name: string;
        label: string;
        type?: string;
        maxLength: number;
        hint?: string;
    }[];
};
type Catalog = {
    forms: (Item & {
        term: string;
        templates: Template[];
    })[];
};
type Context = {
    workspaceId: string;
    brands: Brand[];
};
type Quote = {
    quoteToken: string;
    maxCostMicros: number;
    currency: 'USD';
    standInOnly?: true;
};
export type Job = {
    jobId: string;
    status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
    notReady?: string;
    completionNotice?: string;
    progress?: string;
    error?: string;
    errorCode?: string;
    pageId?: string;
    pageIds?: string[];
    versionId?: string;
    pendingImagePlan?: boolean;
    routeId?: string;
    requestKey?: string;
    maxCostMicros?: number;
    actualCostMicros?: number;
    telemetryComparison?: unknown;
};
export declare const DEFAULT_FOLLOW_TIMEOUT_SECONDS = 1500;
export declare const DEFAULT_FOLLOW_MAX_RETRIES = 5;
export type LandersCliErrorMeta = {
    code?: string;
    errorCode?: string;
    jobId?: string;
    requestKey?: string;
    httpStatus?: number;
};
export declare class LandersCliError extends Error {
    readonly code?: string;
    readonly errorCode?: string;
    readonly jobId?: string;
    readonly requestKey?: string;
    readonly httpStatus?: number;
    constructor(message: string, meta?: LandersCliErrorMeta);
}
export declare function parseTimeoutSeconds(raw: string | boolean | undefined): number | undefined;
export type KeyBrand = {
    activeBrandOverride?: string;
};
export type FollowOptions = KeyBrand & {
    timeoutMs?: number;
    pollIntervalMs?: number;
    maxTransientRetries?: number;
    retryBaseDelayMs?: number;
    sleepFn?: (ms: number) => Promise<void>;
    nowFn?: () => number;
};
export declare function followOptionsFromFlags(flags: Record<string, string | boolean>, base?: KeyBrand): FollowOptions;
export declare function isTransientPollStatus(status: number): boolean;
export declare const context: (options?: KeyBrand) => Promise<Context>;
export declare const catalog: () => Promise<Catalog>;
export declare const status: (id: string, options?: KeyBrand) => Promise<Job>;
export declare const versions: (pageId: string) => Promise<{
    pageId: string;
    parentPageId?: string;
    currentVersionId: string | null;
    versions: {
        id: string;
        sequence: number;
    }[];
}>;
type DownloadReply = {
    url: string;
    filename: string;
} | {
    jobId: string;
    status: Job['status'];
} | {
    kind: 'replace-prep';
    requestKey: string;
    reason: 'failed' | 'cancelled' | 'superseded';
};
export declare const download: (body: {
    workspaceId: string;
    pageId: string;
    versionId: string;
    requestKey: string;
}) => Promise<DownloadReply>;
export declare function quote(order: object, options?: KeyBrand): Promise<Quote>;
export declare const start: (workspaceId: string, requestKey: string, { quoteToken, maxCostMicros }: Quote, options?: KeyBrand) => Promise<Job>;
export declare function links(job: Job): string[];
export declare function follow(jobId: string, options?: FollowOptions): Promise<Job>;
export {};
