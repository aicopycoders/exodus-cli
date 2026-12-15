import fs from "node:fs";
import { memberError } from "../lib/crash-scrub.js";
import { apiPost } from "../lib/client.js";
import { readBytes } from "../lib/read-bytes.js";
const help = {
    "image/edit": "exodus image edit <id> --prompt <text> [--quote <id>] [--request <id>] [--json]\nGet a free price for one new picture. Repeat with the quote to start. For retries, use the same --request on both commands.",
    "image/rig": "exodus image rig <id> --file inputs.json [--quote <id>] [--json]\nPreview a saved rig with adCopy, steering or name. No price yet. Exits 1.",
    "genesis/edit": "exodus genesis edit --id <id> --variant <n> --note <text> [--quote <id>] [--json]\nPreview a change to one variant (first is 1). No price yet. Exits 1.",
};
export function pictureHelp() {
    const action = process.argv[2] + "/" + process.argv[3];
    return help[action] ?? null;
}
function readInputs(file) {
    if (/^(?:[a-z][a-z0-9+.-]+:|\/\/)/i.test(file.trim()))
        throw Error();
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 1024 * 1024)
        throw Error();
    const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
        const current = fs.fstatSync(fd);
        if (!current.isFile() || current.nlink !== 1 || current.ino !== stat.ino || current.dev !== stat.dev ||
            current.size !== stat.size)
            throw Error();
        const bytes = readBytes(fd, stat.size);
        if (fs.readSync(fd, Buffer.alloc(1), 0, 1, stat.size))
            throw Error();
        const obj = JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(bytes));
        if (!obj || !Object.keys(obj).length || Object.entries(obj).some(([k, value]) => !["adCopy", "steering", "name"].includes(k) || typeof value !== "string" || !value.trim()))
            throw Error();
        return obj;
    }
    finally {
        fs.closeSync(fd);
    }
}
const printable = (text) => memberError(text) === text && !/[a-f0-9]{64}|[\p{Cc}\p{Cf}]/iu.test(text);
const identifier = (id) => typeof id === "string" && /^[\w-]{1,100}$/.test(id) && printable(id);
const errors = {
    400: "Check the brand, id and inputs.",
    401: "Use your personal Exodus key.",
    403: "Choose a brand you manage.",
    404: "This server does not support this command yet. Use the dashboard.",
    409: "Check the run in the dashboard. Request a new price if the edit has changed or expired.",
    429: "Too many jobs. Try again later.",
};
export async function pictureCommand(action, flags) {
    const json = process.argv.includes("--json");
    function fail(error, preview) {
        process.exitCode = 1;
        console.log(json ? JSON.stringify({ ok: false, ...preview, error }) : error);
    }
    const args = process.argv.slice(3);
    const id = action === "genesis/edit" ? flags.id : args[1];
    const fields = action === "image/rig" ? ["file"] : action === "image/edit" ? ["prompt", "request"] : ["id", "variant", "note"];
    const allowed = [...fields, "quote", "json"];
    const { prompt, quote, request, note, variant, file } = flags;
    const usage = help[action].split("\n")[0];
    const seen = new Set();
    for (let i = action === "genesis/edit" ? 1 : 2; i < args.length; i++) {
        const flag = args[i].slice(2);
        if (!args[i].startsWith("--") || !allowed.includes(flag) || seen.has(flag))
            return fail(usage);
        seen.add(flag);
        if (flag !== "json" && (typeof flags[flag] !== "string" || !args[++i]?.trim()))
            return fail(usage);
    }
    if (!identifier(id) || id.startsWith("--") || (request !== undefined && !identifier(request)) ||
        (quote !== undefined && (typeof quote !== "string" || !/^[\w-]+$/.test(quote))))
        return fail(usage);
    const body = { id, quote };
    if (action === "image/rig") {
        if (typeof file !== "string")
            return fail(usage);
        try {
            body.inputs = readInputs(file);
        }
        catch {
            return fail("Use a regular local JSON file up to 1 MiB with adCopy, steering or name.");
        }
    }
    else if (action === "genesis/edit") {
        if (typeof note !== "string" || typeof variant !== "string" || !/^[1-9]\d*$/.test(variant) ||
            !Number.isSafeInteger(Number(variant)))
            return fail(usage);
        Object.assign(body, { note, variant: Number(variant) });
    }
    else {
        if (typeof prompt !== "string" || prompt.trim().length < 3)
            return fail(usage);
        Object.assign(body, { prompt, request });
    }
    const unknown = "Could not confirm the request. Check the dashboard before retrying.";
    try {
        const { ok, status, data } = await apiPost("/api/v2/member/" + action, body);
        if (!ok) {
            if (data?.error?.code === "PROVIDER")
                return fail("Check your image provider in Settings.");
            return fail(errors[status] ?? unknown);
        }
        const { brand, runId, started, maxCents, quoteId, images } = data;
        if (data.id !== id || !identifier(brand))
            return fail(unknown);
        if (action !== "image/edit") {
            const rig = action === "image/rig";
            if (started !== false || (rig ? !Number.isSafeInteger(images) : data.variant !== body.variant))
                return fail(unknown);
            const what = rig ? `Rig ${id} would make ${images} pictures` : `The note would apply to variant ${variant} of ${id}`;
            return fail(`${what} on ${brand}. No price is available. Nothing started.`, { id, brand, started, ...(rig ? { images } : { variant: data.variant }) });
        }
        if (quote && started === true && identifier(runId)) {
            console.log(json ? JSON.stringify({ ok, id, brand, started, runId }) : `Picture edit on ${brand} · /creative-suite/runs/${runId}`);
        }
        else if (!quote && started === false && typeof maxCents === "number" && maxCents > 0 &&
            typeof quoteId === "string" && /^5101[a-f0-9]{60}$/.test(quoteId)) {
            const { aspectRatio, resolution } = data;
            if (typeof aspectRatio !== "string" || !/^(1:1|4:5|9:16)$/.test(aspectRatio) ||
                typeof resolution !== "string" || !/^[124]K$/.test(resolution))
                return fail(unknown);
            const price = (maxCents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
            const words = "'" + String(prompt).replaceAll("'", "'\\''") + "'";
            const retry = request ? " --request " + request : "";
            const next = printable(String(prompt))
                ? `To start it, run exodus image edit ${id} --prompt ${words}${retry} --quote ${quoteId}`
                : `To start it, repeat the same command with --quote ${quoteId}`;
            console.log(json ? JSON.stringify({ ok, id, brand, started, maxCents, quoteId, aspectRatio, resolution })
                : `One new picture on ${brand} (${aspectRatio}, ${resolution}), at most $${price}.\n${next}`);
        }
        else
            fail(unknown);
    }
    catch {
        fail(unknown);
    }
}
