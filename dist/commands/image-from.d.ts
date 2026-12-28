import { type Answer, type OrderKind } from "../lib/image-order-wait.js";
import type { PictureDeps } from "../lib/library-picture.js";
export declare const FROM_TEMPLATE: OrderKind;
export declare const imageFromHelp: string;
export declare function imageFrom(args: readonly string[], deps: PictureDeps): Promise<Answer>;
export declare function printImageFrom(args: readonly string[]): Promise<void>;
