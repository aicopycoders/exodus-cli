import { createHash } from "node:crypto";
import { redactSecrets } from "../../lib/crash-scrub.js";
import fs from "node:fs";
import { apiGet, apiPost, apiPostDashboard, getDashboardUrl, type ApiResponse } from "../../lib/client.js";
import { BRAND_IMAGE_MAX_BYTES, sniffImageType } from "../../lib/image-sniff.js";
import { promptYesNo } from "../../lib/prompts.js";

const base = "/api/v2/member/products";
const cmd = "exodus brand products";
const roles = ["packaging", "label-close-up", "in-use", "result", "other"];
const fields = { "--name": "name", "--description": "description", "--visual-lock": "visualLockLine",
  "--form": "physicalForm", "--usage": "howItIsUsed" };

export const PRODUCTS_HELP = `
  ${cmd} list [--all] [--json]   Include archived products with --all
  ${cmd} add "Name" [options] [--json]
  ${cmd} edit <id> [options] [--json]
    Use a regular PNG, JPEG or WebP file up to 15 MB.
    Options: --description TEXT, --visual-lock TEXT, --form TEXT, --usage TEXT,
             --file product.json, --name TEXT (edit). Use "" to clear optional text.
             Repeat --photo FILE --role ${roles.join("|")} for each picture.
  ${cmd} remove <id> [--yes] [--json]   Archive after confirmation
  ${cmd} restore <id> [--json]`;

type Photo = { file: string; role: string };
type Annotation = { storageId: string; roles: string[] };
type Saved = Failure & { brand: string; productId: string; duplicate?: boolean; remaining?: number;
  replacementHashes?: string[]; photos?: (Annotation & { sha256?: string; attached: boolean })[] };
type Product = { physicalForm?: string; howItIsUsed?: string; visualLockLine?: string;
  productId: string; name: string; description: string; photoCount: number; hasPackPhoto: boolean;
  archived: boolean; photoRoles: Annotation[]; referenceImageStorageIds: string[] };
type Failure = { error?: string | { message?: string } };

function checked<T extends Failure>(res: ApiResponse<T>): T {
  if (res.status === 404) throw Error(`This server doesn't support product commands yet. Use ${getDashboardUrl()}/brand/products`);
  if (res.ok) return res.data;
  const error = res.data?.error;
  throw Error((typeof error === "string" ? error : error?.message) || `Product request failed (HTTP ${res.status}).`);
}

function parse(args: string[]) {
  for (const [i, arg] of args.entries()) {
    const file = /^(--photo|--file)(?:=(.*))?$/s.exec(arg);
    if (file && /^(?:[a-z][a-z0-9+.-]*:)?\/\/|^(?:https?|file|data|blob):/i.test((file[2] ?? args[i + 1] ?? "").trim())) {
      throw Error(`${file[1]} needs a file on this computer.`);
    }
  }
  const action = args.shift();
  if (!action || !["add", "edit", "list", "remove", "restore"].includes(action)) throw Error(PRODUCTS_HELP.trim());
  const photos: Photo[] = [];
  const patch: Record<string, string> = {};
  let data: Record<string, unknown> = {};
  let all = false, yes = false;
  function value(flag: string) {
    const next = args.shift();
    if (next === undefined || next.startsWith("--")) throw Error(`Give a value for ${flag}.`);
    return next;
  }
  if (action !== "list" && (action !== "add" || !args[0]?.startsWith("--"))) {
    patch[action === "add" ? "name" : "productId"] = value(action);
  }
  while (args.length) {
    const flag = args.shift()!;
    if (action === "list" && flag === "--all") all = true;
    else if (action === "remove" && flag === "--yes") yes = true;
    else if (action !== "edit" && action !== "add") throw Error(`Unexpected option for ${action}: ${flag}`);
    else if (flag === "--file") {
      const file = value(flag);
      try { data = JSON.parse(readFile(file).toString("utf8")); }
      catch { throw Error("Could not read the product file. Check its path and JSON."); }
      const allowed = [...Object.values(fields), "referenceImageStorageIds", "photoRoles"];
      if (!data || typeof data !== "object" || Array.isArray(data) || Object.keys(data).some(k => !allowed.includes(k))) {
        throw Error(`Give a JSON object with product fields: ${allowed.join(", ")}.`);
      }
    } else if (flag === "--photo") {
      const file = value(flag);
      const role = args.shift() === "--role" ? value("--role") : "";
      if (!roles.includes(role)) throw Error(`Follow each --photo FILE with --role ${roles.join("|")}.`);
      photos.push({ file, role });
    } else if (Object.hasOwn(fields, flag) && (flag !== "--name" || action === "edit")) {
      patch[fields[flag as keyof typeof fields]] = value(flag);
    } else throw Error(`Unknown option for ${action}: ${flag}`);
  }
  const body = { ...data, ...patch };
  if (action === "add" && (typeof body.name !== "string" || !body.name.trim())) throw Error("Give the product a name.");
  if (action === "edit" && Object.keys(body).length === 1 && !photos.length) throw Error("Give a field or photo to edit.");
  if (action !== "add" && action !== "list" && !/^[a-zA-Z0-9_-]+$/.test(patch.productId)) throw Error("Choose an id from the product list.");
  return { action, body, photos, all, yes };
}

