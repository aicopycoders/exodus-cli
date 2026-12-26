import { type ResolvedCommandBrand } from './command-brand.js';
export declare function ensurePinnedLandersBrand(requestedBrand?: string): Promise<ResolvedCommandBrand>;
export declare function resolveBrandWorkspaceId(rawFlag?: string): Promise<string>;
