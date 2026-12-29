import type { Brand } from './landers-api.js';
export interface ResolvedCommandBrand {
    workspaceId: string;
    slug?: string;
    brand?: Brand;
}
export declare function getCommandActiveBrand(): string | undefined;
export declare function setCommandActiveBrand(brand: string | undefined): void;
export declare function getCommandResolvedBrand(): ResolvedCommandBrand | undefined;
export declare function setCommandResolvedBrand(brand: ResolvedCommandBrand | undefined): void;
export declare function getCommandExplicitBrand(): string | undefined;
export declare function setCommandExplicitBrand(brand: string | undefined): void;
export declare function isLandersBrandPinActive(): boolean;
export declare function setLandersBrandPinActive(active: boolean): void;
export declare function resetCommandBrandState(): void;
export declare function formatBrandFlagHint(explicitOverride?: string): string;
export declare function normalizeBrandSlug(value: string): string;
