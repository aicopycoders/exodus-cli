import { type Answer, type ImageOrderDeps } from "../lib/image-order-wait.js";
export declare const findHelp: string;
export declare function imageFind(args: readonly string[], deps: ImageOrderDeps): Promise<Answer>;
export declare function printImageFind(args: readonly string[]): Promise<void>;
