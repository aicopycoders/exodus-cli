import { isLocalPath } from "../../lib/read-bytes.js";
import { createHash } from "node:crypto";
import { apiGet, apiPost } from "../../lib/client.js";
import { memberError, memberText } from "../../lib/crash-scrub.js";
import { elementPhotoType } from "../../lib/image-sniff.js";
import { terminalText } from "./info.js";
import { promptYesNo } from "../../lib/prompts.js";
import { readFile } from "./products.js";
export const LIBRARY_HELP = `
  exodus brand elements list [--kind character|location|prop] [--json]
  exodus brand elements add --kind KIND --name NAME --photo FILE [--json]
  exodus brand elements rename ID --name NAME [--json]
  exodus brand elements archive ID [--yes] [--json]
  exodus brand rules list [--scope workspace|brand|workflow] [--json]
  exodus brand rules add --scope SCOPE --file rule.json [--json]
  exodus brand rules edit ID --file rule.json [--json]
  exodus brand rules remove ID [--yes] [--json]
    Rule fields: text, directive (always or never), conditions ({"source":"brief"},
    swipe or organic, {} clears), locked (workspace only), workflowId (workflow add).
    For rename, archive, edit and remove, pass --expected-updated-at NUMBER
    from list or review interactively. JSON and piped input require the number.`;
