import { type OrderFolder } from "../lib/image-order-folder.js";
import { type Answer } from "../lib/image-order-wait.js";
import { type SwipeAdDeps } from "../lib/swipe-door.js";
export declare function imageMix(args: readonly string[], deps: SwipeAdDeps): Promise<Answer>;
export declare function mixedResult(folder: OrderFolder, out: string | undefined, timeoutMs: number, json: boolean, on: SwipeAdDeps): Promise<Answer>;
