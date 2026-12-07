import type { ApiResponse } from "../lib/client.js";
import type { FlowResult, VideoDeps } from "./video.js";
export declare const JOB_PATH = "/api/v2/video/job";
export declare const JOB_USAGE = "  exodus video job prep --name \"<name>\" --product <productId> (--format <slug> [--choices-file <choices.json>] | --ad-link <url> | --ad-library <id> | --upload <ref>) [--swipe-file <choices.json>] [--one-shot] [--notes \"...\"] [--quote <id>] [--json]\n    The new video engine, admins only. \"Prep it\" (\"Swipe it\" from their ad): without --quote it prints the most it can cost, what the format sets, and a quote id; the same command with --quote <id> presses it. --choices-file gives a format start's style, actor, authority, closeness or place; a locked one cannot change.\n  exodus video job get [<jobId>] [--json]\n    Your jobs on this brand, or one job: its sheet with where each value came from, its presses and prices, its steps, notes and film.\n  exodus video job edit <jobId> --version <n> [--captions on|off] [--music on|off] [--speed <x>] [--pauses keep|trim|light|medium|hard] [--ending end-card|none] [--notes \"...\" | --clear-notes] [--face <castId>=<faceId>] [--voice <castId>=<voiceId>] [--script-file <script.json>] [--json]\n    A new version of the sheet. Edit settings mark nothing; any other edit puts the plan out of date until redo --plan.\n  exodus video job shoot <jobId> --version <n> [--first-take] [--quote <id>] [--request <id>] [--json]\n    \"Shoot it\": a quote, then --quote <id>. --first-take films the first shot alone. A press prints its request id; sent again with --request <id>, it is one press.\n  exodus video job cancel <jobId> [--confirm <id>] [--json]\n    Deletes the job's work for good, a done job's film too. Without --confirm it says what goes and prints the confirm id.\n  exodus video job redo <jobId> (--shots <id,id> | --step <prep step> | --plan | --cut-without | --check-again) [--quote <id>] [--json]\n    Shots again, a prep step again, \"Update the plan\", or the cut without a missing shot: a quote, then --quote <id>. --check-again is free and presses at once.\n  exodus video job recut <jobId> [--quote <id>] [--json]\n    The kept takes cut again with the newest edit settings: a quote, then --quote <id>.";
export declare const JOB_VERBS: readonly ["prep", "get", "edit", "shoot", "cancel", "redo", "recut"];
interface Parsed {
    positional: string[];
    flags: Map<string, string[]>;
    bools: Set<string>;
}
export declare function parseJobArgs(args: readonly string[]): Parsed | string;
export declare function jobApiError(res: ApiResponse<unknown>): string;
export declare function runJobCommand(args: readonly string[], deps: Pick<VideoDeps, "get" | "post" | "readFile">): Promise<void>;
export declare function jobCommand(args: readonly string[], deps: Pick<VideoDeps, "get" | "post" | "readFile">, newId?: () => string): Promise<FlowResult>;
export {};
