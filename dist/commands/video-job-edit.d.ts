import type { ApiResponse } from "../lib/client.js";
import type { VideoDeps } from "./video-job-deps.js";
export interface Parsed {
    positional: string[];
    flags: Map<string, string[]>;
    bools: Set<string>;
}
export declare const one: (p: Parsed, name: string) => string | undefined;
export type EditBody = {
    kind: "body";
    edit: Record<string, unknown>;
} | {
    kind: "usage";
    line: string;
} | {
    kind: "refused";
    res: ApiResponse<unknown>;
};
export declare function editOf(p: Parsed, jobId: string, version: number, deps: Pick<VideoDeps, "get" | "readFile">, jobPath: string): Promise<EditBody>;
