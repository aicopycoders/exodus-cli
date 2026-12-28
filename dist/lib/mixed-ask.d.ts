import { type KindOrdered } from "./image-order-lines.js";
import { type OrderChoices, type ReadWords } from "./image-order-args.js";
import { type Levels } from "./mixed-parts.js";
import { type Script, type ScriptList } from "./script-files.js";
import { type AdSource } from "./swipe-ask.js";
export interface AdAsk {
    title: string;
    source: AdSource;
}
export interface MixAsk extends OrderChoices {
    scripts: Script[];
    kinds: KindOrdered[];
    realistic: boolean;
    ads: AdAsk[];
    levels: Levels;
    levelsNamed: boolean;
    refs?: string[];
    brandless: boolean;
    notes: string[];
}
export declare function isMixed(args: readonly string[], cwd: string): boolean;
export declare function readMix(args: readonly string[], read: ReadWords, cwd: string): MixAsk | {
    which: ScriptList;
} | {
    error: string;
};