function readFile(file: string) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.size > BRAND_IMAGE_MAX_BYTES) throw Error("Choose a regular file up to 15 MB.");
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const current = fs.fstatSync(fd);
    if (!current.isFile() || current.dev !== stat.dev || current.ino !== stat.ino || current.size !== stat.size) {
      throw Error("File changed. Try again.");
    }
    const bytes = Buffer.alloc(stat.size);
    for (let read = 0, got = 1; read < stat.size; read += got) {
      got = fs.readSync(fd, bytes, read, stat.size - read, read);
      if (!got) throw Error("Could not read the file.");
    }
    return bytes;
  } finally { fs.closeSync(fd); }
}

class PhotoRefused extends Error {}

function refusal(res: ApiResponse<Failure & { skipped?: { reason?: string }[] }>, fallback: string) {
  const error = res.data?.error;
  return new PhotoRefused((typeof error === "string" ? error : error?.message) || res.data?.skipped?.[0]?.reason || fallback);
}

async function upload(bytes: Buffer, mime: string, { brand: activeBrandOverride, productId }: Saved) {
  const path = "/api/brands/images";
  const opts = { activeBrandOverride };
  const mint = await apiPostDashboard<Failure & { uploads: { url: string; receiptId: string }[] }>(path + "/upload-url", { count: 1, productId }, opts);
  const ticket = mint.ok && mint.data.uploads?.[0];
  if (!ticket || !ticket.url || !ticket.receiptId) throw refusal(mint, "Could not start the upload.");
  const response = await fetch(ticket.url, { method: "POST", headers: { "Content-Type": mime }, redirect: "error", body: new Uint8Array(bytes) });
  const { storageId } = await response.json() as { storageId?: string };
  if (!response.ok || !storageId) throw Error("Upload failed.");
  const uploads = [{ storageId, receiptId: ticket.receiptId }];
  const attach = await apiPostDashboard<Failure & { added: number; skipped?: { reason?: string }[] }>(path, { productId, kind: "product", uploads }, opts);
  if (!attach.ok || attach.data.added !== 1) throw refusal(attach, "Could not save this photo.");
  return storageId;
}

async function attachPhotos(photos: Photo[], saved: Saved) {
  const { brand, productId, duplicate } = saved;
  const planned = new Map<string, Annotation>();
  const requested = new Map<Photo, string>();
  let remaining = saved.remaining ?? Infinity;
  let error: string | undefined;
  for (const photo of photos) {
    try {
      const bytes = readFile(photo.file);
      const type = sniffImageType(bytes);
      if (!type) continue;
      const hash = createHash("sha256").update(bytes).digest();
      const key = hash.toString("hex"), base64 = hash.toString("base64");
      const matches = (sha?: string) => sha === key || sha === base64;
      const prior = saved.photos?.find(p => matches(p.sha256));
      let entry = planned.get(key);
      if (prior?.roles.includes(photo.role)) {
        requested.set(photo, prior.storageId);
        continue;
      }
      if (duplicate) continue;
      if (!entry) {
        const needsSlot = !prior?.attached && !saved.replacementHashes?.some(matches);
        if (needsSlot && remaining <= 0) {
          error = "No more photo slots. Remove a picture before retrying.";
          continue;
        }
        const storageId = prior?.storageId ?? await upload(bytes, type.mime, saved);
        if (needsSlot) remaining--;
        entry = { storageId, roles: [] };
        planned.set(key, entry);
      }
      if (!entry.roles.includes(photo.role)) entry.roles.push(photo.role);
      requested.set(photo, entry.storageId);
    } catch (e) {
      // Only the server's own refusal is shown; a network error can carry the signed upload URL.
      if (e instanceof PhotoRefused) error = e.message;
    }
  }
  if (planned.size) {
    try {
      const appendPhotos = [...planned.values()];
      const { keptPhotoIds } = checked(await apiPost<Failure & { keptPhotoIds?: Record<string, string> }>(
        base + "/edit", { productId, appendPhotos }, { activeBrandOverride: brand }));
      for (const [photo, id] of requested) requested.set(photo, keptPhotoIds?.[id] ?? id);
    } catch (e) {
      if (e instanceof Error) error = e.message;
    }
  }
  return { requested, error };
}

