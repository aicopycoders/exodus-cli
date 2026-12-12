export function printBrandListJson(data, resolved) {
    const effective = resolved.slug ?? data.activeBrandSlug;
    console.log(JSON.stringify({
        ok: true,
        role: data.role,
        activeBrandSlug: effective,
        activeBrandSource: resolved.source,
        brands: data.brands,
    }));
}
export function failBrand(msg, json = false, code = 1) {
    if (json) {
        console.log(JSON.stringify({ ok: false, error: msg }));
    }
    else {
        console.error(`exodus brand: ${msg}`);
    }
    process.exit(code);
}
