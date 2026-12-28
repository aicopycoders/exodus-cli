import { type Answer } from "../lib/image-order-wait.js";
import type { PictureDeps } from "../lib/library-picture.js";
export declare const imageEditHelp: string;
export declare function imageEdit(args: readonly string[], deps: PictureDeps): Promise<Answer>;
export declare function printPictures(flow: typeof imageEdit, args: readonly string[]): Promise<void>;
export declare const isQuotedEdit: (args: readonly string[]) => boolean;
