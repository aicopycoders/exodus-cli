import type { FlagOccurrence } from "../lib/args.js";
export { parseKeys, resolveIdeaAction, runsWillPauseAtHooks, type IdeaAction } from "./idea-action.js";
export declare const helpText: string;
export declare function run(flags: Record<string, string | boolean>, occurrences?: FlagOccurrence[]): Promise<void>;
