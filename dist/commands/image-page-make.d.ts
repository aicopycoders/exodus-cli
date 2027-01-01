import { type Answer } from "../lib/image-order-wait.js";
import { type PageDeps } from "./image-page-door.js";
export declare function makePictures(args: readonly string[], json: boolean, deps: PageDeps): Promise<Answer>;
