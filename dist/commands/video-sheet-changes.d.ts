import { type Connection } from "./video-sheet.js";
export type Impact = {
    dependents: string[];
    remake: string[];
    stays: string[];
    maxCents: number | null;
    estimateCents?: number | null;
};
export declare function sheetChange(verb: "depends" | "use", args: string[], ctx: Connection): Promise<import("./video-job-deps.ts").FlowResult>;
