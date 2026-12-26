import { requireLocalPath } from "../../lib/read-bytes.js";
import fs from "node:fs";
import path from "node:path";
import { apiGetDashboard, apiPostDashboard } from "../../lib/client.js";
import { sniffImageType, BRAND_IMAGE_MAX_BYTES } from "../../lib/image-sniff.js";
const BRAND_IMAGE_KINDS = ["founder", "product", "reference"];
export async function runImagesAdd(files, flags) {
    const kind = typeof flags["kind"] === "string" ? flags["kind"] : "";
    if (!BRAND_IMAGE_KINDS.includes(kind)) {
        console.error(`Error: brand images add requires --kind ${BRAND_IMAGE_KINDS.join("|")}. ` +
            `(Logo stays a dashboard upload — it replaces rather than appends.)`);
        process.exit(1);
        return;
    }
    if (files.length === 0) {
        console.error("Error: brand images add requires at least one file.");
        process.exit(1);
        return;
    }
    const valid = [];
    const skipped = [];
    for (const file of files) {
        let buf;
        try {
            buf = fs.readFileSync(requireLocalPath(file));
        }
        catch {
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
    const mint = await apiPostDashboard("/api/brands/images/upload-url", { count: valid.length });
    if (!mint.ok ||
        !Array.isArray(mint.data.uploads) ||
        mint.data.uploads.length < valid.length ||
        !mint.data.uploads.every((u) => typeof u?.url === "string" && typeof u?.receiptId === "string" && u.url && u.receiptId)) {
        console.error(`Error: ${mint.data.error ?? `HTTP ${mint.status} minting upload URLs`}`);
        process.exit(1);
        return;
    }
    const uploads = [];
    const uploadedFiles = [];
    for (let i = 0; i < valid.length; i++) {
        const { file, buf, mime } = valid[i];
        const minted = mint.data.uploads[i];
        try {
            const res = await fetch(minted.url, {
                method: "POST",
                headers: { "Content-Type": mime },
                body: new Uint8Array(buf),
            });
            const body = JSON.parse(await res.text());
            if (!res.ok || !body.storageId)
                throw new Error(`HTTP ${res.status}`);
            uploads.push({ storageId: body.storageId, receiptId: minted.receiptId });
            uploadedFiles.push(file);
        }
        catch (err) {
            console.error(`  skipped ${path.basename(file)}: storage upload failed (${err instanceof Error ? err.message : String(err)})`);
        }
    }
    if (uploads.length === 0) {
        console.error("Error: every storage upload failed.");
        process.exit(1);
        return;
    }
    const attach = await apiPostDashboard("/api/brands/images", {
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
    for (const f of uploadedFiles)
        console.log(`  uploaded ${path.basename(f)}`);
    console.log(`✓ ${kind}: ${attach.data.added} added (brand now has ${attach.data.total} ${kind} image${attach.data.total === 1 ? "" : "s"})`);
}
export async function runImagesList() {
    const res = await apiGetDashboard("/api/brands/images");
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
