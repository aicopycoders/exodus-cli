import { randomUUID } from "node:crypto";
import { formatApiError } from "../lib/format.js";
import { missingRouteLine } from "../lib/route-support.js";
export const JOB_PATH = "/api/v2/video/job";
export const JOB_VERBS = ["prep", "get", "edit", "shoot", "cancel", "redo", "recut"];
export function isJobVerb(word) {
    return word !== undefined && JOB_VERBS.includes(word);
}
const PREP_STEPS = ["study-ad", "write", "record-voice", "plan-shots", "cast-and-locations"];
const LAYER_CARDS = ["actor", "conceit", "setup", "skeleton", "style", "terrain"];
const BOOLEAN_FLAGS = new Set(["json", "one-shot", "plan"]);
export function parseJobArgs(args) {
    const parsed = { positional: [], flags: new Map(), bools: new Set() };
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (!arg.startsWith("--")) {
            parsed.positional.push(arg);
            continue;
        }
        const [name, inline] = arg.slice(2).split(/=(.*)/s, 2);
        if (BOOLEAN_FLAGS.has(name)) {
            parsed.bools.add(name);
            continue;
        }
        const value = inline ?? args[++i];
        if (value === undefined || (inline === undefined && value.startsWith("--")))
            return `--${name} needs a value.`;
        parsed.flags.set(name, [...(parsed.flags.get(name) ?? []), value]);
    }
    return parsed;
}
const one = (p, name) => p.flags.get(name)?.at(-1);
const usageResult = (line) => ({ code: 1, lines: [line], usage: true });
export function jobApiError(res) {
    const behind = missingRouteLine(res, "exodus video job");
    if (behind)
        return behind;
    const err = res.data?.error;
    return typeof err?.message === "string" ? err.message : formatApiError(res);
}
const money = (cents) => `$${(cents / 100).toFixed(2)}`;
export function jobLines(job, requestId) {
    const lines = [`Job ${job.jobId}: ${job.name} (${job.mode}). It is ${job.state}.`];
    if (job.wait)
        lines.push(`It waits: ${job.wait.reason}${job.wait.item ? ` (${job.wait.item})` : ""}.`);
    if (job.blocker)
        lines.push(`It is blocked: ${job.blocker.why}`);
    lines.push(`Version ${job.version}${job.lockedVersion ? `; version ${job.lockedVersion} was shot` : ""}.`);
    if (job.outOfDate)
        lines.push(`The plan is out of date. Update it first: exodus video job redo ${job.jobId} --plan`);
    if (job.sheet) {
        lines.push(`Product: ${job.sheet.product}.`);
        const e = job.sheet.edit;
        lines.push(`Edit: captions ${e.captions ? "on" : "off"}, music ${e.music ? "on" : "off"}, speed ${e.speed}, ending ${e.ending}.`);
        for (const line of job.sheet.script)
            lines.push(`  ${line.lineId} ${line.speaker}: ${line.text}`);
        for (const shot of job.sheet.shots)
            lines.push(`  shot ${shot.itemId}: ${shot.kind}, ${shot.seconds} s`);
    }
    for (const press of job.presses)
        lines.push(`Press ${press.pressId}: ${press.line}. Used ${money(press.usedCents)}.`);
    const paid = job.steps.filter((step) => step.costCents !== null).length;
    if (job.steps.length > 0)
        lines.push(`Steps: ${job.steps.length}, ${paid} with their cost written.`);
    for (const note of job.notes)
        lines.push(`Note: ${note}`);
    if (job.film)
        lines.push(`Film: ${job.film.file}${job.film.seconds ? ` (${job.film.seconds} s)` : ""}.`);
    if (job.next)
        lines.push(`Next: ${job.next.line}. Press it: exodus video job shoot ${job.jobId} --version ${job.version}`);
    if (job.pricesFake)
        lines.push("These prices are fake (engine build step 1). No real call is paid.");
    if (requestId)
        lines.push(`Request id: ${requestId}. Send it again with --request ${requestId}.`);
    return lines;
}
async function answer(res, json, requestId) {
    if (!res.ok) {
        const line = jobApiError(res);
        return { code: 1, lines: json ? [JSON.stringify({ ok: false, status: res.status, error: line })] : [line] };
    }
    const body = res.data;
    if (!body?.job || typeof body.job.jobId !== "string") {
        const line = "The server's answer had no job. Try again in a minute.";
        return { code: 1, lines: json ? [JSON.stringify({ ok: false, error: line })] : [line] };
    }
    if (json)
        return { code: 0, lines: [JSON.stringify({ ok: true, job: body.job, ...(body.again ? { again: true } : {}), ...(requestId ? { requestId } : {}) })] };
    const lines = jobLines(body.job, requestId);
    if (body.again)
        lines.unshift("The server already had this press. Nothing new was started.");
    return { code: 0, lines };
}
function startOf(p) {
    const starts = [
        ["format", { from: "format", formatId: one(p, "format") }],
        ["ad-link", { from: "ad", source: "link", ref: one(p, "ad-link") }],
        ["ad-library", { from: "ad", source: "ad-library", ref: one(p, "ad-library") }],
        ["upload", { from: "ad", source: "upload", ref: one(p, "upload") }],
    ];
    const given = starts.filter(([name]) => p.flags.has(name));
    if (given.length !== 1)
        return "video job prep needs one of --format <slug>, --ad-link <url>, --ad-library <id>, --upload <ref>.";
    const start = given[0][1];
    return Object.fromEntries(Object.entries(start).filter((entry) => typeof entry[1] === "string"));
}
function onOff(p, name) {
    const value = one(p, name);
    if (value === undefined)
        return undefined;
    if (value === "on" || value === "off")
        return value === "on";
    return `--${name} takes on or off.`;
}
async function editBody(p, jobId, version, deps) {
    const usage = (line) => ({ kind: "usage", line });
    const body = { jobId, expectedVersion: version };
    const product = one(p, "product");
    if (product)
        body.product = { name: product };
    const editFlags = ["captions", "music", "speed", "ending"].filter((name) => p.flags.has(name));
    const layerFlags = p.flags.get("layer") ?? [];
    if (editFlags.length > 0 || layerFlags.length > 0) {
        const res = await deps.get(`${JOB_PATH}?jobId=${encodeURIComponent(jobId)}`);
        if (!res.ok)
            return { kind: "refused", res };
        const sheet = res.data?.job?.sheet;
        if (!sheet)
            return usage("The job has no sheet yet.");
        if (editFlags.length > 0) {
            const captions = onOff(p, "captions");
            const music = onOff(p, "music");
            if (typeof captions === "string")
                return usage(captions);
            if (typeof music === "string")
                return usage(music);
            const speed = one(p, "speed") === undefined ? sheet.edit.speed : Number(one(p, "speed"));
            if (!Number.isFinite(speed))
                return usage("--speed must be a number.");
            body.edit = { captions: captions ?? sheet.edit.captions, music: music ?? sheet.edit.music, speed, ending: one(p, "ending") ?? sheet.edit.ending };
        }
        if (layerFlags.length > 0) {
            const layers = Object.fromEntries(Object.entries(sheet.layers).filter((entry) => entry[1] !== undefined));
            for (const flag of layerFlags) {
                const [card, slug] = flag.split("=", 2);
                if (!LAYER_CARDS.includes(card) || !slug)
                    return usage(`--layer takes <card>=<slug>; a card is one of ${LAYER_CARDS.join(", ")}.`);
                layers[card] = slug;
            }
            body.layers = layers;
        }
    }
    const scriptFile = one(p, "script-file");
    if (scriptFile) {
        try {
            body.script = JSON.parse(deps.readFile(scriptFile));
        }
        catch (err) {
            return usage(`--script-file could not be read as JSON: ${err instanceof Error ? err.message : String(err)}`);
        }
    }
    if (Object.keys(body).length === 2)
        return usage("video job edit needs something to change: --product, --layer, --captions, --music, --speed, --ending or --script-file.");
    return { kind: "body", body };
}
export async function runJobCommand(args, deps) {
    const result = await jobCommand(args, deps);
    if (result.usage) {
        console.error(`Error: ${result.lines[0] ?? ""}`);
        process.exit(1);
    }
    for (const line of result.lines)
        console.log(line);
    if (result.code !== 0)
        process.exit(result.code);
}
export async function jobCommand(args, deps, newId = () => `cli-${randomUUID()}`) {
    const [verb, ...rest] = args;
    if (!isJobVerb(verb))
        return usageResult(`video job takes one of: ${JOB_VERBS.join(", ")}.`);
    const p = parseJobArgs(rest);
    if (typeof p === "string")
        return usageResult(p);
    const json = p.bools.has("json");
    const requestId = one(p, "request") ?? newId();
    if (verb === "prep") {
        const name = one(p, "name");
        const product = one(p, "product");
        if (!name || !product)
            return usageResult("video job prep needs --name <name> and --product <product>.");
        const start = startOf(p);
        if (typeof start === "string")
            return usageResult(start);
        const body = { requestId, name, product, mode: p.bools.has("one-shot") ? "one-shot" : "guided", start };
        return answer(await deps.post(`${JOB_PATH}/prep`, body), json, requestId);
    }
    const jobId = p.positional[0];
    if (!jobId)
        return usageResult(`video job ${verb} needs a job id: exodus video job ${verb} <jobId>`);
    if (verb === "get")
        return answer(await deps.get(`${JOB_PATH}?jobId=${encodeURIComponent(jobId)}`), json);
    if (verb === "cancel")
        return answer(await deps.post(`${JOB_PATH}/cancel`, { jobId }), json);
    if (verb === "recut")
        return answer(await deps.post(`${JOB_PATH}/recut`, { jobId, requestId }), json, requestId);
    if (verb === "redo") {
        const shots = one(p, "shots");
        const step = one(p, "step");
        const targets = [shots ? { shots: shots.split(",").map((s) => s.trim()).filter(Boolean) } : null, step ? { step } : null, p.bools.has("plan") ? { plan: true } : null].filter(Boolean);
        if (targets.length !== 1)
            return usageResult("video job redo needs one of --shots <id,id>, --step <prep step>, --plan.");
        if (step && !PREP_STEPS.includes(step))
            return usageResult(`--step is one of ${PREP_STEPS.join(", ")}.`);
        return answer(await deps.post(`${JOB_PATH}/redo`, { jobId, requestId, target: targets[0] }), json, requestId);
    }
    const version = Number(one(p, "version"));
    if (!Number.isInteger(version) || version < 1)
        return usageResult(`video job ${verb} needs --version <n>, the version the sheet showed.`);
    if (verb === "shoot")
        return answer(await deps.post(`${JOB_PATH}/shoot`, { jobId, version, requestId }), json, requestId);
    const edit = await editBody(p, jobId, version, deps);
    if (edit.kind === "usage")
        return usageResult(edit.line);
    if (edit.kind === "refused")
        return answer(edit.res, json);
    return answer(await deps.post(`${JOB_PATH}/edit`, edit.body), json);
}
