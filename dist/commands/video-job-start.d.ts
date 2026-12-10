import { type Parsed } from "./video-job-edit.js";
export declare function jsonFile(p: Parsed, name: string, readFile: (path: string) => string): {
    value: unknown;
} | string | undefined;
export declare function startOf(p: Parsed, readFile: (path: string) => string): Record<string, unknown> | string;
