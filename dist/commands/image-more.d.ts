import { type Answer } from "../lib/image-order-wait.js";
import type { PictureDeps } from "../lib/library-picture.js";
export declare const imageMoreHelp: string;
export declare const imageBlendHelp: string;
export declare const imageMore: (args: readonly string[], deps: PictureDeps) => Promise<Answer>;
export declare const imageBlend: (args: readonly string[], deps: PictureDeps) => Promise<Answer>;
