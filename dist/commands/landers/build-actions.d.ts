import type { FlagOccurrence } from "../../lib/args.js";
import * as api from "../../lib/landers-api.js";
import { type ApproveRetryOrder } from "../../lib/landers-retry.js";
import { type CliVariationChangePreset } from "./depth-and-mood.js";
export type Flags = Record<string, string | boolean>;
export declare function option(flags: Flags, key: string): string | undefined;
export declare function required(flags: Flags, key: string): string;
export declare function byId<T extends api.Item>(items: T[], id: string, label: string): T;
export declare function orderKey(flags: Flags): string;
export declare class QuotedLimit extends api.LandersCliError {
    readonly plan: {
        maxCostMicros: number;
        kind: string;
        count: number;
        templateId?: string;
        pageId?: string;
        mode?: string;
        swipeLevel?: string | number;
        versionId?: string;
        quoteId?: string;
        changePreset?: string;
    };
    constructor(message: string, meta: api.LandersCliErrorMeta, plan: {
        maxCostMicros: number;
        kind: string;
        count: number;
        templateId?: string;
        pageId?: string;
        mode?: string;
        swipeLevel?: string | number;
        versionId?: string;
        quoteId?: string;
        changePreset?: string;
    });
}
export declare function approve(order: ApproveRetryOrder, flags: Flags, guided: boolean, imageCount?: number): Promise<api.Job | undefined>;
export declare function report(job: api.Job, flags: Flags): void;
export declare function build(flags: Flags, guided: boolean, occurrences?: FlagOccurrence[], positionals?: string[]): Promise<{
    job: {
        jobId: string;
        status: "done";
        pageId: string;
        versionId: string;
        requestKey: string;
        requiredMicros: number;
    };
    workspaceId: string;
} | {
    job: {
        requestKey: string;
        requiredMicros: number;
        jobId: string;
        status: "queued" | "running" | "done" | "failed" | "cancelled";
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
        maxCostMicros?: number;
        actualCostMicros?: number;
        telemetryComparison?: unknown;
    } | {
        requestKey: string;
        requiredMicros: number;
        jobId: string;
        status: "queued" | "running" | "done" | "failed" | "cancelled";
        pageId?: string;
        versionId?: string;
        error?: string;
    };
    workspaceId: string;
} | {
    job: api.Job | undefined;
    workspaceId: string;
}>;
export declare function vary(workspaceId: string, pageId: string, versionId: string, direction: string, flags: Flags, guided: boolean, sections?: string[], changePreset?: CliVariationChangePreset): Promise<api.Job | undefined>;
export declare function runTemplatesCommand(flags: Flags): Promise<string>;
export declare function resultActions(workspaceId: string, job: api.Job): Promise<string | undefined>;
