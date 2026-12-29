import { type ReadWords, type ScriptWords } from "./image-order-args.js";
export interface Script extends ScriptWords {
    title: string;
}
export interface Choice {
    why?: string;
    files: string[];
}
export type FoundScripts = {
    scripts: Script[];
} | {
    choose: Choice;
} | {
    error: string;
};
export declare function filesIn(cwd: string, dir: string, counts: RegExp): string[];
export declare function namesOf(files: readonly string[]): string[];
export declare const folderName: (typed: string) => string;
export declare const namesFolder: (cwd: string, typed: string) => boolean;
export declare const scriptPath: (cwd: string, typed: string) => string;
export declare function findScripts(typed: readonly string[], read: ReadWords, cwd: string): FoundScripts;
export interface ScriptList {
    lines: string[];
    json: {
        number: number;
        file: string;
        begins: string;
    }[];
}
export declare function whichScript(read: ReadWords, cwd: string, { why, files }?: Choice): ScriptList | null;
