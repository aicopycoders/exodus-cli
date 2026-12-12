/** Structured JSON output helpers for `exodus brand list --json` (COP-894). */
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

export function printBrandListJson(
  data: BrandMinePayload,
  resolved: { slug: string | null; source: string | null },
): void {
  const effective = resolved.slug ?? data.activeBrandSlug;
  console.log(
    JSON.stringify({
      ok: true,
      role: data.role,
      activeBrandSlug: effective,
      activeBrandSource: resolved.source,
      brands: data.brands,
    }),
  );
}

export function failBrand(msg: string, json = false, code = 1): never {
  if (json) {
    console.log(JSON.stringify({ ok: false, error: msg }));
  } else {
    console.error(`exodus brand: ${msg}`);
  }
  process.exit(code);
}
