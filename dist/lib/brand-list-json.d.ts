export interface BrandListItem {
    id: string;
    slug: string;
    name: string;
    owned?: boolean;
}
export interface BrandMinePayload {
    role: "admin" | "member" | "unknown";
    activeBrandId: string | null;
    activeBrandSlug: string | null;
    brands: BrandListItem[];
}
export declare function printBrandListJson(data: BrandMinePayload, resolved: {
    slug: string | null;
    source: string | null;
}): void;
export declare function failBrand(msg: string, json?: boolean, code?: number): never;
