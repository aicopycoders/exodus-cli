import type { FlowResult, VideoDeps } from "./video-job-deps.js";
import { type Parsed } from "./video-job-edit.js";
import type { Tools } from "./video-mega-swipe-film.js";
import { type Shown, type SwipeView } from "./video-mega-swipe-show.js";
type Deps = Pick<VideoDeps, "post" | "readFile" | "mkdirp" | "writeFile"> & {
    newId: () => string;
};
export declare const dataOf: ({ result }: Pick<Shown, "result">) => unknown;
export declare function writeStep(p: Parsed, deps: Deps, { answer }: Pick<Tools<Deps>, "answer">, view: SwipeView, shown: Shown, file: string): FlowResult;
export declare function saveStep(p: Parsed, deps: Deps, { path: route, bad, answer, refused, named }: Omit<Tools<Deps>, "printShown">, step: string, readVersion: number): Promise<FlowResult>;
export {};
