import { type BrandMinePayload } from "../lib/brand-list-json.js";
declare const BROLL_KIT_KINDS: readonly ["screen", "result", "testimonial", "crew", "product", "legal"];
type BrollKitKind = (typeof BROLL_KIT_KINDS)[number];
export declare const helpText: string;
type MineResp = BrandMinePayload;
export declare function fetchMine(json?: boolean): Promise<MineResp>;
export declare function fetchMineOrThrow(): Promise<MineResp>;
export declare function refreshBrandProfileMd(opts?: {
    slug?: string;
}): Promise<{
    written: boolean;
    pathRel: string;
    reason?: string;
}>;
export type BrollAddArgs = {
    ok: true;
    file: string;
    kind: BrollKitKind;
    what: string;
    permission: boolean;
} | {
    ok: false;
    error: string;
};
export declare function parseBrollAdd(files: string[], flags: Record<string, string | boolean>): BrollAddArgs;
export type DictionaryAddArgs = {
    ok: true;
    word: string;
    saidAs: string;
} | {
    ok: false;
    error: string;
};
export declare function parseDictionaryAdd(words: string[], flags: Record<string, string | boolean>): DictionaryAddArgs;
export declare function subcommandHelp(): string | null;
export declare function run(flags: Record<string, string | boolean>): Promise<void>;
export {};
