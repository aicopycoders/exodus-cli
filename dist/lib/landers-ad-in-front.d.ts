export type CliAdInFrontFormat = 'static' | 'video' | 'ugc';
export type CliAdInFrontSpec = {
    hook: string;
    id?: string;
    version?: string;
    body?: string;
    angle?: string;
    format?: CliAdInFrontFormat;
    assetName?: string;
    assetUrl?: string;
};
export declare const AD_IN_FRONT_FLAGS: readonly ["ad-hook", "ad-angle", "ad-format"];
export declare function resolveCliAd(flags: Record<string, string | boolean>, workspaceId: string): Promise<CliAdInFrontSpec | undefined>;
export declare function normalizeCliAdFormat(value: string | undefined): CliAdInFrontFormat | undefined;
export declare function parseCliAdInFrontFlags(flags: Record<string, string | boolean>): CliAdInFrontSpec | null;
export declare function formatCliAdInFrontNote(ad: CliAdInFrontSpec | null | undefined): string;
export declare function appendCliAdInFrontNote(existing: string | undefined, ad: CliAdInFrontSpec | null | undefined, maxLength?: number): string | undefined;
export declare function formatCliAdInFrontSummary(ad: CliAdInFrontSpec): string;
