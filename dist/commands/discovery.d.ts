import { type ApiResponse } from "../lib/client.js";
import { type FlowResult } from "../lib/top-library.js";
export declare const NICHE_HELP = "\n  exodus brand niche [<name> [--updated-at N]] [--json]\n    Choose from this week's list. For a replacement, pass the updatedAt you reviewed.";
export declare const brandActions: string[];
type Deps = {
    get: (path: string) => Promise<ApiResponse<unknown>>;
    post: (path: string, body: object) => Promise<ApiResponse<unknown>>;
};
export declare function discovery(args: string[], deps: Deps): Promise<FlowResult>;
export declare function runDiscovery(): Promise<void>;
export {};
