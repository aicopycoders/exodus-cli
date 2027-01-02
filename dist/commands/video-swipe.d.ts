import type { FlowResult } from "./video-job-deps.js";
import { type SwipeDeps } from "./video-swipe-files.js";
import { type ReviewFields } from "./video-swipe-files.js";
import { modelNames, resolutions, type DirectedFields } from "./video-swipe-files.js";
import { type SheetCopy } from "./script-sheet.js";
import { type Input } from "./video-swipe-args.js";
export type { SwipeDeps };
export declare function start(p: Input, deps: SwipeDeps, requestId: string, formats: string[]): Promise<{
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script: string;
    mode: string;
    formats: string[];
    draftId: string;
    productId?: undefined;
    op: string;
    requestId: string;
} | {
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script?: undefined;
    mode: string;
    formats: string[];
    draftId: string;
    productId?: undefined;
    op: string;
    requestId: string;
} | {
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script: string;
    mode: string;
    formats: string[];
    productId: string;
    draftId?: undefined;
    op: string;
    requestId: string;
} | {
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script?: undefined;
    mode: string;
    formats: string[];
    productId: string;
    draftId?: undefined;
    op: string;
    requestId: string;
} | {
    ad: {
        from: string;
        url: string;
        sourceId?: undefined;
        swipeAdId?: undefined;
        breakdownId?: undefined;
    };
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script: string;
    mode: string;
    formats: string[];
    draftId: string;
    productId?: undefined;
    op: string;
    requestId: string;
} | {
    ad: {
        from: string;
        url: string;
        sourceId?: undefined;
        swipeAdId?: undefined;
        breakdownId?: undefined;
    };
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script?: undefined;
    mode: string;
    formats: string[];
    draftId: string;
    productId?: undefined;
    op: string;
    requestId: string;
} | {
    ad: {
        from: string;
        url: string;
        sourceId?: undefined;
        swipeAdId?: undefined;
        breakdownId?: undefined;
    };
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script: string;
    mode: string;
    formats: string[];
    productId: string;
    draftId?: undefined;
    op: string;
    requestId: string;
} | {
    ad: {
        from: string;
        url: string;
        sourceId?: undefined;
        swipeAdId?: undefined;
        breakdownId?: undefined;
    };
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script?: undefined;
    mode: string;
    formats: string[];
    productId: string;
    draftId?: undefined;
    op: string;
    requestId: string;
} | {
    ad: {
        storageId: string;
        receiptId: string;
        sha256: string;
        from: string;
        fileName: string;
        url?: undefined;
        sourceId?: undefined;
        swipeAdId?: undefined;
        breakdownId?: undefined;
    };
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script: string;
    mode: string;
    formats: string[];
    draftId: string;
    productId?: undefined;
    op: string;
    requestId: string;
} | {
    ad: {
        storageId: string;
        receiptId: string;
        sha256: string;
        from: string;
        fileName: string;
        url?: undefined;
        sourceId?: undefined;
        swipeAdId?: undefined;
        breakdownId?: undefined;
    };
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script?: undefined;
    mode: string;
    formats: string[];
    draftId: string;
    productId?: undefined;
    op: string;
    requestId: string;
} | {
    ad: {
        storageId: string;
        receiptId: string;
        sha256: string;
        from: string;
        fileName: string;
        url?: undefined;
        sourceId?: undefined;
        swipeAdId?: undefined;
        breakdownId?: undefined;
    };
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script: string;
    mode: string;
    formats: string[];
    productId: string;
    draftId?: undefined;
    op: string;
    requestId: string;
} | {
    ad: {
        storageId: string;
        receiptId: string;
        sha256: string;
        from: string;
        fileName: string;
        url?: undefined;
        sourceId?: undefined;
        swipeAdId?: undefined;
        breakdownId?: undefined;
    };
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script?: undefined;
    mode: string;
    formats: string[];
    productId: string;
    draftId?: undefined;
    op: string;
    requestId: string;
} | {
    ad: {
        from: string;
        sourceId: string;
        url?: undefined;
        swipeAdId?: undefined;
        breakdownId?: undefined;
    };
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script: string;
    mode: string;
    formats: string[];
    draftId: string;
    productId?: undefined;
    op: string;
    requestId: string;
} | {
    ad: {
        from: string;
        sourceId: string;
        url?: undefined;
        swipeAdId?: undefined;
        breakdownId?: undefined;
    };
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script?: undefined;
    mode: string;
    formats: string[];
    draftId: string;
    productId?: undefined;
    op: string;
    requestId: string;
} | {
    ad: {
        from: string;
        sourceId: string;
        url?: undefined;
        swipeAdId?: undefined;
        breakdownId?: undefined;
    };
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script: string;
    mode: string;
    formats: string[];
    productId: string;
    draftId?: undefined;
    op: string;
    requestId: string;
} | {
    ad: {
        from: string;
        sourceId: string;
        url?: undefined;
        swipeAdId?: undefined;
        breakdownId?: undefined;
    };
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script?: undefined;
    mode: string;
    formats: string[];
    productId: string;
    draftId?: undefined;
    op: string;
    requestId: string;
} | {
    ad: {
        from: string;
        swipeAdId: string;
        url?: undefined;
        sourceId?: undefined;
        breakdownId?: undefined;
    };
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script: string;
    mode: string;
    formats: string[];
    draftId: string;
    productId?: undefined;
    op: string;
    requestId: string;
} | {
    ad: {
        from: string;
        swipeAdId: string;
        url?: undefined;
        sourceId?: undefined;
        breakdownId?: undefined;
    };
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script?: undefined;
    mode: string;
    formats: string[];
    draftId: string;
    productId?: undefined;
    op: string;
    requestId: string;
} | {
    ad: {
        from: string;
        swipeAdId: string;
        url?: undefined;
        sourceId?: undefined;
        breakdownId?: undefined;
    };
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script: string;
    mode: string;
    formats: string[];
    productId: string;
    draftId?: undefined;
    op: string;
    requestId: string;
} | {
    ad: {
        from: string;
        swipeAdId: string;
        url?: undefined;
        sourceId?: undefined;
        breakdownId?: undefined;
    };
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script?: undefined;
    mode: string;
    formats: string[];
    productId: string;
    draftId?: undefined;
    op: string;
    requestId: string;
} | {
    ad: {
        from: string;
        breakdownId: string;
        url?: undefined;
        sourceId?: undefined;
        swipeAdId?: undefined;
    };
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script: string;
    mode: string;
    formats: string[];
    draftId: string;
    productId?: undefined;
    op: string;
    requestId: string;
} | {
    ad: {
        from: string;
        breakdownId: string;
        url?: undefined;
        sourceId?: undefined;
        swipeAdId?: undefined;
    };
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script?: undefined;
    mode: string;
    formats: string[];
    draftId: string;
    productId?: undefined;
    op: string;
    requestId: string;
} | {
    ad: {
        from: string;
        breakdownId: string;
        url?: undefined;
        sourceId?: undefined;
        swipeAdId?: undefined;
    };
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script: string;
    mode: string;
    formats: string[];
    productId: string;
    draftId?: undefined;
    op: string;
    requestId: string;
} | {
    ad: {
        from: string;
        breakdownId: string;
        url?: undefined;
        sourceId?: undefined;
        swipeAdId?: undefined;
    };
    resolution?: string | undefined;
    model?: string | undefined;
    tools: boolean;
    script?: undefined;
    mode: string;
    formats: string[];
    productId: string;
    draftId?: undefined;
    op: string;
    requestId: string;
}>;
type Picks = {
    styleId?: string;
    typeId?: string;
};
export declare function pickIds(order?: Picks): {
    typeId?: string | undefined;
    styleId?: string | undefined;
};
export declare function pickLabel(order: Picks): string;
export interface Result extends DirectedFields {
    job: ReviewFields & {
        id: string;
        product: string;
        mode: string;
        formats: string[];
        reference?: string;
        revision: number;
        render?: {
            model: keyof typeof modelNames;
            resolution: typeof resolutions[number];
            tools?: true;
        };
        script?: string;
        scriptApproved: boolean;
        previewApproved: boolean;
        voiceRoles?: true;
        artifacts: {
            styleId?: string;
            typeId?: string;
            copy?: SheetCopy;
            id: string;
            kind: string;
            name: string;
            version: number;
            refs: string[];
            instrumental?: true;
            text?: string;
            url?: string;
            state?: string;
        }[];
    };
    budget: {
        maxCents: number;
        approved: boolean;
        spentCents: number;
        estimatedVoiceCents?: number;
        heldCents: number;
        remainingCents: number;
    };
    filmRates?: {
        perClipCents: number;
        perSecondCents: number;
    };
    generation?: "on" | "off";
    voiceDesign?: "on" | "off";
    problems?: {
        id: string;
        reason: string;
    }[];
    pending: {
        styleId?: string;
        typeId?: string;
        id: string;
        kind: string;
        name: string;
    }[];
    page: string;
    quoteId?: string;
    expiresAt?: number;
    estimateCents?: number;
    additionalCents?: number;
}
export declare function publicView(result: Result): Result;
export declare function swipeCommand(args: readonly string[], deps: SwipeDeps): Promise<FlowResult>;
