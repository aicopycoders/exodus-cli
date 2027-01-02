import { type ApiResponse } from "../../lib/client.js";
export declare const pullUsage = "  exodus brand pull [--product <id>] [--json]  Read the brand and save the selected product photo locally.";
type Get = (route: string, options: {
    activeBrandOverride: string;
}) => Promise<ApiResponse<unknown>>;
declare function savePhoto(url: string): Promise<string>;
export declare function brandPull(args: string[], get?: Get, save?: typeof savePhoto): Promise<{
    code: number;
    lines: string[];
}>;
export declare function runPull(): Promise<void>;
export {};
