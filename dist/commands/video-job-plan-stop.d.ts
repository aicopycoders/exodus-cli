export interface JobPlanStop {
    cut: number;
    reason: string;
    picture: string | null;
    lineId: string | null;
    lines: Array<{
        lineId: string;
        speaker: string;
        text: string;
    }>;
}
export declare function planStopLines(stop: JobPlanStop, head?: string): string[];
