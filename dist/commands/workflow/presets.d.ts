import type { FlowResult } from "./deps.js";
export declare function readConfig(file: string): Record<string, unknown>;
export declare function presetsFlow(args: string[]): Promise<FlowResult>;
