export type Item = {
    id: string;
    name: string;
};
export type Brand = Item & {
    products: Item[];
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
};
export type Job = {
    jobId: string;
    status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
    notReady?: string;
    progress?: string;
    error?: string;
    pageId?: string;
    pageIds?: string[];
    versionId?: string;
    routeId?: string;
};
type KeyBrand = {
    activeBrandOverride: '';
};
export declare const context: (options?: KeyBrand) => Promise<Context>;
export declare const catalog: () => Promise<Catalog>;
export declare const status: (id: string, options?: KeyBrand) => Promise<Job>;
export declare const versions: (pageId: string) => Promise<{
    pageId: string;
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
export declare function follow(jobId: string, options?: KeyBrand): Promise<Job>;
export {};