function checked(res) {
    if (res.status === 404)
        throw Error("This server lacks this command. Open the Brand page in the dashboard.");
    const error = res.data?.error;
    if (!res.ok)
        throw Error((typeof error === "string" ? error : error?.message) || "Request failed. Check the list before retrying.");
    if (!res.data?.brand)
        throw Error("Could not verify the brand. Check the list before retrying.");
    return res.data;
}
function local(file, limit) {
    if (isLocalPath(file)) {
        try {
            return readFile(file, limit);
        }
        catch { }
    }
    throw Error("Choose a regular local photo up to 15 MB or a rule file up to 64 KiB.");
}
function validRule(data, adding) {
    const keys = ["directive", "conditions", "text", "locked", ...(adding ? ["scope", "workflowId"] : [])];
    if (!Object.keys(data).length || Object.keys(data).some(k => !keys.includes(k)))
        return false;
    const { text, directive, locked, workflowId, scope, conditions } = data;
    if ((adding || text !== undefined) && (typeof text !== "string" || !text.trim() || text.trim().length > 4000))
        return false;
    if ((adding || directive !== undefined) && directive !== "always" && directive !== "never")
        return false;
    if (locked !== undefined && typeof locked !== "boolean")
        return false;
    if (scope !== undefined && scope !== "brand" && scope !== "workspace" && scope !== "workflow")
        return false;
    if (workflowId !== undefined && (typeof workflowId !== "string" || !workflowId.trim()))
        return false;
    if (conditions === undefined)
        return true;
    if (!conditions || typeof conditions !== "object" || Array.isArray(conditions))
        return false;
    return Object.entries(conditions).every(([k, v]) => k === "source" && ["brief", "swipe", "organic"].includes(v));
}
function ruleFile(file, adding) {
    const bytes = local(file, 65536);
    try {
        const data = JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(bytes));
        if (data && typeof data === "object" && !Array.isArray(data) && validRule(data, adding))
            return data;
    }
    catch { }
    throw Error("Use a UTF-8 JSON object with rule fields. See brand rules --help.");
}
export async function runLibrary(args) {
    const json = args.includes("--json");
    const [group, action, ...rest] = args.filter(a => a !== "--json");
    const rules = group === "rules", base = "/api/v2/member/" + group;
    const usage = () => Error(LIBRARY_HELP.trim());
    const display = (data, text) => console.log(json
        ? JSON.stringify({ ok: true, ...data }, (_, value) => typeof value === "string" ? memberText(value, true) : value)
        : terminalText(memberText(text, true)));
    function project(row) {
        const { id, updatedAt, kind, name, handle, archived, source, scope, directive, text, workflowId, locked, conditions } = row;
        if (!id || !Number.isSafeInteger(updatedAt))
            throw Error("Check the list before retrying.");
        return rules ? { id, updatedAt, scope, directive, text, workflowId, locked, conditions: conditions && { source: conditions.source } }
            : { id, updatedAt, kind, name, handle, archived, source, preview: "/brand/cast-and-places" };
    }
    const label = (r) => r.id + " " + r.updatedAt + " " + (rules
        ? [r.scope, r.workflowId, r.conditions?.source ?? "any", r.locked ? "locked" : "unlocked", r.directive, r.text.replace(/[\n\t\r]/g, " ")].join(" ")
        : [r.kind, "@" + r.handle, r.name.replace(/[\n\t\r]/g, " "), r.archived ? "archived" : "", "/brand/cast-and-places"].join(" "));
    try {
        const adding = action === "add", listing = action === "list";
        const removing = action === (rules ? "remove" : "archive");
        if (!adding && !listing && !removing && action !== (rules ? "edit" : "rename"))
            throw usage();
        const id = adding || listing ? undefined : rest.shift();
        if (!adding && !listing && (!id || !/^\w[\w-]*$/.test(id)))
            throw usage();
        const flags = new Map();
        while (rest.length) {
            const flag = rest.shift(), value = flag === "--yes" ? "yes" : rest.shift();
            if (!value?.trim() || value.startsWith("--") || flags.has(flag))
                throw usage();
            flags.set(flag, value);
        }
        function take(flag) {
            const value = flags.get(flag);
            flags.delete(flag);
            return value;
        }
        const scope = rules && (listing || adding) ? take("--scope") : undefined;
        const kind = !rules && (listing || adding) ? take("--kind") : undefined;
        if (kind && !["character", "location", "prop"].includes(kind))
            throw usage();
        if (scope && !["workspace", "brand", "workflow"].includes(scope))
            throw usage();
        const name = !rules && !listing && !removing ? take("--name")?.trim() : undefined;
        const photo = !rules && adding ? take("--photo") : undefined;
        const file = rules && !listing && !removing ? take("--file") : undefined;
        const stamp = id && take("--expected-updated-at"), yes = removing && take("--yes");
        if (flags.size || (name && name.length > 120))
            throw usage();
        let brand;
        let body = {};
        if (!listing && !removing) {
            if (rules) {
                if (!file)
                    throw usage();
                body = ruleFile(file, adding);
                if (scope && body.scope !== undefined && scope !== body.scope)
                    throw usage();
                if (adding)
                    body.scope = scope ?? body.scope ?? "brand";
            }
            else {
                if (!name)
                    throw usage();
                body.name = name;
            }
        }
        if (listing || id) {
            const data = checked(await apiGet(base));
            brand = data.brand;
            const rows = (rules ? data.rules : data.elements).filter(r => (!kind || r.kind === kind) && (!scope || r.scope === scope));
            if (listing)
                return display({ brand, [group]: rows.map(project) }, rows.map(label).join("\n") || "No " + group + ".");
            const row = rows.find(r => r.id === id);
            if (!row || !Number.isSafeInteger(row.updatedAt))
                throw Error("Check the selected brand and id.");
            if (stamp && String(row.updatedAt) !== stamp)
                throw Error("This item changed. Review the list again.");
            if (!stamp || (removing && !yes)) {
                if (json || !process.stdin.isTTY)
                    throw Error("Pass --expected-updated-at from list and confirm archive or remove with --yes.");
                const preview = removing ? "" : "\nProposed changes " + JSON.stringify(body);
                if (!await promptYesNo(terminalText(memberText(brand + " " + label(row) + preview + "\nConfirm " + action + "?", true))))
                    return display({}, "Kept.");
            }
            body = { ...body, id, expectedUpdatedAt: row.updatedAt };
        }
        if (adding && !rules) {
            if (!kind || !photo)
                throw usage();
            const bytes = local(photo), type = elementPhotoType(bytes);
            if (!type)
                throw Error("Choose a complete PNG, JPEG or WebP photo.");
            const hash = createHash("sha256").update(bytes).digest();
            const match = { kind, name, hashes: [hash.toString("hex"), hash.toString("base64")] };
            const ticket = checked(await apiPost(base + "/upload-url", { match }));
            brand = ticket.brand;
            if (ticket.duplicate)
                return display({ brand, ...project(ticket), duplicate: true }, "Already saved " + label(ticket));
            if (!ticket.url || !ticket.receiptId)
                throw Error("Could not start the upload.");
            let storageId;
            try {
                const res = await fetch(ticket.url, { method: "POST", redirect: "error", headers: { "Content-Type": type.mime }, body: new Uint8Array(bytes) });
                if (res.ok)
                    storageId = (await res.json()).storageId;
            }
            catch { }
            if (typeof storageId !== "string" || !storageId)
                throw Error("Photo upload failed. Try again.");
            body = { name, kind, upload: { receiptId: ticket.receiptId, storageId } };
        }
        const row = checked(await apiPost(base + "/" + action, body, { activeBrandOverride: brand }));
        if ((brand && row.brand !== brand) || (id && row.id !== id))
            throw Error("Verify the selected brand and id.");
        display({ brand: row.brand, ...project(row), duplicate: row.duplicate, removed: action === "remove" || undefined }, (row.duplicate ? "Already saved " : action === "remove" ? "Removed " : "Saved ") + label(row));
    }
    catch (e) {
        const error = terminalText(memberError(e instanceof Error ? e.message : "Request failed."));
        if (json)
            console.log(JSON.stringify({ ok: false, error }));
        else
            console.error(error);
        process.exitCode = 1;
    }
}
