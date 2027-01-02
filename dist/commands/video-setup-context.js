import { apiGet, apiGetDashboard } from "../lib/client.js";
import { formatApiError } from "../lib/format.js";
import { resolveActiveBrand } from "../lib/layout.js";
import { getActiveBrand } from "../lib/state.js";
import { jobApiError } from "./video-job.js";
import { PRODUCTS_PATH } from "./video-products.js";
export const PERSONAS_PATH = "/api/v2/segments/personas";
export const SEGMENTS_PATH = "/api/v2/segments";
export const PRIMER_PATH = "/api/primer";
export const BRANDS_MINE_PATH = "/api/brands/mine";
export const SETUP_CONTEXT_USAGE = `  exodus video setup-context [--json]
    Active brand, products, saved personas, segment map, and brand primer in one free read.`;
export const defaultSetupContextDeps = {
    get: (p) => apiGet(p),
    getDashboard: (p) => apiGetDashboard(p),
    resolveActiveBrand,
    getActiveBrand,
};
const isRecord = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
function apiErrorCode(res) {
    const error = isRecord(res.data) ? res.data.error : undefined;
    return isRecord(error) && typeof error.code === "string" ? error.code : null;
}
function secondaryError(label, res) {
    const data = isRecord(res.data) ? res.data : null;
    const hint = typeof data?.hint === "string" ? data.hint : typeof data?.error === "string" ? data.error : null;
    return `${label}: ${hint ?? formatApiError(res)}`;
}
function plainLines(payload) {
    const lines = [];
    const { brand, brands, products, personas, segments, primer, warnings } = payload;
    if (brand.active) {
        const from = brand.source === "folder" ? "from this brand folder" : "from brand use";
        lines.push(`Brand: ${brand.name ? `${brand.name} (${brand.active}, ${from})` : `${brand.active} (${from})`}`);
    }
    else if (brand.defaultSlug) {
        lines.push(`Brand: (none set locally — key default: ${brand.name ? `${brand.name}, ` : ""}${brand.defaultSlug})`);
    }
    else {
        lines.push("Brand: (none set locally — falling back to the key's default brand)");
    }
    if (!brand.active && brands.length > 1) {
        lines.push(`Available brands: ${brands.map((b) => `${b.name} (${b.slug})`).join(", ")}`);
    }
    lines.push("Products:");
    if (products.length === 0) {
        lines.push("  None yet. Add one in Brand → Products on the dashboard.");
    }
    else {
        for (const row of products) {
            lines.push(row.hasPackPhoto
                ? `  ${row.productId}  pack photo: yes  ${row.name}`
                : `  ${row.productId}  pack photo: no   ${row.name}`);
        }
    }
    const activePersonas = personas.filter((p) => !p.archived);
    lines.push("Personas:");
    if (activePersonas.length === 0) {
        lines.push("  None saved.");
    }
    else {
        for (const p of activePersonas) {
            const desc = p.description ? ` — ${p.description}` : "";
            lines.push(`  ${p.name} (${p.code})${desc}`);
        }
    }
    lines.push("Segments:");
    if (!segments) {
        lines.push("  None saved.");
    }
    else {
        lines.push(`  ${segments.brandLabel} (product: ${segments.productWord})`);
        for (const outcome of segments.outcomes) {
            const subs = outcome.subs.length > 0 ? `: ${outcome.subs.map((s) => s.name).join(", ")}` : "";
            lines.push(`  - ${outcome.name}${subs}`);
        }
    }
    lines.push("Primer:");
    if (primer && primer.trim()) {
        lines.push(primer.trim());
    }
    else {
        lines.push("  None saved.");
    }
    if (warnings && warnings.length > 0) {
        lines.push("Warnings:");
        for (const w of warnings)
            lines.push(`  ${w}`);
    }
    return lines;
}
export async function setupContextCommand(args, deps) {
    let json = false;
    for (const arg of args) {
        if (arg === "--json") {
            json = true;
            continue;
        }
        return { code: 1, lines: [`exodus video setup-context takes only [--json], not "${arg}".`], usage: true };
    }
    const resolved = deps.resolveActiveBrand();
    const pointer = deps.getActiveBrand();
    const productsRes = await deps.get(PRODUCTS_PATH);
    const noBrandYet = !productsRes.ok && !resolved.slug && apiErrorCode(productsRes) === "NO_WORKSPACE";
    if (!productsRes.ok && !noBrandYet) {
        const line = jobApiError(productsRes, "exodus video setup-context");
        return {
            code: 1,
            lines: json
                ? [JSON.stringify({ ok: false, ...(productsRes.status ? { status: productsRes.status } : {}), error: line })]
                : [line],
        };
    }
    const rawProducts = noBrandYet ? [] : isRecord(productsRes.data) ? productsRes.data.products : undefined;
    if (!Array.isArray(rawProducts)) {
        const line = "The server's answer was empty. Try again in a minute.";
        return { code: 1, lines: json ? [JSON.stringify({ ok: false, error: line })] : [line] };
    }
    const products = rawProducts;
    const [personasRes, segmentsRes, primerRes, brandsRes] = await Promise.all([
        deps.get(PERSONAS_PATH),
        deps.get(SEGMENTS_PATH),
        deps.getDashboard(PRIMER_PATH),
        deps.getDashboard(BRANDS_MINE_PATH),
    ]);
    const warnings = noBrandYet ? [secondaryError("products", productsRes)] : [];
    let personas = [];
    if (personasRes.ok) {
        const raw = isRecord(personasRes.data) ? personasRes.data.personas : undefined;
        if (Array.isArray(raw))
            personas = raw;
    }
    else {
        warnings.push(secondaryError("personas", personasRes));
    }
    let segments = null;
    if (segmentsRes.ok) {
        const raw = isRecord(segmentsRes.data) ? segmentsRes.data.map : undefined;
        segments = isRecord(raw) ? raw : null;
    }
    else {
        warnings.push(secondaryError("segments", segmentsRes));
    }
    let primer = null;
    let primerBrand;
    if (primerRes.ok) {
        const data = isRecord(primerRes.data) ? primerRes.data : null;
        primer = typeof data?.primer === "string" ? data.primer : null;
        primerBrand = data?.brand;
    }
    else {
        warnings.push(secondaryError("primer", primerRes));
    }
    let brands = [];
    let defaultSlug = null;
    if (brandsRes.ok) {
        const data = isRecord(brandsRes.data) ? brandsRes.data : null;
        if (Array.isArray(data?.brands)) {
            brands = data.brands.map((b) => ({ id: b.id, slug: b.slug, name: b.name }));
        }
        if (typeof data?.activeBrandSlug === "string" && data.activeBrandSlug) {
            defaultSlug = data.activeBrandSlug;
        }
    }
    else {
        warnings.push(secondaryError("brands", brandsRes));
    }
    const effectiveDefaultSlug = defaultSlug ?? (typeof primerBrand?.slug === "string" ? primerBrand.slug : null);
    const lookupSlug = resolved.slug ?? effectiveDefaultSlug;
    const matchedBrand = lookupSlug ? brands.find((b) => b.slug === lookupSlug) : undefined;
    const brand = {
        active: resolved.slug,
        source: resolved.source,
        pointer: pointer && pointer !== resolved.slug ? pointer : null,
        defaultSlug: effectiveDefaultSlug,
        name: matchedBrand?.name ?? (typeof primerBrand?.name === "string" ? primerBrand.name : null),
    };
    const payload = {
        ok: true,
        ...(productsRes.ok && isRecord(productsRes.data) && productsRes.data.videoSwipe === true && { videoSwipe: true }),
        brand,
        brands,
        products,
        personas,
        segments,
        primer,
        ...(warnings.length > 0 ? { warnings } : {}),
    };
    return {
        code: 0,
        lines: json ? [JSON.stringify(payload)] : plainLines(payload),
    };
}
export async function runSetupContextCommand(args, deps) {
    const json = args.slice(1).includes("--json");
    const result = await setupContextCommand(args.slice(1), deps);
    if (result.usage) {
        if (json)
            console.log(JSON.stringify({ ok: false, error: result.lines[0] ?? "" }));
        else
            console.error(`Error: ${result.lines[0] ?? ""}`);
        return void (process.exitCode = 1);
    }
    const write = result.code !== 0 && !json ? console.error : console.log;
    for (const line of result.lines)
        write(line);
    if (result.code !== 0)
        process.exitCode = result.code;
}