function summary(p: Product) {
  return `${p.name} (${p.productId})${p.archived ? " [archived]" : ""} — ${p.description || "No description"}` +
    ` · ${p.photoCount} photo${p.photoCount === 1 ? "" : "s"} · pack photo: ${p.hasPackPhoto ? "yes" : "no"}`;
}

async function list(all: boolean, activeBrandOverride?: string) {
  const res = await apiGet<Failure & { products: Product[] }>(base + (all ? "?all=1" : ""), { activeBrandOverride });
  const { products } = checked(res);
  if (!Array.isArray(products)) throw Error("Could not read the product list.");
  return products;
}

export async function runProducts(args: string[]) {
  const json = args.includes("--json");
  const show = (data: object, text: string) => console.log(json
    ? JSON.stringify(data, (key, value) => {
        if (key === "referenceImageStorageIds" || key === "storageId") return undefined;
        return typeof value === "string" ? redactSecrets(value) : value;
      })
    : redactSecrets(text));
  let nextCheck: string | undefined, confirmed: string | undefined, label: string | undefined;
  try {
    const { action, body, photos, all, yes } = parse(args.filter(a => a !== "--json"));
    if (action === "list") {
      const products = await list(all);
      return show({ ok: true, products }, products.map(summary).join("\n") || `No products here. Try ${cmd} add "Name".`);
    }
    if (action === "remove" && !yes) {
      if (json || !process.stdin.isTTY) throw Error("Confirm the archive with --yes.");
      if (!await promptYesNo(redactSecrets(`Archive product ${body.productId}?`))) return show({}, "Product kept.");
    }
    nextCheck = `Check the active brand and run ${cmd} list --all before retrying.`;
    const response = await apiPost<Saved>(base + "/" + action, photos.length ? { ...body, withPhotos: true } : body);
    if (response.status >= 400 && response.status < 500) nextCheck = undefined;
    const result = checked(response);
    const { brand, productId, duplicate } = result;
    if (!/^[a-zA-Z0-9_-]+$/.test(productId || "") || !brand) throw Error("Could not confirm the save.");
    confirmed = productId;
    label = duplicate ? "Already exists" : action === "remove" ? "Archived" : action === "restore" ? "Restored" : "Saved";
    nextCheck = `Check brand ${brand} with ${cmd} list --all before retrying.`;
    const { requested, error: photoError } = await attachPhotos(photos, result);
    const product = (await list(true, brand)).find(p => p.productId === productId);
    if (!product) throw Error("Could not verify the product.");
    const failed = photos.filter(photo => {
      const id = requested.get(photo);
      return !id || !product.referenceImageStorageIds?.includes(id) ||
        !product.photoRoles?.some(p => p.storageId === id && p.roles.includes(photo.role));
    });
    const ok = !failed.length;
    const retry = failed.map(p => `--photo '${p.file.replaceAll("'", "'\\''")}' --role ${p.role}`).join(" ");
    const next = product.archived ? `To bring it back, run ${cmd} restore ${productId}`
      : !ok ? `Check the missing photos (PNG, JPEG or WebP up to 15 MB) and retry: ${cmd} edit ${productId} ${retry}`
      : product.hasPackPhoto ? `Use --product ${productId} for video prep.`
      : `Add a pack photo with ${cmd} edit ${productId} --photo pack.jpg --role packaging`;
    const error = ok ? undefined : photoError ?? "Some photos were not saved.";
    const details = [
      ["Visual lock", "visualLockLine"], ["Form", "physicalForm"], ["Usage", "howItIsUsed"],
    ] as const;
    const saved = details.filter(([, field]) => field in body && !duplicate)
      .map(([title, field]) => `${title}: ${product[field] || "cleared"}`);
    const line = [summary(product), ...saved].join(" · ");
    show({ ok, product, duplicate, error, next }, `${label}: ${line}\n${error ? error + " " : ""}${next}`);
    if (!ok) process.exitCode = 1;
  } catch (e) {
    const error = confirmed ? `${label}: ${confirmed}. Could not verify its current details or photos.`
      : nextCheck ? "Could not confirm whether the product was saved."
      : e instanceof Error ? e.message : "Product command failed.";
    if (json) show({ ok: false, error, productId: confirmed, next: nextCheck }, error);
    else console.error(redactSecrets([error, nextCheck].filter(Boolean).join(" ")));
    process.exitCode = 1;
  }
}
