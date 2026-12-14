import type { VideoDeps } from "./video-job-deps.js";
export declare function download(args: readonly string[], deps: Pick<VideoDeps, "get">): Promise<import("./video-job-deps.js").FlowResult>;
