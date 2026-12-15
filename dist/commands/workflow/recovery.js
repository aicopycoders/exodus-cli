import { isLocalPath } from "../../lib/read-bytes.js";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { apiPost } from "../../lib/client.js";
import { memberError, memberText } from "../../lib/crash-scrub.js";
import { workflowPictureType } from "../../lib/image-sniff.js";
import { promptYesNo } from "../../lib/prompts.js";
import { terminalText } from "../brand/info.js";
import { readFile } from "../brand/products.js";
const base = "/api/v2/member/workflow/";
const id = /^[\w][\w-]{0,127}$/;
const hash = /^[a-f0-9]{64}$/;
const usage = "Use workflow retry <run> [--quote <id>] or workflow checkpoint <run> replace <n> --file <path> [--revision <id>].";
const scopeText = { whole: "Whole run with the current workflow", branch: "Repair the failed branch",
    unfinished: "Continue the stopped run, keeping finished steps" };
function failure(res) {
    if (res.status === 404)
        return Error("This server lacks this command. Open the run in the dashboard.");
    const problem = res.data?.error;
    if (res.status === 401)
        return Error("Use your personal Exodus key.");
    if (res.status === 403)
        return Error("Check the selected brand and run access.");
    switch (typeof problem === "object" && problem?.code) {
        case "CHANGED": return Error("The checkpoint or file changed. Preview it again.");
        case "INELIGIBLE": return Error("This run has no available retry. Nothing started.");
        case "CHECKPOINT": return Error("Choose a run waiting at a checkpoint.");
        case "PICTURE": return Error("There is no picture with that number at this checkpoint.");
        case "BAD_REQUEST": return Error("Check the run, picture number and review details.");
        default: return Error("Could not confirm the request. Check the run in the dashboard.");
    }
}
function photo(file) {
    try {
        if (!isLocalPath(file) || fs.lstatSync(file).nlink !== 1)
            throw Error();
        const bytes = readFile(file);
        const type = workflowPictureType(bytes);
        if (type)
            return { bytes, mime: type.mime };
    }
    catch { }
    throw Error("Choose a regular local PNG, JPEG or WebP up to 15 MB.");
}
function display(value) {
    return terminalText(value).replace(/[\n\t]/g, " ");
}
export async function recoveryFlow(args) {
    const json = args.includes("--json");
    const result = (code, data, text) => ({ code, lines: [json ? JSON.stringify({ ok: !code, ...data }) : text] });
    try {
        const [command, runId, ...rest] = args.filter(a => a !== "--json")
            .flatMap(a => /^--(?:file|revision|quote)=/.test(a) ? [a.slice(0, a.indexOf("=")), a.slice(a.indexOf("=") + 1)] : [a]);
        if (!runId || !id.test(runId))
            throw Error(usage);
        if (command === "retry") {
            const quote = rest[1];
            if (rest.length && (rest.length !== 2 || rest[0] !== "--quote" || !quote || !id.test(quote)))
                throw Error(usage);
            const res = await apiPost(base + "retry", { runId, quote });
            const data = res.data;
            if (res.status !== 409 || typeof data?.error !== "object" || data.error?.code !== "NO_PRICE" ||
                data.runId !== runId || !Object.hasOwn(scopeText, data.scope))
                throw failure(res);
            const steps = data.steps.map(s => memberText(s)), waiting = data.waiting.map(s => memberText(s));
            const kept = data.kept.map(s => memberText(s));
            const error = "There is no price for this retry yet. Nothing started.";
            const lines = [scopeText[data.scope], "Steps to retry  " + steps.map(display).join(", ")];
            if (kept.length)
                lines.push("Already done  " + kept.map(display).join(", "));
            if (waiting.length)
                lines.push("Still waiting  " + waiting.map(display).join(", "));
            return result(1, { runId, scope: data.scope, steps, waiting, kept, started: false, error }, [...lines, display(error)].join("\n"));
        }
        const [verb, number, ...flags] = rest;
        const picture = Number(number);
        if (verb !== "replace" || !/^[1-9]\d*$/.test(number) || !Number.isSafeInteger(picture))
            throw Error(usage);
        let file, reviewed;
        while (flags.length) {
            const flag = flags.shift(), value = flags.shift();
            if (!value?.trim() || value.startsWith("--"))
                throw Error(usage);
            if (flag === "--file" && !file)
                file = value;
            else if (flag === "--revision" && !reviewed && hash.test(value))
                reviewed = value;
            else
                throw Error(usage);
        }
        if (!file)
            throw Error(usage);
        const { bytes, mime } = photo(file);
        const target = { runId, picture, digest: createHash("sha256").update(bytes).digest("hex") };
        const res = await apiPost(base + "checkpoint/preview", target);
        if (!res.ok)
            throw failure(res);
        const { brand, page, nodeId, output, revision } = res.data;
        if (typeof brand !== "string" || !/^[\w.-]{1,128}$/.test(brand) || typeof nodeId !== "string" || !nodeId || !Number.isSafeInteger(output) || !hash.test(revision) ||
            res.data.runId !== runId || res.data.picture !== picture || !/^\/workflows\/[\w-]+\/runs\/[\w-]+$/.test(page))
            throw Error("Could not verify the checkpoint. Check the run in the dashboard.");
        if (reviewed && reviewed !== revision)
            throw Error("The file or checkpoint changed. Preview again without --revision.");
        const preview = { brand, page, runId, nodeId: memberText(nodeId), output, picture };
        const label = `Picture ${picture} at ${display(preview.nodeId)} (output ${output}) in ${display(brand)}\n${page}`;
        if (!reviewed) {
            if (json || !process.stdin.isTTY || !process.stdout.isTTY)
                return result(0, { ...preview, revision, replaced: false }, label + "\nTo replace it, repeat with --revision " + revision);
            if (!await promptYesNo(label + "\nReplace with the selected file and stay paused?"))
                return result(0, { replaced: false }, "Nothing changed.");
        }
        const save = await apiPost(base + "checkpoint/replace", { ...target, revision }, {
            activeBrandOverride: brand, workflowPicture: new Blob([new Uint8Array(bytes)], { type: mime }),
        });
        if (!save.ok)
            throw failure(save);
        if (!save.data?.replaced || save.data.brand !== brand || save.data.runId !== runId ||
            save.data.revision !== revision || save.data.picture !== picture)
            throw Error("Could not confirm the replacement. Check the run in the dashboard.");
        return result(0, { ...preview, replaced: true }, label + "\nReplaced. The run is still paused.");
    }
    catch (e) {
        const error = memberError(e instanceof Error ? e.message : "Check the run in the dashboard.");
        return result(1, { error }, display(error));
    }
}
