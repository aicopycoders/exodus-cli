import type { FlagOccurrence } from "../lib/args.js";
import { type Flags } from "./landers/build-actions.js";
export * from "./landers/swipe-profile.js";
export * from "./landers/swipe-inputs.js";
export * from "./landers/depth-and-mood.js";
export { fullHelpText, helpText, subcommandHelp } from "./landers/help.js";
export declare function run(rawFlags: Flags, incomingOccurrences?: FlagOccurrence[]): Promise<void>;
export declare function listCliAds(workspaceId: string, json: boolean): Promise<string>;
