import { pictureHelp } from "./picture-edits.js";
export { pictureHelp as subcommandHelp };
export declare const helpText: string;
export declare function run(flags: Record<string, string | boolean>): Promise<void>;
