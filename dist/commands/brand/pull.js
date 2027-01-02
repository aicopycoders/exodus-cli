import { parseArgs } from "node:util";
import { mkdtempSync, writeFileSync } from "node:fs";
import path from "node:path";
import { apiGet, apiGetDashboard } from "../../lib/client.js";
import { getCommandActiveBrand } from "../../lib/command-brand.js";
import { resolveActiveBrand } from "../../lib/layout.js";
import { BRAND_IMAGE_MAX_BYTES, sniffImageType } from "../../lib/image-sniff.js";
import { mediaBytes } from "../../lib/ad-media.js";
import { amounts } from "../../lib/ad-numbers.js";
import { outsideBlock } from "../../lib/outside-text.js";
import { memberText } from "../../lib/redact-links.js";
import { printResult } from "../../lib/top-library.js";
export const pullUsage = "  exodus brand pull [--product <id>] [--json]  Read the brand and save the selected product photo locally.";
const base = "/api/v2/member/";
const impact = {
    products: "The ad has no product to show or sell.",
    buyers: "The ad can't use the buyer's own reasons for buying.",
    mechanisms: "The ad can't explain why this product works.",
    actors: "The ad has no saved face to use across shots.",
    places: "The ad has no saved setting to return to.",
    rules: "The ad may use words the brand avoids.",
    notes: "The ad may miss details the brand wrote down.",
    winners: "The ad has no proven example to learn from.",
    primer: "The ad may sound different from the brand.",
    facts: "The ad has less evidence to support its promises.",
    claims: "The ad has no verified claims to make.",
    photo: "The ad can't show the real product.",
    price: "The ad can't name a price, so the offer gets weak.",
    offers: "The ad has no deal to ask the buyer to take.",
};
const read = (route, options) => (route.startsWith("/api/v2/") ? apiGet(route, options) : apiGetDashboard(route, options));
const pick = (r, keys) => Object.fromEntries(keys
    .split(" ")
    .filter((k) => k in r)
    .map((k) => [k, r[k]]));
