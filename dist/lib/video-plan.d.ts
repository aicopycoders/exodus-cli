export declare const speakerLabel: RegExp;
export declare function tooFast(item: {
    words: string;
    start: number;
    end: number;
}, sung: boolean): {
    count: number;
    seconds: number;
} | undefined;
export declare function withoutSpeakerNames(script?: string): string;
export declare function readPlan(plan: string): {
    shots: Record<string, string>[];
    voices: Map<string, string[]>;
    model: string | undefined;
    clips: (min: number) => {
        clip: string;
        span: number;
        seconds: number;
    }[];
};
