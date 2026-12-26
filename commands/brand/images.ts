import { requireLocalPath } from "../../lib/read-bytes.js";
import fs from "node:fs";
import path from "node:path";
import { apiGetDashboard, apiPostDashboard } from "../../lib/client.js";
import { sniffImageType, BRAND_IMAGE_MAX_BYTES } from "../../lib/image-sniff.js";

// ── Subcommand: images (DEV-2) ────────────────────────────────────
// Bearer-authed brand-identity uploads so onboarding agents never need the
// dashboard UI. Validation is content-based (magic bytes) and per-file: one
// bad file is skipped with a reason, the rest go through. Bytes go straight
// to Convex storage via minted upload URLs — they never proxy through Vercel.

const BRAND_IMAGE_KINDS = ["founder", "product", "reference"] as const;
type BrandImageKind = (typeof BRAND_IMAGE_KINDS)[number];

interface BrandImageEntry {
  storageId: string;
  url: string | null;
  size?: number;
  contentType?: string;
}

interface BrandImagesListResponse {
  brand: string;
  founder: BrandImageEntry[];
  product: BrandImageEntry[];
  reference: BrandImageEntry[];
  error?: string;
}

interface AttachResponse {
  added: number;
  skipped: { storageId: string; reason: string }[];
  total: number;
  error?: string;
}

export async function runImagesAdd(
  files: string[],
  flags: Record<string, string | boolean>,
): Promise<void> {
  const kind = typeof flags["kind"] === "string" ? (flags["kind"] as string) : "";
  if (!BRAND_IMAGE_KINDS.includes(kind as BrandImageKind)) {
    console.error(
      `Error: brand images add requires --kind ${BRAND_IMAGE_KINDS.join("|")}. ` +
        `(Logo stays a dashboard upload — it replaces rather than appends.)`,
    );
    process.exit(1);
    return;
  }
  if (files.length === 0) {
    console.error("Error: brand images add requires at least one file.");
    process.exit(1);
    return;
  }

  // Client-side validation first: content sniff + size cap, per file.
  const valid: { file: string; buf: Buffer; mime: string }[] = [];
  const skipped: { file: string; reason: string }[] = [];
  for (const file of files) {
    let buf: Buffer;
    try {
      buf = fs.readFileSync(requireLocalPath(file));
    } catch {
      skipped.push({ file, reason: "unreadable (does the path exist?)" });
      continue;
    }
    if (buf.length > BRAND_IMAGE_MAX_BYTES) {
      skipped.push({
        file,
        reason: `too large (${(buf.length / 1024 / 1024).toFixed(1)}MB > 15MB)`,
      });
      continue;
    }
    const sniffed = sniffImageType(buf);
    if (!sniffed) {
      skipped.push({ file, reason: "not a png/jpg/webp (content check failed)" });
      continue;
    }
    valid.push({ file, buf, mime: sniffed.mime });
  }
  for (const s of skipped) {
    console.error(`  skipped ${path.basename(s.file)}: ${s.reason}`);
  }
  if (valid.length === 0) {
    console.error("Error: no valid image files to upload.");
    process.exit(1);
    return;
  }

  // Mint one upload URL + single-use receipt per valid file, then POST bytes straight to storage.
  const mint = await apiPostDashboard<{
    uploads?: { url: string; receiptId: string }[];
    error?: string;
  }>("/api/brands/images/upload-url", { count: valid.length });
  if (
    !mint.ok ||
    !Array.isArray(mint.data.uploads) ||
    mint.data.uploads.length < valid.length ||
    !mint.data.uploads.every((u) => typeof u?.url === "string" && typeof u?.receiptId === "string" && u.url && u.receiptId)
  ) {
    console.error(`Error: ${mint.data.error ?? `HTTP ${mint.status} minting upload URLs`}`);
    process.exit(1);
    return;
  }
  const uploads: { storageId: string; receiptId: string }[] = [];
  const uploadedFiles: string[] = [];
  for (let i = 0; i < valid.length; i++) {
    const { file, buf, mime } = valid[i];
    const minted = mint.data.uploads[i];
    try {
      const res = await fetch(minted.url, {
        method: "POST",
        headers: { "Content-Type": mime },
        body: new Uint8Array(buf),
      });
      const body = JSON.parse(await res.text()) as { storageId?: string };
      if (!res.ok || !body.storageId) throw new Error(`HTTP ${res.status}`);
      uploads.push({ storageId: body.storageId, receiptId: minted.receiptId });
      uploadedFiles.push(file);
    } catch (err) {
      console.error(
        `  skipped ${path.basename(file)}: storage upload failed (${err instanceof Error ? err.message : String(err)})`,
      );
    }
  }
  if (uploads.length === 0) {
    console.error("Error: every storage upload failed.");
    process.exit(1);
    return;
  }

  const attach = await apiPostDashboard<AttachResponse>("/api/brands/images", {
    kind,
    uploads,
  });
  if (!attach.ok) {
    console.error(`Error: ${attach.data.error ?? `HTTP ${attach.status} attaching images`}`);
    process.exit(1);
    return;
  }
  for (const s of attach.data.skipped ?? []) {
    console.error(`  server skipped ${s.storageId}: ${s.reason}`);
  }
  for (const f of uploadedFiles) console.log(`  uploaded ${path.basename(f)}`);
  console.log(
    `✓ ${kind}: ${attach.data.added} added (brand now has ${attach.data.total} ${kind} image${attach.data.total === 1 ? "" : "s"})`,
  );
}

export async function runImagesList(): Promise<void> {
  const res = await apiGetDashboard<BrandImagesListResponse>("/api/brands/images");
  if (!res.ok) {
    console.error(`Error: ${res.data.error ?? `HTTP ${res.status}`}`);
    process.exit(1);
    return;
  }
  console.log(`brand: ${res.data.brand}`);
  for (const kind of BRAND_IMAGE_KINDS) {
    const entries = res.data[kind] ?? [];
    console.log(`${kind}: ${entries.length}`);
    for (const e of entries) {
      const meta = [kind, e.contentType].filter(Boolean).join(", ");
      console.log(`  [${meta}] ${e.url ?? e.storageId}`);
    }
  }
}
