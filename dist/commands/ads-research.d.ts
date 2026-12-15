import { type ApiResponse } from "../lib/client.js";
import { type FlowResult } from "../lib/meta-ads.js";
export declare function research(args: string[], get: (path: string) => Promise<ApiResponse<unknown>>): Promise<FlowResult>;
export declare function runResearch(): Promise<void>;
