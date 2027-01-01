import type { ApiResponse } from "./client.js";
import { type OrderFolder } from "./image-order-folder.js";
import { type Answer, type OrderKind } from "./image-order-wait.js";
import type { SwipePlan } from "./swipe-ask.js";
import { type SwipeAdDeps, type SwipeRunView } from "./swipe-door.js";
type Levels = SwipePlan["levels"];
export declare const SWIPES: OrderKind;
export declare const totalOf: (levels: Levels) => number;
export interface Ids {
    swipeAdId: string;
    wholeAdId?: string;
    wordsId?: string;
}
export interface Pictures {
    answer: Answer;
    ids: Ids | null;
    run?: SwipeRunView;
}
export declare function wordsAre(folder: OrderFolder, now: "started" | "read"): void;
export declare function swipePictures(plan: SwipePlan, deps: SwipeAdDeps, started?: (ids: Ids, on: SwipeAdDeps, folder: OrderFolder) => void): Promise<Pictures>;
export declare function wordsReadAlone({ isTerminal, wholeAdId }: SwipeRunView, out: string | undefined, deps: SwipeAdDeps): Promise<void>;
export declare function notRead(res: ApiResponse<unknown>, runId: string, out: string | undefined, deps: SwipeAdDeps): Promise<string>;
export declare function savePictures(first: SwipeRunView, out: string | undefined, timeoutMs: number, json: boolean, deps: SwipeAdDeps): Promise<Answer>;
export {};
