import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
export function sha256Text(text) {
    return createHash("sha256").update(text, "utf8").digest("hex");
}
function sha256Bytes(bytes) {
    return createHash("sha256").update(bytes).digest("hex");
}
const NOT_CONTENT = /^(\.DS_Store|Thumbs\.db|__pycache__|.*\.pyc)$/;
function entriesUnder(dir, prefix = "") {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (NOT_CONTENT.test(entry.name))
            continue;
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.isDirectory())
            out.push(...entriesUnder(path.join(dir, entry.name), rel));
        else if (entry.isFile())
            out.push({ rel, link: false });
        else if (entry.isSymbolicLink())
            out.push({ rel, link: true });
    }
    return out;
}
export function hashSkillDir(dir, transform) {
    const all = createHash("sha256");
    for (const { rel, link } of entriesUnder(dir).sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0))) {
        const full = path.join(dir, ...rel.split("/"));
        if (link) {
            all.update(`${rel}\0link:${fs.readlinkSync(full)}\n`);
            continue;
        }
        let bytes = fs.readFileSync(full);
        if (transform) {
            const text = bytes.toString("utf8");
            const changed = transform(text);
            if (changed !== text)
                bytes = Buffer.from(changed, "utf8");
        }
        all.update(`${rel}\0${sha256Bytes(bytes)}\n`);
    }
    return all.digest("hex");
}
