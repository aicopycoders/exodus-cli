import { type Answer } from "../lib/image-order-wait.js";
import { type PageDeps } from "./image-page-door.js";
import { type Kind } from "./image-page-lines.js";
export declare function savePreset(args: readonly string[], json: boolean, deps: PageDeps): Promise<Answer>;
export declare function presetKinds(name: string, json: boolean, deps: Pick<PageDeps, "get">): Promise<Kind[] | {
    none: Answer;
} | {
    error: string;
}>;
export declare function showPresets(args: readonly string[], json: boolean, deps: PageDeps): Promise<Answer>;
