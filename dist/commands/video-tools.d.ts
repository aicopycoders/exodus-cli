import type { VideoDeps } from "./video-job-deps.js";
export { toolUsage } from "./video-tool-help.js";
export declare function isToolCommand(sub: string, args: string[]): boolean;
export declare function videoTools(argv: string[], deps: VideoDeps): Promise<import("./video-job-deps.js").FlowResult>;
