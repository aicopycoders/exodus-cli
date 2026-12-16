export interface JobPlanDraft {
    version: number;
    cuts: Array<{
        cut: number;
        lineId: string | null;
        action: string | null;
        product: boolean;
        flags: Array<{
            reason: string;
            evidence: string | null;
        }>;
        safe?: string;
    }>;
    lines: Array<{
        lineId: string;
        speaker: string;
        text: string;
    }>;
    notes?: string;
    scriptEditable: boolean;
    repairs: number[];
    needsPlanner: boolean;
}
export interface JobPlanStop {
    cut: number;
    reason: string;
    term?: string | null;
    picture: string | null;
    lineId: string | null;
    lines: Array<{
        lineId: string;
        speaker: string;
        text: string;
    }>;
    draft?: JobPlanDraft;
}
export declare function planStopLines(stop: JobPlanStop, head?: string): string[];
export declare function draftNextLine(jobId: string, draft: JobPlanDraft, press: string): string | null;
