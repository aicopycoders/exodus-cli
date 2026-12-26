import type { FoundAgent } from "../lib/agents.js";
import type { SetupDeps, SetupResult } from "./setup.js";
export declare function stop(deps: SetupDeps, step: string, lines: string[], exitCode?: 1 | 2, extra?: Record<string, unknown>): SetupResult;
export declare function finish(root: string, key: string, apiUrl: string, kept: boolean, agents: readonly FoundAgent[], folders: string[], deps: SetupDeps): Promise<SetupResult>;
