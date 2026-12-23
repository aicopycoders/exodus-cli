import type { ApiResponse } from "../lib/client.js";
import { type Ffmpeg } from "../lib/ffmpeg.js";
import type { FlowResult, VideoDeps } from "./video-job-deps.js";
import { type Parsed } from "./video-job-edit.js";
import { type After, type Shown, type SwipeView } from "./video-mega-swipe-show.js";
import { type SwipeWait } from "./video-mega-swipe-wait.js";
export declare const FILM_USAGE = "  exodus video mega-swipe film [--all | --clip <C1>] [--quote <id> --request <id>]\n    Films the plan. Without --quote it is free, and answers a price and the exact command that says yes: first for clip 1 alone, then for the rest. --all is one yes for all clips. --clip films one clip again.\n  exodus video mega-swipe edit [--model <seedance-2.5|happywan|kling-4.0|muse-video-2> --quality <720p|1080p>] [--captions <on|off>] [--speed <none | 1.02 to 1.25>] [--music <on|off>] [--pauses <keep|trim|light|medium|hard>] [--ending <none|end-card>] [--quote <id> --request <id>]\n    Choose the model and size for free before filming. Cut settings can also change afterward. A new cut has its own price.";
export type FilmVerb = "film" | "edit";
export declare const FILM_FLAGS: Readonly<Record<FilmVerb, readonly string[]>>;
type Deps = Pick<VideoDeps, "get" | "post" | "sleep" | "now"> & {
    newId: () => string;
    findFfmpeg: () => Ffmpeg;
};
type ShownStep = Shown & {
    view: SwipeView;
};
export interface Tools<D> {
    path: string;
    disconnected: (p: Parsed, wait: SwipeWait, result?: "absent" | null) => FlowResult;
    bad: (line: string) => FlowResult;
    answer: (p: Parsed, code: number, lines: string[], facts: object) => FlowResult;
    refused: (p: Parsed, res: ApiResponse<unknown>) => FlowResult;
    url: (path: string, query: Record<string, string | number | undefined>) => string;
    named: (p: Parsed) => {
        swipeId?: string;
    };
    printShown: (p: Parsed, deps: D, shown: ShownStep, before: string[], allNotes: boolean, after: After | null) => Promise<FlowResult>;
}
export declare function afterShown({ view, step, gone }: ShownStep): After | null;
export declare function filmStepLine(p: Parsed): string | null;
export declare function filmOrEdit<D extends Deps>(verb: FilmVerb, p: Parsed, deps: D, tools: Tools<D>): Promise<FlowResult>;
export declare function waitForFilm<D extends Deps>(p: Parsed, deps: D, tools: Tools<D>, first: SwipeView, verb: FilmVerb, wait: SwipeWait): Promise<FlowResult>;
export declare function nextAfterTen<D extends Deps>(p: Parsed, deps: D, tools: Tools<D>, res: ApiResponse<unknown>): Promise<FlowResult>;
export {};
