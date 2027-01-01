import { type Answer } from "../lib/image-order-wait.js";
import { type PageDeps } from "./image-page-door.js";
export declare const imagePageHelp: string;
export declare function imagePage(args: readonly string[], deps: PageDeps): Promise<Answer>;
export declare function printImagePage(args: readonly string[]): Promise<void>;
