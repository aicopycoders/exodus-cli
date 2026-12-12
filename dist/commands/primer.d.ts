export declare const helpText: string;
export declare function buildPrimer(submission: string, clock?: {
    sleep?: (ms: number) => Promise<void>;
    now?: () => number;
}): Promise<{
    primer: string;
    missing: string[];
}>;
export declare function run(flags: Record<string, string | boolean>): Promise<void>;
