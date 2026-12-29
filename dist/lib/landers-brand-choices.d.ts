import type { Brand } from './landers-api.js';
type Flags = Record<string, string | boolean>;
export type BrandPicks = {
    productId?: string;
    personaId?: string | null;
    mechanismId?: string | null;
};
export declare const brandFlags: string[];
export declare const brandHelp = "      [--product ID_OR_NAME] [--persona ID_OR_NAME|none] [--mechanism ID_OR_NAME|none]\n      Use an ID or an exact name (case-insensitive). List choices with exodus landers brand-options.\n      Choose with flags or JSON, not both. Omit flags for the usual defaults.";
export declare const quoteBrandHelp = "[--product ID_OR_NAME] [--persona ID_OR_NAME|none] [--mechanism ID_OR_NAME|none] change who a page that was already read is for. Omit them to keep its choices.";
export declare const oldServer = "This Exodus server does not support these brand choices yet. Nothing started. Try again after the server is updated.";
export declare function hasBrandFlags(flags: Flags): boolean;
export declare function brandPicks(flags: Flags, brand?: Brand): Promise<BrandPicks>;
export declare function picksFromFlags(flags: Flags, json: unknown): Promise<BrandPicks | undefined>;
export declare function selectionFromFlags(flags: Flags, json: unknown): Promise<{
    mechanismId?: string | null | undefined;
    personaId?: string | undefined;
    productIds?: string[] | undefined;
} | undefined>;
export declare function requireQuotedPicks(picks: BrandPicks, quoted: BrandPicks): void;
export declare function swipePicks(flags: Flags, brand?: Brand): Promise<BrandPicks>;
export declare function listBrandChoices(json: boolean): Promise<string>;
export {};