function list(value) {
    return Array.isArray(value) && value.every((x) => x && typeof x === "object") ? value : undefined;
}
async function savePhoto(url) {
    const bytes = await mediaBytes(url, BRAND_IMAGE_MAX_BYTES);
    const type = sniffImageType(bytes);
    if (!type)
        throw Error();
    const file = path.join(mkdtempSync("product-"), "photo." + type.ext);
    writeFileSync(file, bytes, { flag: "wx", mode: 0o600 });
    return file;
}
export async function brandPull(args, get = read, save = savePhoto) {
    const json = args.includes("--json");
    const fail = (error) => ({ code: 1, lines: [json ? JSON.stringify({ ok: false, error }) : error] });
    let id;
    try {
        id = parseArgs({ args, options: { product: { type: "string" }, json: { type: "boolean" } } }).values.product;
        if (id !== undefined && !/^[\w-]+$/.test(id))
            throw Error();
    }
    catch {
        return fail("Use exodus brand pull with an optional --product <id> and --json.");
    }
    const gaps = [];
    const data = {};
    const gap = (part, failed) => gaps.push({ part, reason: failed ? "unreadable" : "empty", impact: impact[part] });
    const selected = (getCommandActiveBrand() ?? resolveActiveBrand().slug ?? "").trim();
    const wrongBrand = () => fail("Could not verify this brand. Check your Exodus key and active brand.");
    async function readPart(route, activeBrandOverride) {
        try {
            const result = await get(route, { activeBrandOverride });
            if (result.ok && result.data && typeof result.data === "object")
                return result.data;
        }
        catch {
        }
    }
    const identity = await readPart("/api/v2/whoami", selected);
    const slug = typeof identity?.workspaceSlug === "string" ? identity.workspaceSlug : "";
    const workspaceId = identity?.workspaceId;
    if (!slug || (selected && slug !== selected) || typeof workspaceId !== "string" || !workspaceId)
        return wrongBrand();
    let mismatch = false;
    async function load(route) {
        const row = await readPart(route, slug);
        if (!row)
            return;
        const brand = typeof row.brand === "string" ? row.brand : row.brand?.slug;
        if ((brand !== undefined && brand !== slug) ||
            (row.workspaceSlug !== undefined && row.workspaceSlug !== slug) ||
            (row.workspaceId !== undefined && row.workspaceId !== workspaceId) ||
            list(row.brands)?.some((b) => b.workspaceId !== undefined && b.workspaceId !== workspaceId)) {
            mismatch = true;
            return;
        }
        return row;
    }
    const [catalog, buyers, reasons, library, rules, notes, ads, primer] = await Promise.all(["products", "personas", "/api/brands/mechanisms", "elements", "rules", "knowledge", "ads/winners", "/api/primer"].map((p) => load(p.startsWith("/") ? p : base + p)));
    if (mismatch)
        return wrongBrand();
    const rows = (part, records, fields) => {
        if (!records?.length)
            gap(part, !records);
        data[part] = records?.map((row) => pick(row, fields)) ?? [];
    };
    const products = list(catalog?.products);
    rows("products", products, "productId name");
    rows("buyers", list(buyers?.personas)?.filter((x) => !x.archived), "id name description type code coordinates hookDrafts");
    rows("mechanisms", list(reasons?.mechanisms), "_id label text");
    const elements = list(library?.elements)?.filter((e) => !e.archived);
    rows("actors", elements?.filter((x) => x.kind === "character"), "id name handle");
    rows("places", elements?.filter((x) => x.kind === "location"), "id name handle");
    rows("rules", list(rules?.rules), "scope text directive conditions locked");
    rows("winners", list(ads?.items), "_id brandName headline bodyText format verdict metrics");
    if (typeof primer?.primer === "string" && primer.primer.trim())
        data.primer = primer.primer;
    else
        gap("primer", !primer || !("primer" in primer));
    const entries = list(notes?.notes);
    if (!entries?.length)
        gap("notes", !entries);
    const bodies = [];
    for (const note of entries ?? []) {
        const name = String(note.id);
        const detail = /^[\w-]+$/.test(name) ? await load(base + "knowledge/show?id=" + name) : undefined;
        if (mismatch)
            return wrongBrand();
        if (typeof detail?.content === "string")
            bodies.push({ id: name, name: note.name, content: detail.content });
        else if (!gaps.some((g) => g.part === "notes"))
            gap("notes", true);
    }
    data.notes = bodies;
    const product = id ? products?.find((p) => p.productId === id) : products?.length === 1 ? products[0] : undefined;
    if (id && products && !product)
        return fail("That product isn't in this brand. Run exodus brand pull to see the available IDs.");
    if (!product && products && products.length > 1)
        data.choose = "Choose one product with exodus brand pull --product <id>.";
    if (product) {
        const photoIds = Array.isArray(product.referenceImageStorageIds) ? product.referenceImageStorageIds : [];
        const [profile, images] = await Promise.all([
            load("/api/v2/brands"),
            photoIds.length ? load("/api/brands/images") : undefined,
        ]);
        if (mismatch)
            return wrongBrand();
        const brands = list(profile?.brands);
        const match = brands
            ?.filter((b) => b.isOwnBrand)
            .flatMap((b) => list(b.products) ?? [])
            .find((p) => String(p.name).trim().toLowerCase() === String(product.name).trim().toLowerCase());
        const claims = list(match?.keyClaims)
            ?.filter((c) => c.substantiated)
            .map((c) => c.claim) ?? [];
        const facts = Array.isArray(product.facts) ? product.facts.filter((x) => typeof x === "string") : [];
        const offers = list(product.offers)?.map((o) => pick(o, "name text default")) ?? [];
        const attributes = match?.facts && typeof match.facts === "object" ? match.facts : {};
        const all = [
            product.description,
            ...facts,
            ...offers.map((o) => o.text),
            ...Object.entries(attributes).map(([k, v]) => k + " " + v),
        ];
        const price = [...new Set(all.flatMap((s) => amounts(String(s)).filter((a) => /^[$€£¥]/.test(a))))];
        if (!claims.length)
            gap("claims", !brands);
        if (!facts.length && !Object.keys(attributes).length)
            gap("facts", !Array.isArray(product.facts) || !brands);
        if (!offers.length)
            gap("offers", !list(product.offers));
        if (!price.length)
            gap("price", !Array.isArray(product.facts) || !list(product.offers) || !brands);
        const photo = list(images?.product)?.find((row) => row.storageId === photoIds[0]);
        let file;
        if (typeof photo?.url === "string") {
            try {
                file = await save(photo.url);
            }
            catch {
            }
        }
        if (!file)
            gap("photo", !!photoIds.length);
        data.product = {
            ...pick(product, "productId name description physicalForm howItIsUsed visualLockLine"),
            facts,
            attributes,
            science: match?.scienceAngle,
            price,
            offers,
            claims,
            photo: file,
        };
    }
    const safe = JSON.parse(JSON.stringify(data, (_, value) => (typeof value === "string" ? memberText(value, true) : value)));
    const ok = [catalog, buyers, reasons, library, rules, notes, ads, primer].some(Boolean);
    const error = "Could not read the brand. Check your Exodus key and active brand.";
    if (json)
        return { code: ok ? 0 : 1, lines: [JSON.stringify({ ok, ...safe, gaps, ...(!ok && { error }) })] };
    if (!ok)
        return fail(error);
    const lines = [];
    for (const [key, value] of Object.entries(safe)) {
        if (key === "choose") {
            lines.push(String(value));
            continue;
        }
        if (key === "notes")
            continue;
        if (Array.isArray(value) && !value.length)
            continue;
        const body = typeof value === "string" ? value : JSON.stringify(value, null, 2);
        const size = key === "product" || key === "products" ? body.length : 2200;
        lines.push(key, ...outsideBlock(body.slice(0, size)));
        if (body.length > size)
            lines.push("Read the rest with exodus brand pull --json.");
    }
    for (const note of safe.notes) {
        lines.push("Note", ...outsideBlock(note.name + "\n" + note.content.slice(0, 1600)));
        if (note.content.length > 1600)
            lines.push("Read the rest with exodus brand knowledge show " + note.id);
    }
    for (const g of gaps)
        lines.push((g.reason === "empty" ? "No saved " + g.part : "Could not read " + g.part) + ". " + g.impact);
    return { code: 0, lines };
}
export async function runPull() {
    printResult(await brandPull(process.argv.slice(4)));
}
