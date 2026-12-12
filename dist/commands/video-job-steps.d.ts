import type { JobStepRow, JobView } from "./video-job-lines.js";
export declare function pressUsedIsUpTo(press: JobView["presses"][number], steps: readonly JobStepRow[]): boolean;
export declare function prepStepLines(rows: readonly JobStepRow[]): string[];
