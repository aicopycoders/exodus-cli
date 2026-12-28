import { type Answer } from "../lib/image-order-wait.js";
import { type PictureDeps } from "../lib/library-picture.js";
export declare const imageSaveHelp: string;
export declare function imageSave(args: readonly string[], deps: PictureDeps): Promise<Answer>;
export declare function imageSaved(args: readonly string[], deps: PictureDeps): Promise<Answer>;
export declare function printImageSave(kind: "save" | "saved", args: readonly string[]): Promise<void>;
