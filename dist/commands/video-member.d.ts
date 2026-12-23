import type { ApiResponse } from "../lib/client.js";
import type { FlowResult, VideoDeps } from "./video-job-deps.js";
export declare const validId: (id?: string) => boolean;
export declare function memberJson(body: unknown, fields: string[]): string;
export declare function noAnswer(): ApiResponse<unknown>;
export declare function memberFailure(args: readonly string[], error: string): FlowResult;
export declare function memberError(res: ApiResponse<unknown>, command: string): string;
export declare const STARTS_USAGE = "  exodus video starts [--json]\n    The formats a film can start from, and what each one sets. Free.\n  exodus video starts picks --format F [--json]";
export declare function starts(args: readonly string[], deps: Pick<VideoDeps, "get">): Promise<FlowResult>;
