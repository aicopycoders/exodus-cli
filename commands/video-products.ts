/**
 * `exodus video products [--json]`: lists the active products on the caller's brand with each product's id
 * (for `exodus video job prep --product <productId>`), name, and whether it has a pack photo.
 */
import type { FlowResult, VideoDeps } from "./video-job-deps.js";
import { JOB_PATH, jobApiError } from "./video-job.js";

export const PRODUCTS_PATH = `${JOB_PATH}/products`;

export const PRODUCTS_USAGE = `  exodus video products [--json]
    This brand's products: each id (for --product), its name, and if it has a pack photo. A film needs one.`;

export interface ProductRow {
  productId: string;
  name: string;
  hasPackPhoto: boolean;
}

/** `exodus video products [--json]`: `args` are the words after `products`. */
export async function productsCommand(args: readonly string[], deps: Pick<VideoDeps, "get">): Promise<FlowResult> {
  let json = false;
  for (const arg of args) {
    if (arg === "--json") {
      json = true;
      continue;
    }
    return { code: 1, lines: [`exodus video products takes only [--json], not "${arg}".`], usage: true };
  }
  const res = await deps.get(PRODUCTS_PATH);
  if (!res.ok) {
    const line = jobApiError(res, "exodus video products");
    return {
      code: 1,
      lines: json
        ? [JSON.stringify({ ok: false, ...(res.status ? { status: res.status } : {}), error: line })]
        : [line],
    };
  }
  const products = (res.data as { products?: unknown } | null)?.products;
  if (!Array.isArray(products)) {
    const line = "The server's answer was empty. Try again in a minute.";
    return { code: 1, lines: json ? [JSON.stringify({ ok: false, error: line })] : [line] };
  }
  const rows = products as ProductRow[];
  if (json) return { code: 0, lines: [JSON.stringify({ ok: true, products: rows })] };
  if (rows.length === 0) return { code: 0, lines: ["This brand has no products yet. Add one in Brand → Products (/brand/products) on the dashboard."] };
  return {
    code: 0,
    lines: rows.map((row) =>
      row.hasPackPhoto
        ? `${row.productId}  pack photo: yes  ${row.name}`
        : `${row.productId}  pack photo: no   ${row.name} (add a photo of its pack in Brand → Products before a film)`,
    ),
  };
}

/** Runs `exodus video products ...`; `args` start at "products". */
export async function runProductsCommand(args: readonly string[], deps: Pick<VideoDeps, "get">): Promise<void> {
  const json = args.slice(1).includes("--json");
  const result = await productsCommand(args.slice(1), deps);
  if (result.usage) {
    if (json) console.log(JSON.stringify({ ok: false, error: result.lines[0] ?? "" }));
    else console.error(`Error: ${result.lines[0] ?? ""}`);
    return void (process.exitCode = 1);
  }
  const write = result.code !== 0 && !json ? console.error : console.log;
  for (const line of result.lines) write(line);
  if (result.code !== 0) process.exitCode = result.code;
}
